import { asc, and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import type { KbPageCommentAnchor } from '../../schema';
import { ROLE } from '@cio/utils/constants';
import type { TNewKbPageComment, TNewKbPageCommentThread, TKbPageComment, TKbPageCommentThread } from '../../types';

export type KbPageCommentRow = TKbPageComment & {
  authorFullname: string | null;
  authorAvatarUrl: string | null;
};

export type KbPageCommentThreadRow = TKbPageCommentThread & {
  creatorFullname: string | null;
  creatorAvatarUrl: string | null;
  comments: KbPageCommentRow[];
};

export async function listCommentThreadsByKbPageId(kbPageId: string): Promise<KbPageCommentThreadRow[]> {
  try {
    const threads = await db
      .select({
        id: schema.kbPageCommentThread.id,
        kbPageId: schema.kbPageCommentThread.kbPageId,
        status: schema.kbPageCommentThread.status,
        anchor: schema.kbPageCommentThread.anchor,
        createdBy: schema.kbPageCommentThread.createdBy,
        authorType: schema.kbPageCommentThread.authorType,
        resolvedAt: schema.kbPageCommentThread.resolvedAt,
        resolvedBy: schema.kbPageCommentThread.resolvedBy,
        createdAt: schema.kbPageCommentThread.createdAt,
        updatedAt: schema.kbPageCommentThread.updatedAt,
        creatorFullname: schema.profile.fullname,
        creatorAvatarUrl: schema.profile.avatarUrl
      })
      .from(schema.kbPageCommentThread)
      .leftJoin(schema.profile, eq(schema.kbPageCommentThread.createdBy, schema.profile.id))
      .where(eq(schema.kbPageCommentThread.kbPageId, kbPageId))
      .orderBy(asc(schema.kbPageCommentThread.createdAt));

    if (threads.length === 0) {
      return [];
    }

    const threadIds = threads.map((thread) => thread.id);

    const comments = await db
      .select({
        id: schema.kbPageComment.id,
        threadId: schema.kbPageComment.threadId,
        authorId: schema.kbPageComment.authorId,
        authorType: schema.kbPageComment.authorType,
        body: schema.kbPageComment.body,
        createdAt: schema.kbPageComment.createdAt,
        updatedAt: schema.kbPageComment.updatedAt,
        deletedAt: schema.kbPageComment.deletedAt,
        authorFullname: schema.profile.fullname,
        authorAvatarUrl: schema.profile.avatarUrl
      })
      .from(schema.kbPageComment)
      .leftJoin(schema.profile, eq(schema.kbPageComment.authorId, schema.profile.id))
      .where(inArray(schema.kbPageComment.threadId, threadIds))
      .orderBy(asc(schema.kbPageComment.createdAt));

    const commentsByThreadId = new Map<string, KbPageCommentRow[]>();

    for (const comment of comments) {
      if (comment.deletedAt) {
        continue;
      }

      const existing = commentsByThreadId.get(comment.threadId) ?? [];
      existing.push(comment);
      commentsByThreadId.set(comment.threadId, existing);
    }

    return threads.map((thread) => ({
      ...thread,
      comments: commentsByThreadId.get(thread.id) ?? []
    }));
  } catch (error) {
    console.error('listCommentThreadsByKbPageId error:', error);
    throw new Error('Failed to list page comment threads');
  }
}

export async function getCommentThreadById(threadId: string): Promise<TKbPageCommentThread | null> {
  try {
    const [row] = await db
      .select()
      .from(schema.kbPageCommentThread)
      .where(eq(schema.kbPageCommentThread.id, threadId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCommentThreadById error:', error);
    throw new Error('Failed to get page comment thread');
  }
}

export async function createCommentThread(params: {
  thread: TNewKbPageCommentThread;
  comment: Omit<TNewKbPageComment, 'threadId'>;
}): Promise<KbPageCommentThreadRow> {
  try {
    return db.transaction(async (tx) => {
      const [thread] = await tx.insert(schema.kbPageCommentThread).values(params.thread).returning();

      if (!thread) {
        throw new Error('Failed to create page comment thread');
      }

      const [comment] = await tx
        .insert(schema.kbPageComment)
        .values({ ...params.comment, threadId: thread.id })
        .returning();

      if (!comment) {
        throw new Error('Failed to create page comment');
      }

      return {
        ...thread,
        creatorFullname: null,
        creatorAvatarUrl: null,
        comments: [
          {
            ...comment,
            authorFullname: null,
            authorAvatarUrl: null
          }
        ]
      };
    });
  } catch (error) {
    console.error('createCommentThread error:', error);
    throw new Error('Failed to create page comment thread');
  }
}

export async function createCommentReply(params: Omit<TNewKbPageComment, 'id'>): Promise<TKbPageComment> {
  try {
    const [row] = await db.insert(schema.kbPageComment).values(params).returning();

    if (!row) {
      throw new Error('Failed to create page comment reply');
    }

    return row;
  } catch (error) {
    console.error('createCommentReply error:', error);
    throw new Error('Failed to create page comment reply');
  }
}

export async function updateCommentThreadStatus(params: {
  threadId: string;
  status: 'open' | 'resolved';
  resolvedBy?: string | null;
}): Promise<TKbPageCommentThread | null> {
  try {
    const [row] = await db
      .update(schema.kbPageCommentThread)
      .set({
        status: params.status,
        resolvedAt: params.status === 'resolved' ? new Date().toISOString() : null,
        resolvedBy: params.status === 'resolved' ? (params.resolvedBy ?? null) : null,
        updatedAt: new Date().toISOString()
      })
      .where(eq(schema.kbPageCommentThread.id, params.threadId))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateCommentThreadStatus error:', error);
    throw new Error('Failed to update page comment thread');
  }
}

export async function touchCommentThread(threadId: string) {
  try {
    await db
      .update(schema.kbPageCommentThread)
      .set({ updatedAt: new Date().toISOString() })
      .where(eq(schema.kbPageCommentThread.id, threadId));
  } catch (error) {
    console.error('touchCommentThread error:', error);
    throw new Error('Failed to update page comment thread timestamp');
  }
}

export async function getCommentById(commentId: string): Promise<TKbPageComment | null> {
  try {
    const [row] = await db
      .select()
      .from(schema.kbPageComment)
      .where(and(eq(schema.kbPageComment.id, commentId), isNull(schema.kbPageComment.deletedAt)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCommentById error:', error);
    throw new Error('Failed to get page comment');
  }
}

export async function updateCommentBody(commentId: string, body: string): Promise<TKbPageComment | null> {
  try {
    const [row] = await db
      .update(schema.kbPageComment)
      .set({
        body,
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.kbPageComment.id, commentId), isNull(schema.kbPageComment.deletedAt)))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateCommentBody error:', error);
    throw new Error('Failed to update page comment');
  }
}

export async function softDeleteComment(commentId: string): Promise<TKbPageComment | null> {
  try {
    const [row] = await db
      .update(schema.kbPageComment)
      .set({
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      .where(and(eq(schema.kbPageComment.id, commentId), isNull(schema.kbPageComment.deletedAt)))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('softDeleteComment error:', error);
    throw new Error('Failed to delete page comment');
  }
}

export async function replaceCommentMentions(commentId: string, profileIds: string[]) {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(schema.kbPageCommentMention).where(eq(schema.kbPageCommentMention.commentId, commentId));

      if (profileIds.length === 0) {
        return;
      }

      await tx.insert(schema.kbPageCommentMention).values(
        profileIds.map((profileId) => ({
          commentId,
          profileId
        }))
      );
    });
  } catch (error) {
    console.error('replaceCommentMentions error:', error);
    throw new Error('Failed to update page comment mentions');
  }
}

export type KbPageCommentEmailContext = {
  organizationId: string;
  kbPageId: string;
  kbPageTitle: string;
  threadId: string;
  commentId: string;
  commentBody: string;
  authorFullname: string | null;
  orgName: string;
  orgSiteName: string;
  orgAvatarUrl: string | null;
  orgTheme: string | null;
};

export async function getKbPageCommentEmailContext(commentId: string): Promise<KbPageCommentEmailContext | null> {
  try {
    const [row] = await db
      .select({
        organizationId: schema.kbPage.organizationId,
        kbPageId: schema.kbPage.id,
        kbPageTitle: schema.kbPage.title,
        threadId: schema.kbPageCommentThread.id,
        commentId: schema.kbPageComment.id,
        commentBody: schema.kbPageComment.body,
        authorFullname: schema.profile.fullname,
        orgName: schema.organization.name,
        orgSiteName: schema.organization.siteName,
        orgAvatarUrl: schema.organization.avatarUrl,
        orgTheme: schema.organization.theme
      })
      .from(schema.kbPageComment)
      .innerJoin(schema.kbPageCommentThread, eq(schema.kbPageComment.threadId, schema.kbPageCommentThread.id))
      .innerJoin(schema.kbPage, eq(schema.kbPageCommentThread.kbPageId, schema.kbPage.id))
      .innerJoin(schema.organization, eq(schema.kbPage.organizationId, schema.organization.id))
      .leftJoin(schema.profile, eq(schema.kbPageComment.authorId, schema.profile.id))
      .where(and(eq(schema.kbPageComment.id, commentId), isNull(schema.kbPageComment.deletedAt)))
      .limit(1);

    if (!row?.orgSiteName) {
      return null;
    }

    return {
      ...row,
      orgSiteName: row.orgSiteName
    };
  } catch (error) {
    console.error('getKbPageCommentEmailContext error:', error);
    throw new Error('Failed to get page comment email context');
  }
}

export type KbTeamMentionMember = {
  profileId: string;
  name: string;
  avatarUrl: string | null;
};

/**
 * Admins and tutors of the organization who have a profile, with only the fields a mention picker shows.
 */
export async function listKbTeamMentionMembers(organizationId: string): Promise<KbTeamMentionMember[]> {
  try {
    const rows = await db
      .select({
        profileId: schema.profile.id,
        fullname: schema.profile.fullname,
        username: schema.profile.username,
        avatarUrl: schema.profile.avatarUrl
      })
      .from(schema.organizationmember)
      .innerJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR])
        )
      )
      .orderBy(asc(schema.profile.fullname));

    return rows.map((row) => ({
      profileId: row.profileId,
      name: row.fullname || row.username || '',
      avatarUrl: row.avatarUrl || null
    }));
  } catch (error) {
    console.error('listKbTeamMentionMembers error:', error);
    throw new Error('Failed to list organization team members');
  }
}

