import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { upsertOrganizationMemberEmailNotifications } from '@cio/db/queries/notifications';
import { ROLE } from '@cio/utils/constants/roles';

const mocks = vi.hoisted(() => ({
  enqueueEmailSends: vi.fn(),
  settledTemplates: [] as string[]
}));

vi.mock('@cio/jobs', () => ({
  enqueueEmailSend: vi.fn(),
  enqueueEmailSends: mocks.enqueueEmailSends,
  isRedisConfigured: () => true
}));
vi.mock('@cio/core/services/email/localization', () => {
  const getStudentEmailDeliveryLocale = vi.fn().mockResolvedValue('en');

  return { getStudentEmailDeliveryLocale };
});
vi.mock('@cio/core/utils/redis/kb-page-comments-pubsub', () => ({ publishKbPageCommentEvent: vi.fn() }));
vi.mock('@api/services/jobs/email-jobs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/services/jobs/email-jobs')>();

  return {
    ...actual,
    enqueueTransactionalEmails: async (...args: Parameters<typeof actual.enqueueTransactionalEmails>) => {
      try {
        return await actual.enqueueTransactionalEmails(...args);
      } finally {
        mocks.settledTemplates.push(args[0]);
      }
    }
  };
});

import { createKbPageCommentReplyService, createKbPageCommentThreadService } from '@api/services/kb/comments';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type QueuedJob = { payload: { template: string; to: string } };

function queuedTo(template: string): string[] {
  return mocks.enqueueEmailSends.mock.calls
    .flatMap(([jobs]) => jobs as QueuedJob[])
    .filter((job) => job.payload.template === template)
    .map((job) => job.payload.to)
    .sort();
}

async function waitForSettled(...templates: string[]) {
  await vi.waitFor(() => {
    for (const template of templates) {
      expect(mocks.settledTemplates).toContain(template);
    }
  });
}

function mention(profileId: string, label: string) {
  return `@[${label}](user:${profileId})`;
}

