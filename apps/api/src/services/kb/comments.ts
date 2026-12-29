import {
  createCommentReply,
  createCommentThread,
  getCommentById,
  getCommentThreadById,
  getKbPageCommentEmailContext,
  getKbPageCommentFollowerIds,
  getKbTeamRecipientEmails,
  listCommentThreadsByKbPageId,
  listKbTeamMentionMembers,
  replaceCommentMentions,
  softDeleteComment,
  touchCommentThread,
  updateCommentBody,
  updateCommentThreadStatus,
  type KbCommentEmailRecipient,
  type KbPageCommentThreadRow
} from '@cio/db/queries/kb';
import { getKbPageById, insertKbPageVersion, updateKbPage } from '@cio/db/queries/kb';
import { getKbPageSharePermission } from '@cio/db/queries/kb/share';
import { env } from '@cio/core/config/env';
import { publishKbPageCommentEvent } from '@cio/core/utils/redis/kb-page-comments-pubsub';
import { formatMentionsForEmail, parseUserMentions } from '@cio/utils/functions/kb-page-comment-mentions';
import { AppError, ErrorCodes } from '@api/utils/errors';
import type {
  TCreateKbPageCommentReply,
  TCreateKbPageCommentThread,
  TUpdateKbPageComment,
  TUpdateKbPageCommentThread
} from '@cio/utils/validation/kb';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import { enqueueTransactionalEmails, type EnqueueOutcome } from '@api/services/jobs/email-jobs';
import {
  assertKbPageCommentAccess,
  assertKbPageCommentAuthorAccess,
  assertKbPageThreadResolveAccess,
  resolveKbPageAccess
} from './access';

function htmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildKbPageCommentLink(siteName: string, kbPageId: string, threadId: string): string {
  const origin = env.DASHBOARD_ORIGIN?.trim().replace(/\/$/, '') || 'http://localhost:5173';

  return `${origin}/org/${siteName}/kb/${kbPageId}?thread=${threadId}`;
}

async function getReadableKbPage(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const sharePermission = await getKbPageSharePermission(kbPageId, userId);
  const access = resolveKbPageAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (!access.canRead) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return kbPage;
}

