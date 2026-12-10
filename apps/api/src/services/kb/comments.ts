import {
  createCommentReply,
  createCommentThread,
  getCommentById,
  getCommentThreadById,
  getMentionedProfileEmails,
  getKbPageCommentEmailContext,
  getThreadParticipantEmails,
  listCommentThreadsByKbPageId,
  replaceCommentMentions,
  softDeleteComment,
  touchCommentThread,
  updateCommentBody,
  updateCommentThreadStatus,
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
import { enqueueTransactionalEmail } from '@api/services/jobs/email-jobs';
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

async function persistCommentMentions(commentId: string, body: string) {
  const mentions = parseUserMentions(body);
  await replaceCommentMentions(
    commentId,
    mentions.map((mention) => mention.profileId)
  );

  return mentions;
}

async function sendKbPageCommentMentionEmails(params: { commentId: string; authorProfileId: string }) {
  try {
    const context = await getKbPageCommentEmailContext(params.commentId);

    if (!context?.orgSiteName) {
      return;
    }

    const mentions = parseUserMentions(context.commentBody);
    const mentionProfileIds = mentions
      .map((mention) => mention.profileId)
      .filter((profileId) => profileId !== params.authorProfileId);

    if (mentionProfileIds.length === 0) {
      return;
    }

    const recipients = await getMentionedProfileEmails(mentionProfileIds);
    const kbPageLink = buildKbPageCommentLink(context.orgSiteName, context.kbPageId, context.threadId);
    const branding = buildEmailBranding({
      name: context.orgName,
      avatarUrl: context.orgAvatarUrl,
      theme: context.orgTheme
    });
    const authorName = context.authorFullname || 'A teammate';
    const comment = formatMentionsForEmail(context.commentBody);

    for (const recipient of recipients) {
      if (recipient.profileId === params.authorProfileId) {
        continue;
      }

      await enqueueTransactionalEmail('kbPageCommentMention', {
        to: recipient.email,
        fields: {
          kbPageTitle: context.kbPageTitle,
          authorName,
          comment,
          kbPageLink,
          orgName: context.orgName,
          branding
        },
        from: buildEmailFromName(`${context.orgName} - ClassroomIO`),
        replyTo: 'noreply@classroomio.com',
        idempotencyKey: `kb-page-comment-mention:${params.commentId}:${recipient.profileId}`
      });
    }
  } catch (error) {
    console.error('sendKbPageCommentMentionEmails error:', error);
  }
}

async function sendKbPageCommentReplyEmails(params: { commentId: string; threadId: string; authorProfileId: string }) {
  try {
    const context = await getKbPageCommentEmailContext(params.commentId);

    if (!context?.orgSiteName) {
      return;
    }

    const mentionedProfileIds = new Set(parseUserMentions(context.commentBody).map((mention) => mention.profileId));
    const participantEmails = await getThreadParticipantEmails({
      threadId: params.threadId,
      excludeProfileId: params.authorProfileId
    });

    const kbPageLink = buildKbPageCommentLink(context.orgSiteName, context.kbPageId, context.threadId);
    const branding = buildEmailBranding({
      name: context.orgName,
      avatarUrl: context.orgAvatarUrl,
      theme: context.orgTheme
    });
    const authorName = context.authorFullname || 'A teammate';
    const comment = formatMentionsForEmail(context.commentBody);

    for (const email of participantEmails) {
      await enqueueTransactionalEmail('kbPageCommentReply', {
        to: email,
        fields: {
          kbPageTitle: context.kbPageTitle,
          authorName,
          comment,
          kbPageLink,
          orgName: context.orgName,
          branding
        },
        from: buildEmailFromName(`${context.orgName} - ClassroomIO`),
        replyTo: 'noreply@classroomio.com',
        idempotencyKey: `kb-page-comment-reply:${params.commentId}:${email}`
      });
    }

    void mentionedProfileIds;
  } catch (error) {
    console.error('sendKbPageCommentReplyEmails error:', error);
  }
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
    await persistCommentMentions(firstComment.id, firstComment.body);
    void sendKbPageCommentMentionEmails({ commentId: firstComment.id, authorProfileId: userId });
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
  await persistCommentMentions(comment.id, comment.body);
  void sendKbPageCommentMentionEmails({ commentId: comment.id, authorProfileId: userId });
  void sendKbPageCommentReplyEmails({ commentId: comment.id, threadId, authorProfileId: userId });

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

  await persistCommentMentions(commentId, updated.body);
  void sendKbPageCommentMentionEmails({ commentId, authorProfileId: userId });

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
