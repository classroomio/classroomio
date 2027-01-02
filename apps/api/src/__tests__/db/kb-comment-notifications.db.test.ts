import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants/roles';

const emailMocks = vi.hoisted(() => ({ enqueueTransactionalEmails: vi.fn() }));

vi.mock('@api/services/jobs/email-jobs', () => emailMocks);
vi.mock('@cio/core/utils/redis/kb-page-comments-pubsub', () => ({ publishKbPageCommentEvent: vi.fn() }));

import {
  createKbPageCommentReplyService,
  createKbPageCommentThreadService,
  listKbMentionMembersService
} from '@api/services/kb/comments';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type SentEmail = { template: string; to: string };

function sentEmails(): SentEmail[] {
  return emailMocks.enqueueTransactionalEmails.mock.calls.flatMap(([template, inputs]) =>
    (inputs as Array<{ to: string }>).map((input) => ({ template: template as string, to: input.to }))
  );
}

function sentTo(template: string): string[] {
  return sentEmails()
    .filter((email) => email.template === template)
    .map((email) => email.to)
    .sort();
}

async function waitForEmails() {
  await vi.waitFor(() => {
    const templates = new Set(emailMocks.enqueueTransactionalEmails.mock.calls.map(([template]) => template));
    expect(templates.has('kbPageCommentMention')).toBe(true);
    expect(templates.has('kbPageCommentNew') || templates.has('kbPageCommentReply')).toBe(true);
  });
}

function mention(profileId: string, label: string) {
  return `@[${label}](user:${profileId})`;
}

