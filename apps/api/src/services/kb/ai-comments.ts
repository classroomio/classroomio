import { randomUUID } from 'node:crypto';
import { createCommentThread, listCommentThreadsByKbPageId, type KbPageCommentThreadRow } from '@cio/db/queries/kb';
import { getKbPageById } from '@cio/db/queries/kb';
import { getKbPageBlocks, KB_PAGE_BLOCK_LOCALE, updateKbPageBlockLocale } from '@cio/core/services/block/kb-page-block';
import { blockHasLocalizedContent } from '@cio/utils/validation/block';
import { generateKbPageAiCommentSuggestions } from '@cio/core/services/agent/kb-page-comment-review';
import { publishKbPageCommentEvent } from '@cio/core/utils/redis/kb-page-comments-pubsub';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertKbAiEnabled } from '@api/utils/kb-ai';
import type { TAiKbPageCommentReview, TKbPageCommentAnchor } from '@cio/utils/validation/kb';
import { assertKbPageCommentAccess } from './access';

function htmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Wrap the first unmarked occurrence of quotedText in a TipTap-compatible comment mark. */
export function applyCommentMarkToHtml(html: string, threadId: string, quotedText: string): string | null {
  if (!quotedText || html.includes(`data-kb-page-comment="${threadId}"`)) {
    return null;
  }

  const pattern = new RegExp(escapeRegExp(quotedText));
  const match = pattern.exec(html);

  if (!match || match.index < 0) {
    return null;
  }

  const before = html.slice(0, match.index);
  const after = html.slice(match.index + quotedText.length);
  const openTagsBefore = (before.match(/<span\b[^>]*data-kb-page-comment=/gi) ?? []).length;
  const closeTagsBefore = (before.match(/<\/span>/gi) ?? []).length;

  // Skip if the match sits inside an existing comment mark span.
  if (openTagsBefore > closeTagsBefore) {
    return null;
  }

  return `${before}<span data-kb-page-comment="${threadId}" class="kb-page-comment-mark">${quotedText}</span>${after}`;
}

function buildAnchor(threadId: string, quotedText: string, plainText: string): TKbPageCommentAnchor {
  const index = plainText.indexOf(quotedText);
  const prefix = index >= 0 ? plainText.slice(Math.max(0, index - 30), index).trim() || undefined : undefined;
  const suffix =
    index >= 0
      ? plainText.slice(index + quotedText.length, index + quotedText.length + 30).trim() || undefined
      : undefined;

  return {
    version: 1,
    threadId,
    quotedText,
    prefix,
    suffix
  };
}

/**
 * Asks the AI to review the page's written text and opens a comment thread on each passage it quotes,
 * marking the passage in the Note block that holds it. Throws KB_AI_DISABLED while Knowledge Base AI is off.
 */
export async function createAiKbPageCommentReviewService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TAiKbPageCommentReview
) {
  assertKbAiEnabled();

  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  assertKbPageCommentAccess({ kbPage, organizationId, userId, roleId });

  if (kbPage.origin !== 'organization') {
    throw new AppError('AI comments are only available on workspace pages', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const suggestions = await generateKbPageAiCommentSuggestions({
    kbPageHtml: kbPage.content,
    kbPageTitle: kbPage.title,
    focusQuotedText: data.focusQuotedText
  });

  const noteBlocks = (await getKbPageBlocks(kbPageId)).filter((block) => blockHasLocalizedContent(block.type));
  const markedBlocks = new Map<string, { content: string; version: number }>();
  let createdCount = 0;

  for (const suggestion of suggestions) {
    const threadId = randomUUID();
    const target = noteBlocks
      .map((block) => {
        const current = markedBlocks.get(block.id)?.content ?? block.contents[KB_PAGE_BLOCK_LOCALE] ?? '';

        return { block, marked: applyCommentMarkToHtml(current, threadId, suggestion.quotedText) };
      })
      .find((candidate) => candidate.marked !== null);

    if (!target?.marked) {
      continue;
    }

    markedBlocks.set(target.block.id, { content: target.marked, version: target.block.version });

    const anchor = buildAnchor(threadId, suggestion.quotedText, htmlToPlainText(target.marked));
    const thread = await createCommentThread({
      thread: {
        id: threadId,
        kbPageId,
        status: 'open',
        anchor,
        createdBy: userId,
        authorType: 'ai'
      },
      comment: {
        authorId: null,
        authorType: 'ai',
        body: suggestion.body
      }
    });
    createdCount += 1;

    await publishKbPageCommentEvent(kbPageId, {
      type: 'thread_created',
      threadId: thread.id,
      commentId: thread.comments[0]?.id
    });
  }

  for (const [blockId, marked] of markedBlocks) {
    await updateKbPageBlockLocale(
      kbPageId,
      blockId,
      KB_PAGE_BLOCK_LOCALE,
      { content: marked.content, expectedVersion: marked.version },
      { actorProfileId: userId, source: 'assistant' }
    );
  }

  return {
    createdCount,
    threads: await listCommentThreadsByKbPageId(kbPageId)
  };
}
