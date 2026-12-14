import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import { countActiveStudents } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { parseCourseIdsFromInviteMetadata } from '@cio/utils/functions/invite-metadata';

const mocks = vi.hoisted(() => ({
  enqueueEmail: vi.fn(async (_template: string, _input: unknown) => true),
  memberAdded: vi.fn(async () => {}),
  orgMemberAdded: vi.fn(async () => {}),
  courseEvent: vi.fn(async () => {}),
  invalidateOrgStats: vi.fn(async () => {}),
  notifyStudentMilestone: vi.fn(async () => {})
}));

vi.mock('@cio/core/services/learning-path/template-email', () => ({ enqueueWorkerTemplateEmail: mocks.enqueueEmail }));
vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: mocks.invalidateOrgStats
}));
vi.mock('@cio/core/services/organization/student-milestone', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  notifyStudentMilestone: mocks.notifyStudentMilestone
}));
vi.mock('@cio/core/services/webhook/emit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  emitCourseMemberAddedWebhookEvent: mocks.memberAdded,
  emitOrganizationMemberWebhookEvent: mocks.orgMemberAdded,
  emitCourseWebhookEvent: mocks.courseEvent
}));

const { runCourseBulkEnroll } = await import('@cio/core/services/course/bulk-enroll');
const { assignCourseTagsByName } = await import('@cio/core/services/tag/assign-by-name');
const { runSideEffects } = await import('@cio/core/utils/join-transaction');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