export type KbCommentEmailRecipient = { profileId: string; email: string; roleId: number };

/**
 * Emails of the given profiles that are admins or tutors of the organization. Students and outsiders are dropped.
 */
export async function getKbTeamRecipientEmails(
  organizationId: string,
  profileIds: string[]
): Promise<KbCommentEmailRecipient[]> {
  if (profileIds.length === 0) {
    return [];
  }

  try {
    const rows = await db
      .select({
        profileId: schema.profile.id,
        email: schema.profile.email,
        roleId: schema.organizationmember.roleId
      })
      .from(schema.organizationmember)
      .innerJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
          inArray(schema.profile.id, profileIds)
        )
      );

    return rows.filter((row): row is KbCommentEmailRecipient => Boolean(row.email));
  } catch (error) {
    console.error('getKbTeamRecipientEmails error:', error);
    throw new Error('Failed to get comment recipient emails');
  }
}

/**
 * Profile ids that follow comments on a page: its owner, thread creators and comment authors.
 * With `threadId`, only that thread's creator and authors count, plus the page owner.
 */
export async function getKbPageCommentFollowerIds(params: { kbPageId: string; threadId?: string }): Promise<string[]> {
  try {
    const threadFilter = params.threadId
      ? eq(schema.kbPageCommentThread.id, params.threadId)
      : eq(schema.kbPageCommentThread.kbPageId, params.kbPageId);

    const [kbPage] = await db
      .select({ ownerId: schema.kbPage.ownerId })
      .from(schema.kbPage)
      .where(eq(schema.kbPage.id, params.kbPageId))
      .limit(1);

    const threadCreators = await db
      .select({ profileId: schema.kbPageCommentThread.createdBy })
      .from(schema.kbPageCommentThread)
      .where(and(threadFilter, eq(schema.kbPageCommentThread.kbPageId, params.kbPageId)));

    const commentAuthors = await db
      .select({ profileId: schema.kbPageComment.authorId })
      .from(schema.kbPageComment)
      .innerJoin(schema.kbPageCommentThread, eq(schema.kbPageComment.threadId, schema.kbPageCommentThread.id))
      .where(
        and(
          threadFilter,
          eq(schema.kbPageCommentThread.kbPageId, params.kbPageId),
          eq(schema.kbPageComment.authorType, 'user'),
          isNull(schema.kbPageComment.deletedAt)
        )
      );

    const followerIds = new Set<string>();

    for (const profileId of [
      kbPage?.ownerId,
      ...threadCreators.map((row) => row.profileId),
      ...commentAuthors.map((row) => row.profileId)
    ]) {
      if (profileId) {
        followerIds.add(profileId);
      }
    }

    return [...followerIds];
  } catch (error) {
    console.error('getKbPageCommentFollowerIds error:', error);
    throw new Error('Failed to get page comment followers');
  }
}

export type { KbPageCommentAnchor };