describe.skipIf(!shouldRun)('Knowledge Base comment notifications (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  const emailOf = (label: string) => `${label}-${runId}@kb-comments.test`;

  const createProfile = async (label: string, roleId: number, organizationId = orgId) => {
    const email = emailOf(label);
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({
      id: userRow.id,
      fullname: label,
      username: `${label}-${runId}`,
      email,
      avatarUrl: `https://x.test/${label}.png`
    });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId, profileId: userRow.id, roleId, status: 'ACTIVE' });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const anchor = (threadId: string) => ({ version: 1 as const, threadId, quotedText: 'passage' });

  const startThread = (kbPageId: string, body: string, userId: string, roleId: number) => {
    const threadId = randomUUID();

    return createKbPageCommentThreadService(orgId, userId, roleId, kbPageId, {
      threadId,
      anchor: anchor(threadId),
      body
    });
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values([
      { id: orgId, name: `KB comments ${runId}`, siteName: `kb-comments-${runId}` },
      { id: otherOrgId, name: `KB other ${runId}`, siteName: `kb-other-${runId}` }
    ]);

    ids.owner = await createProfile('owner', ROLE.ADMIN);
    ids.author = await createProfile('author', ROLE.TUTOR);
    ids.participant = await createProfile('participant', ROLE.TUTOR);
    ids.mentioned = await createProfile('mentioned', ROLE.TUTOR);
    ids.bystander = await createProfile('bystander', ROLE.TUTOR);
    ids.student = await createProfile('student', ROLE.STUDENT);
    ids.outsider = await createProfile('outsider', ROLE.ADMIN, otherOrgId);

    const [space] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgId, name: 'Team', slug: 'team', visibility: 'team', sortOrder: 0 })
      .returning();

    const [teamPage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId: orgId,
        ownerId: ids.owner,
        title: 'Discount approval',
        origin: 'organization',
        visibility: 'team',
        spaceId: space.id,
        status: 'published'
      })
      .returning();
    ids.teamPage = teamPage.id;

    const [privatePage] = await db
      .insert(schema.kbPage)
      .values({
        organizationId: orgId,
        ownerId: ids.author,
        title: 'Private notes',
        origin: 'organization',
        visibility: 'private',
        spaceId: null
      })
      .returning();
    ids.privatePage = privatePage.id;

    const earlierThreadId = randomUUID();
    await db.insert(schema.kbPageCommentThread).values({
      id: earlierThreadId,
      kbPageId: ids.teamPage,
      status: 'resolved',
      anchor: anchor(earlierThreadId),
      createdBy: ids.participant,
      authorType: 'user'
    });
    await db.insert(schema.kbPageComment).values([
      { threadId: earlierThreadId, authorId: ids.participant, authorType: 'user', body: 'First thoughts' },
      { threadId: earlierThreadId, authorId: ids.student, authorType: 'user', body: 'Student reply' },
      { threadId: earlierThreadId, authorId: ids.author, authorType: 'user', body: 'Author reply' }
    ]);
    ids.earlierThread = earlierThreadId;
  });

  beforeEach(() => {
    emailMocks.enqueueTransactionalEmails.mockReset();
    emailMocks.enqueueTransactionalEmails.mockResolvedValue([]);
  });

  afterAll(async () => {
    const pageIds = [ids.teamPage, ids.privatePage].filter(Boolean);
    const threads = await db
      .select({ id: schema.kbPageCommentThread.id })
      .from(schema.kbPageCommentThread)
      .where(inArray(schema.kbPageCommentThread.kbPageId, pageIds));
    const threadIds = threads.map((thread) => thread.id);

    if (threadIds.length > 0) {
      const comments = await db
        .select({ id: schema.kbPageComment.id })
        .from(schema.kbPageComment)
        .where(inArray(schema.kbPageComment.threadId, threadIds));
      const commentIds = comments.map((comment) => comment.id);

      if (commentIds.length > 0) {
        await db.delete(schema.kbPageCommentMention).where(inArray(schema.kbPageCommentMention.commentId, commentIds));
      }

      await db.delete(schema.kbPageComment).where(inArray(schema.kbPageComment.threadId, threadIds));
      await db.delete(schema.kbPageCommentThread).where(inArray(schema.kbPageCommentThread.id, threadIds));
    }

    await db.delete(schema.kbPageVersion).where(inArray(schema.kbPageVersion.kbPageId, pageIds));
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, [orgId]));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, [orgId]));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, [orgId, otherOrgId]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgId, otherOrgId]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('lists only admins and tutors of the organization, with id, name and avatar', async () => {
    const members = await listKbMentionMembersService(orgId);
    const memberIds = members.map((member) => member.profileId);

    expect(memberIds).toEqual(
      expect.arrayContaining([ids.owner, ids.author, ids.participant, ids.mentioned, ids.bystander])
    );
    expect(memberIds).not.toContain(ids.student);
    expect(memberIds).not.toContain(ids.outsider);
    expect(Object.keys(members[0]).sort()).toEqual(['avatarUrl', 'name', 'profileId']);
    expect(members.find((member) => member.profileId === ids.author)).toEqual({
      profileId: ids.author,
      name: 'author',
      avatarUrl: 'https://x.test/author.png'
    });
  });

  it('emails the owner and earlier participants about a new comment, once each, never the author or a student', async () => {
    const body = `Can we raise the cap? ${mention(ids.mentioned, 'mentioned')} ${mention(ids.participant, 'participant')}`;
    const thread = await startThread(ids.teamPage, body, ids.author, ROLE.TUTOR);
    await waitForEmails();

    expect(sentTo('kbPageCommentMention')).toEqual([emailOf('mentioned'), emailOf('participant')].sort());
    expect(sentTo('kbPageCommentNew')).toEqual([emailOf('owner')]);

    const recipients = sentEmails().map((email) => email.to);
    expect(new Set(recipients).size).toBe(recipients.length);
    expect(recipients).not.toContain(emailOf('author'));
    expect(recipients).not.toContain(emailOf('student'));
    expect(recipients).not.toContain(emailOf('bystander'));

    const mentions = await db
      .select({ profileId: schema.kbPageCommentMention.profileId })
      .from(schema.kbPageCommentMention)
      .where(inArray(schema.kbPageCommentMention.commentId, [thread.comments[0]!.id]));
    expect(mentions.map((row) => row.profileId).sort()).toEqual([ids.mentioned, ids.participant].sort());
  });

  it('drops mentions of students and of people outside the organization', async () => {
    const body = `${mention(ids.student, 'student')} ${mention(ids.outsider, 'outsider')} ${mention(ids.bystander, 'bystander')}`;
    const thread = await startThread(ids.teamPage, body, ids.author, ROLE.TUTOR);
    await waitForEmails();

    expect(sentTo('kbPageCommentMention')).toEqual([emailOf('bystander')]);
    expect(sentEmails().map((email) => email.to)).not.toContain(emailOf('outsider'));
    expect(sentEmails().map((email) => email.to)).not.toContain(emailOf('student'));

    const mentions = await db
      .select({ profileId: schema.kbPageCommentMention.profileId })
      .from(schema.kbPageCommentMention)
      .where(inArray(schema.kbPageCommentMention.commentId, [thread.comments[0]!.id]));
    expect(mentions.map((row) => row.profileId)).toEqual([ids.bystander]);
  });

  it('does not email a mentioned teammate who cannot read the page', async () => {
    const body = `Note to self ${mention(ids.bystander, 'bystander')}`;
    await startThread(ids.privatePage, body, ids.author, ROLE.TUTOR);

    await vi.waitFor(() => expect(emailMocks.enqueueTransactionalEmails).toHaveBeenCalled());
    expect(sentEmails()).toEqual([]);
  });

  it('emails thread participants about a reply without a second email for a mentioned participant', async () => {
    await createKbPageCommentReplyService(orgId, ids.owner, ROLE.ADMIN, ids.teamPage, ids.earlierThread, {
      body: `Agreed ${mention(ids.participant, 'participant')}`
    });
    await waitForEmails();

    expect(sentTo('kbPageCommentMention')).toEqual([emailOf('participant')]);
    expect(sentTo('kbPageCommentReply')).toEqual([emailOf('author')]);
    expect(sentEmails().map((email) => email.to)).not.toContain(emailOf('owner'));
    expect(sentEmails().map((email) => email.to)).not.toContain(emailOf('student'));
  });
});