async function persistKbPageContent(params: {
  kbPageId: string;
  userId: string;
  content: string;
  changeSource: string;
}) {
  const plainText = htmlToPlainText(params.content);
  const existing = await getKbPageById(params.kbPageId);

  if (!existing) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const updated = await updateKbPage(params.kbPageId, {
    content: params.content,
    plainText,
    updatedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  await insertKbPageVersion({
    kbPageId: params.kbPageId,
    oldContent: existing.content,
    newContent: params.content,
    changedBy: params.userId,
    changeSource: params.changeSource
  });

  return updated;
}

async function persistCommentMentions(organizationId: string, commentId: string, body: string) {
  const mentionProfileIds = parseUserMentions(body).map((mention) => mention.profileId);
  const teamMentions = await getKbTeamRecipientEmails(organizationId, mentionProfileIds);
  const teamProfileIds = new Set(teamMentions.map((recipient) => recipient.profileId));

  await replaceCommentMentions(
    commentId,
    mentionProfileIds.filter((profileId) => teamProfileIds.has(profileId))
  );
}

type KbPageCommentNotificationKind = 'thread' | 'reply' | 'edit';

const FOLLOWER_EMAIL_BY_KIND = {
  thread: 'kbPageCommentNew',
  reply: 'kbPageCommentReply'
} as const;

/**
 * Splits one comment's recipients so each person gets at most one email: mentioned teammates get the
 * mention email, other followers get the new comment or reply email, and the author gets nothing.
 */
export function planKbPageCommentEmails(params: {
  authorProfileId: string;
  mentioned: KbCommentEmailRecipient[];
  followers: KbCommentEmailRecipient[];
}): { mentioned: KbCommentEmailRecipient[]; followers: KbCommentEmailRecipient[] } {
  const notified = new Set<string>([params.authorProfileId]);
  const pick = (recipients: KbCommentEmailRecipient[]) =>
    recipients.filter((recipient) => {
      if (notified.has(recipient.profileId)) {
        return false;
      }

      notified.add(recipient.profileId);
      return true;
    });

  const mentioned = pick(params.mentioned);
  const followers = pick(params.followers);

  return { mentioned, followers };
}

async function filterKbPageReaders(
  organizationId: string,
  kbPageId: string,
  recipients: KbCommentEmailRecipient[]
): Promise<Set<string>> {
  const kbPage = await getKbPageById(kbPageId);
  const readers = new Set<string>();

  if (!kbPage) {
    return readers;
  }

  for (const recipient of recipients) {
    if (readers.has(recipient.profileId)) {
      continue;
    }

    const sharePermission = await getKbPageSharePermission(kbPageId, recipient.profileId);
    const access = resolveKbPageAccess({
      kbPage,
      organizationId,
      userId: recipient.profileId,
      roleId: recipient.roleId,
      sharePermission
    });

    if (access.canRead) {
      readers.add(recipient.profileId);
    }
  }

  return readers;
}

function logFailedKbPageCommentEmails(
  commentId: string,
  recipients: KbCommentEmailRecipient[],
  outcomes: EnqueueOutcome[]
) {
  outcomes.forEach((outcome, index) => {
    if (outcome.ok) {
      return;
    }

    console.error('sendKbPageCommentEmails enqueue failed:', {
      commentId,
      recipientProfileId: recipients[index]?.profileId,
      error: outcome.error
    });
  });
}

async function sendKbPageCommentEmails(params: {
  commentId: string;
  authorProfileId: string;
  kind: KbPageCommentNotificationKind;
}) {
  try {
    const context = await getKbPageCommentEmailContext(params.commentId);

    if (!context?.orgSiteName) {
      return;
    }

    const mentionProfileIds = parseUserMentions(context.commentBody).map((mention) => mention.profileId);
    const mentionRecipients = await getKbTeamRecipientEmails(context.organizationId, mentionProfileIds);
    const followerIds =
      params.kind === 'edit'
        ? []
        : await getKbPageCommentFollowerIds({
            kbPageId: context.kbPageId,
            threadId: params.kind === 'reply' ? context.threadId : undefined
          });
    const followerRecipients = await getKbTeamRecipientEmails(context.organizationId, followerIds);
    const readers = await filterKbPageReaders(context.organizationId, context.kbPageId, [
      ...mentionRecipients,
      ...followerRecipients
    ]);
    const plan = planKbPageCommentEmails({
      authorProfileId: params.authorProfileId,
      mentioned: mentionRecipients.filter((recipient) => readers.has(recipient.profileId)),
      followers: followerRecipients.filter((recipient) => readers.has(recipient.profileId))
    });

    const kbPageLink = buildKbPageCommentLink(context.orgSiteName, context.kbPageId, context.threadId);
    const branding = buildEmailBranding({
      name: context.orgName,
      avatarUrl: context.orgAvatarUrl,
      theme: context.orgTheme
    });
    const fields = {
      kbPageTitle: context.kbPageTitle || 'Untitled',
      authorName: context.authorFullname || 'A teammate',
      comment: formatMentionsForEmail(context.commentBody),
      kbPageLink,
      orgName: context.orgName,
      branding
    };
    const from = buildEmailFromName(`${context.orgName} - ClassroomIO`);

    const mentionOutcomes = await enqueueTransactionalEmails(
      'kbPageCommentMention',
      plan.mentioned.map((recipient) => ({
        to: recipient.email,
        fields,
        from,
        replyTo: 'noreply@classroomio.com',
        preference: { organizationId: context.organizationId, recipientProfileId: recipient.profileId },
        idempotencyKey: `kb-page-comment-mention:${params.commentId}:${recipient.profileId}`
      }))
    );

    logFailedKbPageCommentEmails(params.commentId, plan.mentioned, mentionOutcomes);

    if (params.kind === 'edit') {
      return;
    }

    const followerOutcomes = await enqueueTransactionalEmails(
      FOLLOWER_EMAIL_BY_KIND[params.kind],
      plan.followers.map((recipient) => ({
        to: recipient.email,
        fields,
        from,
        replyTo: 'noreply@classroomio.com',
        preference: { organizationId: context.organizationId, recipientProfileId: recipient.profileId },
        idempotencyKey: `kb-page-comment-${params.kind}:${params.commentId}:${recipient.profileId}`
      }))
    );

    logFailedKbPageCommentEmails(params.commentId, plan.followers, followerOutcomes);
  } catch (error) {
    console.error('sendKbPageCommentEmails error:', error);
  }
}

export async function listKbMentionMembersService(organizationId: string) {
  return listKbTeamMentionMembers(organizationId);
}

export async function listKbPageCommentThreadsService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  await getReadableKbPage(organizationId, userId, roleId, kbPageId);

  return listCommentThreadsByKbPageId(kbPageId);
}

export async function createKbPageCommentThreadService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TCreateKbPageCommentThread
) {
  const kbPage = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageCommentAccess({ kbPage, organizationId, userId, roleId });

  if (data.threadId !== data.anchor.threadId) {
    throw new AppError('Thread id mismatch', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (data.anchor.threadId !== data.threadId) {
    throw new AppError('Invalid anchor', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (data.content !== undefined && kbPage.origin !== 'organization') {
    await persistKbPageContent({
      kbPageId,
      userId,
      content: data.content,
      changeSource: 'comment_create'
    });
  }

  const thread = await createCommentThread({
    thread: {
      id: data.threadId,
      kbPageId,
      status: 'open',
      anchor: data.anchor,
      createdBy: userId,
      authorType: 'user'
    },
    comment: {
      authorId: userId,
      authorType: 'user',
      body: data.body.trim()
    }
  });

  const firstComment = thread.comments[0];

  if (firstComment) {
    await persistCommentMentions(organizationId, firstComment.id, firstComment.body);
    void sendKbPageCommentEmails({ commentId: firstComment.id, authorProfileId: userId, kind: 'thread' });
  }

  await publishKbPageCommentEvent(kbPageId, {
    type: 'thread_created',
    threadId: thread.id,
    commentId: firstComment?.id
  });

  const threads = await listCommentThreadsByKbPageId(kbPageId);
  const created = threads.find((item: KbPageCommentThreadRow) => item.id === thread.id);

  return created ?? thread;
}

export async function createKbPageCommentReplyService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  threadId: string,
  data: TCreateKbPageCommentReply
) {
  const kbPage = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageCommentAccess({ kbPage, organizationId, userId, roleId });

  const thread = await getCommentThreadById(threadId);

  if (!thread || thread.kbPageId !== kbPageId) {
    throw new AppError('Comment thread not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  const comment = await createCommentReply({
    threadId,
    authorId: userId,
    authorType: 'user',
    body: data.body.trim()
  });

  await touchCommentThread(threadId);
  await persistCommentMentions(organizationId, comment.id, comment.body);
  void sendKbPageCommentEmails({ commentId: comment.id, authorProfileId: userId, kind: 'reply' });

  await publishKbPageCommentEvent(kbPageId, {
    type: 'reply',
    threadId,
    commentId: comment.id
  });

  const threads = await listCommentThreadsByKbPageId(kbPageId);
  const updatedThread = threads.find((item) => item.id === threadId);

  return {
    thread: updatedThread,
    comment
  };
}

export async function updateKbPageCommentThreadService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  threadId: string,
  data: TUpdateKbPageCommentThread
) {
  const kbPage = await getReadableKbPage(organizationId, userId, roleId, kbPageId);

  const thread = await getCommentThreadById(threadId);

  if (!thread || thread.kbPageId !== kbPageId) {
    throw new AppError('Comment thread not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  assertKbPageThreadResolveAccess({ kbPage, userId, threadCreatedBy: thread.createdBy });

  if (data.content && kbPage.origin !== 'organization') {
    await persistKbPageContent({
      kbPageId,
      userId,
      content: data.content,
      changeSource: data.status === 'resolved' ? 'comment_resolve' : 'comment_reopen'
    });
  }

  const updated = await updateCommentThreadStatus({
    threadId,
    status: data.status,
    resolvedBy: data.status === 'resolved' ? userId : null
  });

  if (!updated) {
    throw new AppError('Comment thread not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  await publishKbPageCommentEvent(kbPageId, {
    type: 'thread_updated',
    threadId
  });

  const threads = await listCommentThreadsByKbPageId(kbPageId);

  return threads.find((item) => item.id === threadId) ?? updated;
}

export async function updateKbPageCommentService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  commentId: string,
  data: TUpdateKbPageComment
) {
  const kbPage = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageCommentAccess({ kbPage, organizationId, userId, roleId });

  const comment = await getCommentById(commentId);

  if (!comment) {
    throw new AppError('Comment not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  const thread = await getCommentThreadById(comment.threadId);

  if (!thread || thread.kbPageId !== kbPageId) {
    throw new AppError('Comment not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  assertKbPageCommentAuthorAccess({ userId, authorId: comment.authorId });

  const updated = await updateCommentBody(commentId, data.body.trim());

  if (!updated) {
    throw new AppError('Comment not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  await persistCommentMentions(organizationId, commentId, updated.body);
  void sendKbPageCommentEmails({ commentId, authorProfileId: userId, kind: 'edit' });

  await publishKbPageCommentEvent(kbPageId, {
    type: 'comment_updated',
    threadId: comment.threadId,
    commentId
  });

  const threads = await listCommentThreadsByKbPageId(kbPageId);
  const updatedThread = threads.find((item) => item.id === comment.threadId);

  return {
    thread: updatedThread,
    comment: updated
  };
}

export async function deleteKbPageCommentService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  commentId: string
) {
  const kbPage = await getReadableKbPage(organizationId, userId, roleId, kbPageId);
  assertKbPageCommentAccess({ kbPage, organizationId, userId, roleId });

  const comment = await getCommentById(commentId);

  if (!comment) {
    throw new AppError('Comment not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  const thread = await getCommentThreadById(comment.threadId);

  if (!thread || thread.kbPageId !== kbPageId) {
    throw new AppError('Comment not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  assertKbPageCommentAuthorAccess({ userId, authorId: comment.authorId });

  const deleted = await softDeleteComment(commentId);

  if (!deleted) {
    throw new AppError('Comment not found', ErrorCodes.COMMENT_NOT_FOUND, 404);
  }

  await replaceCommentMentions(commentId, []);
  await touchCommentThread(comment.threadId);

  await publishKbPageCommentEvent(kbPageId, {
    type: 'comment_deleted',
    threadId: comment.threadId,
    commentId
  });

  const threads = await listCommentThreadsByKbPageId(kbPageId);
  const updatedThread = threads.find((item) => item.id === comment.threadId);

  return {
    thread: updatedThread,
    commentId
  };
}

export async function assertKbPageCommentStreamAccess(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  await getReadableKbPage(organizationId, userId, roleId, kbPageId);
}