describe.skipIf(!shouldRun)('Knowledge Base comments email preference (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  const emailOf = (label: string) => `${label}-${runId}@kb-comment-prefs.test`;

  const createProfile = async (label: string, roleId: number) => {
    const email = emailOf(label);
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId, status: 'ACTIVE' });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const anchor = (threadId: string) => ({ version: 1 as const, threadId, quotedText: 'passage' });

  const startThread = (body: string) => {
    const threadId = randomUUID();

    return createKbPageCommentThreadService(orgId, ids.author, ROLE.TUTOR, ids.page, {
      threadId,
      anchor: anchor(threadId),
      body
    });
  };

  const setKbComments = (profileId: string, kbComments: boolean) =>
    upsertOrganizationMemberEmailNotifications(profileId, orgId, { kbComments });

  const setOrgKbComments = (kbComments: boolean) =>
    db
      .update(schema.organization)
      .set({ settings: { emailNotifications: { kbComments } } })
      .where(eq(schema.organization.id, orgId));

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' }
      ])
      .onConflictDoNothing();
    await db
      .insert(schema.organization)
      .values({ id: orgId, name: `KB prefs ${runId}`, siteName: `kb-prefs-${runId}` });

    ids.owner = await createProfile('owner', ROLE.ADMIN);
    ids.author = await createProfile('author', ROLE.TUTOR);
    ids.participant = await createProfile('participant', ROLE.TUTOR);
    ids.mentioned = await createProfile('mentioned', ROLE.TUTOR);
    ids.bystander = await createProfile('bystander', ROLE.TUTOR);

    const [space] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgId, name: 'Team', slug: 'team', visibility: 'team', sortOrder: 0 })
      .returning();
    const [page] = await db
      .insert(schema.kbPage)
      .values({
        organizationId: orgId,
        ownerId: ids.owner,
        title: 'Refund policy',
        origin: 'organization',
        visibility: 'team',
        spaceId: space.id,
        status: 'published'
      })
      .returning();
    ids.page = page.id;

    const earlierThreadId = randomUUID();
    await db.insert(schema.kbPageCommentThread).values({
      id: earlierThreadId,
      kbPageId: ids.page,
      status: 'open',
      anchor: anchor(earlierThreadId),
      createdBy: ids.participant,
      authorType: 'user'
    });
    await db
      .insert(schema.kbPageComment)
      .values({ threadId: earlierThreadId, authorId: ids.participant, authorType: 'user', body: 'First thoughts' });
    ids.earlierThread = earlierThreadId;
  });

  beforeEach(async () => {
    mocks.settledTemplates.length = 0;
    mocks.enqueueEmailSends.mockReset();
    mocks.enqueueEmailSends.mockImplementation(async (jobs: unknown[]) => jobs.map((_, index) => `job-${index}`));

    await setOrgKbComments(true);
    for (const profileId of [ids.owner, ids.participant, ids.mentioned, ids.bystander]) {
      await setKbComments(profileId, true);
    }
  });

  afterAll(async () => {
    const threads = await db
      .select({ id: schema.kbPageCommentThread.id })
      .from(schema.kbPageCommentThread)
      .where(eq(schema.kbPageCommentThread.kbPageId, ids.page));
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

    await db.delete(schema.kbPageVersion).where(eq(schema.kbPageVersion.kbPageId, ids.page));
    await db.delete(schema.kbPage).where(eq(schema.kbPage.organizationId, orgId));
    await db.delete(schema.kbSpace).where(eq(schema.kbSpace.organizationId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('stores the switch on by default and saves it per member', async () => {
    const [member] = await db
      .select({ id: schema.organizationmember.id })
      .from(schema.organizationmember)
      .where(
        and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.profileId, ids.author))
      );
    const [stored] = await db
      .insert(schema.organizationmemberEmailNotifications)
      .values({ organizationMemberId: member.id })
      .returning();

    expect(stored.kbComments).toBe(true);
    expect((await setKbComments(ids.author, false)).kbComments).toBe(false);
  });

  it('skips the new comment email for a page owner who turned Knowledge Base comments off', async () => {
    await setKbComments(ids.owner, false);

    await startThread('Should refunds need approval?');
    await waitForSettled('kbPageCommentMention', 'kbPageCommentNew');

    expect(queuedTo('kbPageCommentNew')).toEqual([emailOf('participant')]);
  });

  it('skips the reply email for a thread participant who turned Knowledge Base comments off', async () => {
    await setKbComments(ids.participant, false);

    await createKbPageCommentReplyService(orgId, ids.author, ROLE.TUTOR, ids.page, ids.earlierThread, {
      body: 'Agreed'
    });
    await waitForSettled('kbPageCommentMention', 'kbPageCommentReply');

    expect(queuedTo('kbPageCommentReply')).toEqual([emailOf('owner')]);
  });

  it('skips the mention email for a teammate who turned Knowledge Base comments off', async () => {
    await setKbComments(ids.mentioned, false);

    await startThread(`Thoughts? ${mention(ids.mentioned, 'mentioned')} ${mention(ids.bystander, 'bystander')}`);
    await waitForSettled('kbPageCommentMention', 'kbPageCommentNew');

    expect(queuedTo('kbPageCommentMention')).toEqual([emailOf('bystander')]);
  });

  it('sends none of the three emails when the organization turns Knowledge Base comments off', async () => {
    await setOrgKbComments(false);

    await startThread(`New idea ${mention(ids.mentioned, 'mentioned')}`);
    await waitForSettled('kbPageCommentMention', 'kbPageCommentNew');
    await createKbPageCommentReplyService(orgId, ids.author, ROLE.TUTOR, ids.page, ids.earlierThread, {
      body: `Following up ${mention(ids.bystander, 'bystander')}`
    });
    await waitForSettled('kbPageCommentReply');

    expect(queuedTo('kbPageCommentNew')).toEqual([]);
    expect(queuedTo('kbPageCommentReply')).toEqual([]);
    expect(queuedTo('kbPageCommentMention')).toEqual([]);
  });

  it('still sends all three emails while the switch is on', async () => {
    await startThread(`Another question ${mention(ids.mentioned, 'mentioned')}`);
    await waitForSettled('kbPageCommentMention', 'kbPageCommentNew');
    await createKbPageCommentReplyService(orgId, ids.author, ROLE.TUTOR, ids.page, ids.earlierThread, {
      body: `Looping in ${mention(ids.bystander, 'bystander')}`
    });
    await waitForSettled('kbPageCommentReply');

    expect(queuedTo('kbPageCommentNew')).toEqual([emailOf('owner'), emailOf('participant')].sort());
    expect(queuedTo('kbPageCommentMention')).toEqual([emailOf('bystander'), emailOf('mentioned')].sort());
    expect(queuedTo('kbPageCommentReply')).toEqual([emailOf('owner'), emailOf('participant')].sort());
  });
});