describe('course bulk enroll and tag assignment in core (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];
  const userIds: string[] = [];
  let orgId = '';
  let otherOrgId = '';
  let seatOrgId = '';
  let adminId = '';
  let courseId = '';
  let webhookCourseId = '';
  let pathOnlyCourseId = '';
  let otherCourseId = '';
  let seatCourseId = '';

  const email = (label: string) => `${label}-${runId}@bulk-enroll.test`;

  const createOrg = async (label: string) => {
    const id = randomUUID();
    await db.insert(schema.organization).values({ id, name: label, siteName: `${label}-${runId}` });
    orgIds.push(id);

    return id;
  };

  const createCourse = async (organizationId: string, title: string, enrollOnlyInLearningPath = false) => {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId }).returning();
    groupIds.push(group.id);
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug: `${title}-${runId}`, enrollOnlyInLearningPath })
      .returning();
    courseIds.push(course.id);

    return course.id;
  };

  const createMember = async (organizationId: string, label: string, roleId: number, status = 'ACTIVE') => {
    const address = email(label);
    const [user] = await db
      .insert(schema.user)
      .values({ name: label, email: address, emailVerified: true })
      .returning();
    await db
      .insert(schema.profile)
      .values({ id: user.id, fullname: label, username: `${label}-${runId}`, email: address });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId, profileId: user.id, roleId, verified: true, status: status as 'ACTIVE' });
    userIds.push(user.id);

    return user.id;
  };

  const enroll = (emails: string[], overrides: Partial<Parameters<typeof runCourseBulkEnroll>[0]> = {}) =>
    runCourseBulkEnroll({
      organizationId: orgId,
      actorProfileId: adminId,
      courseId,
      emails,
      chunkSize: 50,
      sendEmail: false,
      sendWebhooks: false,
      ...overrides
    });

  const courseMembers = (id: string) =>
    db
      .select({ id: schema.groupmember.id, profileId: schema.groupmember.profileId })
      .from(schema.groupmember)
      .innerJoin(schema.course, eq(schema.course.groupId, schema.groupmember.groupId))
      .where(eq(schema.course.id, id));

  const grantsFor = (id: string) =>
    db.select().from(schema.courseEnrollmentGrant).where(eq(schema.courseEnrollmentGrant.courseId, id));

  const orgMembersByEmail = (organizationId: string, address: string) =>
    db
      .select()
      .from(schema.organizationmember)
      .where(
        and(eq(schema.organizationmember.organizationId, organizationId), eq(schema.organizationmember.email, address))
      );

  const liveInvites = (organizationId: string, address: string) =>
    db
      .select()
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, organizationId),
          eq(schema.organizationInvite.email, address),
          eq(schema.organizationInvite.isRevoked, false)
        )
      );

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    orgId = await createOrg('bulk-enroll');
    otherOrgId = await createOrg('bulk-enroll-other');
    seatOrgId = await createOrg('bulk-enroll-seats');
    adminId = await createMember(orgId, 'admin', ROLE.ADMIN);
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: seatOrgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true, status: 'ACTIVE' });
    courseId = await createCourse(orgId, 'imported');
    webhookCourseId = await createCourse(orgId, 'imported-webhooks');
    pathOnlyCourseId = await createCourse(orgId, 'path-only', true);
    otherCourseId = await createCourse(otherOrgId, 'other-org');
    seatCourseId = await createCourse(seatOrgId, 'seats');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    if (courseIds.length > 0) {
      await db.delete(schema.courseEnrollmentGrant).where(inArray(schema.courseEnrollmentGrant.courseId, courseIds));
      await db.delete(schema.tagAssignment).where(inArray(schema.tagAssignment.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (orgIds.length > 0) {
      await db.delete(schema.tag).where(inArray(schema.tag.organizationId, orgIds));
      await db.delete(schema.tagGroup).where(inArray(schema.tagGroup.organizationId, orgIds));
      await db
        .delete(schema.organizationInviteAudit)
        .where(inArray(schema.organizationInviteAudit.organizationId, orgIds));
      await db.delete(schema.organizationInvite).where(inArray(schema.organizationInvite.organizationId, orgIds));
      await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    }
    if (userIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
      await db.delete(schema.user).where(inArray(schema.user.id, userIds));
    }
  });

  describe('runCourseBulkEnroll', () => {
    it('adds joined students with a MIGRATION grant, invites unknown emails onto the course, and refuses the rest', async () => {
      const joinedId = await createMember(orgId, 'joined', ROLE.STUDENT);
      await createMember(orgId, 'tutor', ROLE.TUTOR);
      await createMember(orgId, 'archived', ROLE.STUDENT, 'ARCHIVED');

      const outcome = await enroll([
        email('joined').toUpperCase(),
        email('joined'),
        email('new'),
        email('tutor'),
        email('archived'),
        'not-an-email'
      ]);

      const byEmail = new Map(outcome.results.map((result) => [result.email, result]));
      expect(byEmail.get(email('joined'))).toMatchObject({ status: 'enrolled', profileId: joinedId });
      expect(byEmail.get(email('new'))).toMatchObject({ status: 'invited' });
      expect(byEmail.get(email('tutor'))).toMatchObject({ status: 'failed', reason: 'STAFF' });
      expect(byEmail.get(email('archived'))).toMatchObject({ status: 'failed', reason: 'ARCHIVED' });
      expect(byEmail.get('not-an-email')).toMatchObject({ status: 'failed', reason: 'INVALID_EMAIL' });
      expect(outcome).toMatchObject({ requested: 5, enrolled: 1, invited: 1, failed: 3 });

      expect((await courseMembers(courseId)).map((member) => member.profileId)).toEqual([joinedId]);
      const grants = await grantsFor(courseId);
      expect(grants).toHaveLength(1);
      expect(grants[0]).toMatchObject({ source: 'MIGRATION', profileId: joinedId, grantedByProfileId: adminId });

      const [pending] = await orgMembersByEmail(orgId, email('new'));
      expect(pending).toMatchObject({ roleId: ROLE.STUDENT, profileId: null });
      const invites = await liveInvites(orgId, email('new'));
      expect(invites).toHaveLength(1);
      expect(parseCourseIdsFromInviteMetadata(invites[0].metadata)).toEqual([courseId]);
      expect(await liveInvites(orgId, email('tutor'))).toHaveLength(0);

      expect(mocks.enqueueEmail).not.toHaveBeenCalled();
      expect(mocks.memberAdded).not.toHaveBeenCalled();
      expect(mocks.orgMemberAdded).not.toHaveBeenCalled();
      expect(mocks.courseEvent).not.toHaveBeenCalled();
    });

    it('changes nothing on a second run', async () => {
      const [inviteBefore] = await liveInvites(orgId, email('new'));

      const outcome = await enroll([email('joined'), email('new')]);

      expect(outcome).toMatchObject({ enrolled: 0, alreadyEnrolled: 1, invited: 0, alreadyInvited: 1 });
      expect(outcome.results).toContainEqual({
        email: email('new'),
        status: 'already_invited',
        inviteId: inviteBefore.id
      });
      expect(await courseMembers(courseId)).toHaveLength(1);
      expect(await grantsFor(courseId)).toHaveLength(1);
      expect(await orgMembersByEmail(orgId, email('new'))).toHaveLength(1);
      expect((await liveInvites(orgId, email('new'))).map((invite) => invite.id)).toEqual([inviteBefore.id]);
    });

    it('sends webhooks marked as an import and emails only when each switch is on', async () => {
      const apiKeyId = randomUUID();

      await runCourseBulkEnroll({
        organizationId: orgId,
        actorProfileId: adminId,
        courseId: webhookCourseId,
        emails: [email('joined'), email('webhook-new')],
        chunkSize: 50,
        sendEmail: true,
        sendWebhooks: true,
        memberSource: { apiKeyId }
      });

      expect(mocks.memberAdded).toHaveBeenCalledWith(
        webhookCourseId,
        expect.objectContaining({ email: email('joined') }),
        expect.objectContaining({ source: expect.objectContaining({ method: 'import', apiKeyId }) })
      );
      expect(mocks.orgMemberAdded).toHaveBeenCalledWith(
        'organization.member.added',
        orgId,
        expect.objectContaining({ email: email('webhook-new') }),
        adminId
      );
      expect(mocks.courseEvent).toHaveBeenCalledWith(
        webhookCourseId,
        'course.invite.created',
        expect.objectContaining({ email: email('webhook-new') })
      );
      const templates = mocks.enqueueEmail.mock.calls.map(([template]) => template);
      expect(templates.sort()).toEqual(['studentCourseWelcome', 'studentOrgInvite']);
    });

    it('runs the caller side effects only after the chunk commits', async () => {
      let seenAtEffect: unknown[] = [];
      const inChunk = vi.fn(async (join: { sideEffects: Array<() => Promise<void>> }) => {
        join.sideEffects.push(async () => {
          seenAtEffect = await liveInvites(orgId, email('after-commit'));
        });
      });

      await enroll([email('after-commit')], { inChunk });

      expect(seenAtEffect).toHaveLength(1);
    });

    it('rolls a chunk back, and drops its queued side effects, when the caller work inside it fails', async () => {
      const effect = vi.fn(async () => {});
      const inChunk = vi.fn(async (join: { sideEffects: Array<() => Promise<void>> }) => {
        join.sideEffects.push(effect);
        throw new Error('map row write failed');
      });

      const outcome = await enroll([email('rollback')], { inChunk });

      expect(inChunk).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ status: 'invited' })]);
      expect(outcome.results).toEqual([{ email: email('rollback'), status: 'failed', reason: 'CHUNK_FAILED' }]);
      expect(await orgMembersByEmail(orgId, email('rollback'))).toHaveLength(0);
      expect(await liveInvites(orgId, email('rollback'))).toHaveLength(0);
      expect(effect).not.toHaveBeenCalled();
    });

    it('refuses a course from another organization and writes nothing', async () => {
      await expect(enroll([email('cross-org')], { courseId: otherCourseId })).rejects.toMatchObject({
        code: 'COURSE_NOT_FOUND'
      });

      expect(await orgMembersByEmail(orgId, email('cross-org'))).toHaveLength(0);
      expect(await orgMembersByEmail(otherOrgId, email('cross-org'))).toHaveLength(0);
    });

    it('refuses a course students can only join through a learning path', async () => {
      await expect(enroll([email('joined')], { courseId: pathOnlyCourseId })).rejects.toMatchObject({
        code: 'PATH_ONLY_COURSE'
      });
      expect(await courseMembers(pathOnlyCourseId)).toHaveLength(0);
    });

    it('checks seats in every chunk and fails the rest of the run once the limit is reached', async () => {
      await db.insert(schema.organizationmember).values(
        Array.from({ length: 19 }, (_, index) => ({
          organizationId: seatOrgId,
          email: email(`holder-${index}`),
          roleId: ROLE.STUDENT,
          verified: false
        }))
      );
      expect(await countActiveStudents(seatOrgId)).toBe(19);

      const outcome = await enroll([email('seat-1'), email('seat-2'), email('seat-3')], {
        organizationId: seatOrgId,
        courseId: seatCourseId,
        chunkSize: 1
      });

      expect(outcome.results.map((result) => result.status)).toEqual(['invited', 'failed', 'failed']);
      expect(outcome.results.slice(1)).toEqual([
        { email: email('seat-2'), status: 'failed', reason: 'QUOTA_EXCEEDED' },
        { email: email('seat-3'), status: 'failed', reason: 'QUOTA_EXCEEDED' }
      ]);
      expect(await countActiveStudents(seatOrgId)).toBe(20);
      expect(await orgMembersByEmail(seatOrgId, email('seat-2'))).toHaveLength(0);
    });

    it('needs a seat to renew a lapsed invite', async () => {
      await db
        .update(schema.organizationInvite)
        .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
        .where(
          and(
            eq(schema.organizationInvite.organizationId, seatOrgId),
            eq(schema.organizationInvite.email, email('seat-1'))
          )
        );
      await db
        .insert(schema.organizationmember)
        .values({ organizationId: seatOrgId, email: email('holder-20'), roleId: ROLE.STUDENT, verified: false });
      expect(await countActiveStudents(seatOrgId)).toBe(20);

      const outcome = await enroll([email('seat-1')], { organizationId: seatOrgId, courseId: seatCourseId });

      expect(outcome.results).toEqual([{ email: email('seat-1'), status: 'failed', reason: 'QUOTA_EXCEEDED' }]);
      expect(await liveInvites(seatOrgId, email('seat-1'))).toHaveLength(1);
      expect(await countActiveStudents(seatOrgId)).toBe(20);
    });
  });

  describe('assignCourseTagsByName', () => {
    const tagNames = async (id: string) =>
      (
        await db
          .select({ name: schema.tag.name })
          .from(schema.tagAssignment)
          .innerJoin(schema.tag, eq(schema.tag.id, schema.tagAssignment.tagId))
          .where(eq(schema.tagAssignment.courseId, id))
      )
        .map((row) => row.name)
        .sort();

    const orgTagCount = async (organizationId: string) =>
      (await db.select().from(schema.tag).where(eq(schema.tag.organizationId, organizationId))).length;

    it('creates missing tags once, merges or replaces, and reuses tags on a second call', async () => {
      await assignCourseTagsByName(orgId, courseId, { tagNames: ['Safety', 'Onboarding'], mode: 'replace' });
      expect(await tagNames(courseId)).toEqual(['Onboarding', 'Safety']);

      await assignCourseTagsByName(orgId, courseId, { tagNames: [' safety ', 'Compliance'], mode: 'merge' });
      expect(await tagNames(courseId)).toEqual(['Compliance', 'Onboarding', 'Safety']);
      expect(await orgTagCount(orgId)).toBe(3);

      const replaced = await assignCourseTagsByName(orgId, courseId, { tagNames: ['Compliance'], mode: 'replace' });
      expect(replaced.map((tag) => tag.name)).toEqual(['Compliance']);
      expect(await tagNames(courseId)).toEqual(['Compliance']);
      expect(await orgTagCount(orgId)).toBe(3);
    });

    it("refuses another organization's course and leaves no new tags behind", async () => {
      await expect(
        assignCourseTagsByName(orgId, otherCourseId, { tagNames: ['Stray'], mode: 'replace' })
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(await orgTagCount(orgId)).toBe(3);
      expect(await tagNames(otherCourseId)).toEqual([]);
    });

    it("joins a caller's transaction and rolls back with it", async () => {
      await expect(
        db.transaction(async (tx) => {
          const join = { tx, sideEffects: [] };
          await assignCourseTagsByName(orgId, webhookCourseId, { tagNames: ['Joined'], mode: 'replace' }, join);
          await runSideEffects(join.sideEffects);
          throw new Error('caller failed');
        })
      ).rejects.toThrow('caller failed');

      expect(await tagNames(webhookCourseId)).toEqual([]);
      expect(await orgTagCount(orgId)).toBe(3);
    });
  });
});
