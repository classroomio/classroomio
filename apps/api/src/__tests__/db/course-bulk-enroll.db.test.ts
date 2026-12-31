import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ORG_INVITE_EXPIRY_MS } from '@cio/core/services/learning-path/path-invite-utils';
import { db } from '@cio/db/drizzle';
import { countActiveStudents } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import {
  parseCourseIdsFromInviteMetadata,
  parseMigrationCourseIdsFromInviteMetadata
} from '@cio/utils/functions/invite-metadata';

vi.hoisted(() => {
  process.env.PUBLIC_IS_SELFHOSTED = 'false';
});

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
  let adminId = '';
  let otherCourseId = '';

  const email = (label: string) => `${label}-${runId}@bulk-enroll.test`;

  const createOrg = async (label: string) => {
    const id = randomUUID();
    await db.insert(schema.organization).values({ id, name: label, siteName: `${label}-${runId}` });
    orgIds.push(id);

    return id;
  };

  const createCourse = async (
    organizationId: string,
    title: string,
    extra: Partial<typeof schema.course.$inferInsert> = {}
  ) => {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId }).returning();
    groupIds.push(group.id);
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug: `${title}-${runId}`, ...extra })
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

  const createSeatOrg = async (label: string, holders: number) => {
    const seatOrgId = await createOrg(label);
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: seatOrgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true, status: 'ACTIVE' });
    if (holders > 0) {
      await db.insert(schema.organizationmember).values(
        Array.from({ length: holders }, (_, index) => ({
          organizationId: seatOrgId,
          email: email(`${label}-holder-${index}`),
          roleId: ROLE.STUDENT,
          verified: false
        }))
      );
    }

    return { seatOrgId, seatCourseId: await createCourse(seatOrgId, label) };
  };

  const enroll = (
    courseId: string,
    emails: string[],
    overrides: Partial<Parameters<typeof runCourseBulkEnroll>[0]> = {}
  ) =>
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

  const allInvites = (organizationId: string, address: string) =>
    db
      .select()
      .from(schema.organizationInvite)
      .where(
        and(eq(schema.organizationInvite.organizationId, organizationId), eq(schema.organizationInvite.email, address))
      );

  const expireInvite = (organizationId: string, address: string) =>
    db
      .update(schema.organizationInvite)
      .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where(
        and(eq(schema.organizationInvite.organizationId, organizationId), eq(schema.organizationInvite.email, address))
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
    adminId = await createMember(orgId, 'admin', ROLE.ADMIN);
    otherCourseId = await createCourse(otherOrgId, 'other-org');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    if (courseIds.length > 0) {
      await db.delete(schema.courseCompletionRecord).where(inArray(schema.courseCompletionRecord.courseId, courseIds));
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
      const courseId = await createCourse(orgId, 'imported');
      const joinedId = await createMember(orgId, 'joined', ROLE.STUDENT);
      await createMember(orgId, 'tutor', ROLE.TUTOR);
      await createMember(orgId, 'archived', ROLE.STUDENT, 'ARCHIVED');

      const outcome = await enroll(courseId, [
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
      const courseId = await createCourse(orgId, 'rerun');
      await createMember(orgId, 'rerun-joined', ROLE.STUDENT);
      await enroll(courseId, [email('rerun-joined'), email('rerun-new')]);
      const [inviteBefore] = await liveInvites(orgId, email('rerun-new'));

      const outcome = await enroll(courseId, [email('rerun-joined'), email('rerun-new')]);

      expect(outcome).toMatchObject({ enrolled: 0, alreadyEnrolled: 1, invited: 0, alreadyInvited: 1 });
      expect(outcome.results).toContainEqual({
        email: email('rerun-new'),
        status: 'already_invited',
        inviteId: inviteBefore.id
      });
      expect(await courseMembers(courseId)).toHaveLength(1);
      expect(await grantsFor(courseId)).toHaveLength(1);
      expect(await orgMembersByEmail(orgId, email('rerun-new'))).toHaveLength(1);
      expect((await liveInvites(orgId, email('rerun-new'))).map((invite) => invite.id)).toEqual([inviteBefore.id]);
    });

    it('sends webhooks marked as an import and emails only when each switch is on', async () => {
      const courseId = await createCourse(orgId, 'imported-webhooks');
      await createMember(orgId, 'webhook-joined', ROLE.STUDENT);
      const apiKeyId = randomUUID();

      await enroll(courseId, [email('webhook-joined'), email('webhook-new')], {
        sendEmail: true,
        sendWebhooks: true,
        memberSource: { apiKeyId }
      });

      expect(mocks.memberAdded).toHaveBeenCalledWith(
        courseId,
        expect.objectContaining({ email: email('webhook-joined') }),
        expect.objectContaining({ source: expect.objectContaining({ method: 'import', apiKeyId }) })
      );
      expect(mocks.orgMemberAdded).toHaveBeenCalledWith(
        'organization.member.added',
        orgId,
        expect.objectContaining({ email: email('webhook-new') }),
        adminId
      );
      expect(mocks.courseEvent).toHaveBeenCalledWith(
        courseId,
        'course.invite.created',
        expect.objectContaining({ email: email('webhook-new') })
      );
      const templates = mocks.enqueueEmail.mock.calls.map(([template]) => template);
      expect(templates.sort()).toEqual(['studentCourseWelcome', 'studentOrgInvite']);
    });

    it('adds a course to a live invite in place, keeping its link', async () => {
      const first = await createCourse(orgId, 'in-place-1');
      const second = await createCourse(orgId, 'in-place-2');
      await enroll(first, [email('in-place')]);
      const [before] = await liveInvites(orgId, email('in-place'));

      const outcome = await enroll(second, [email('in-place')]);

      expect(outcome.results).toEqual([{ email: email('in-place'), status: 'invited', inviteId: before.id }]);
      const invites = await allInvites(orgId, email('in-place'));
      expect(invites).toHaveLength(1);
      expect(invites[0]).toMatchObject({ id: before.id, tokenHash: before.tokenHash, isRevoked: false });
      expect(parseCourseIdsFromInviteMetadata(invites[0].metadata).sort()).toEqual([first, second].sort());
      expect(parseMigrationCourseIdsFromInviteMetadata(invites[0].metadata).sort()).toEqual([first, second].sort());
    });

    it('moves an invite updated in place to a fresh expiry, never an earlier one', async () => {
      const first = await createCourse(orgId, 'expiry-1');
      const second = await createCourse(orgId, 'expiry-2');
      const [soon, later] = [email('expiry-soon'), email('expiry-later')];
      await enroll(first, [soon, later]);
      const farExpiry = new Date(Date.now() + 2 * ORG_INVITE_EXPIRY_MS).toISOString();
      const setExpiry = (address: string, expiresAt: string) =>
        db
          .update(schema.organizationInvite)
          .set({ expiresAt })
          .where(
            and(eq(schema.organizationInvite.organizationId, orgId), eq(schema.organizationInvite.email, address))
          );
      await setExpiry(soon, new Date(Date.now() + 60 * 60 * 1000).toISOString());
      await setExpiry(later, farExpiry);
      const startedAt = Date.now();

      await enroll(second, [soon, later]);

      const soonInvites = await allInvites(orgId, soon);
      const laterInvites = await allInvites(orgId, later);
      expect(soonInvites).toHaveLength(1);
      expect(laterInvites).toHaveLength(1);
      const [soonInvite] = soonInvites;
      const [laterInvite] = laterInvites;
      expect(new Date(soonInvite.expiresAt).getTime()).toBeGreaterThanOrEqual(startedAt + ORG_INVITE_EXPIRY_MS - 1000);
      expect(new Date(laterInvite.expiresAt).getTime()).toBe(new Date(farExpiry).getTime());
    });

    it('reissues a live invite with every course, and emails it, when emails are on', async () => {
      const first = await createCourse(orgId, 'reissue-1');
      const second = await createCourse(orgId, 'reissue-2');
      await enroll(first, [email('reissue')]);
      const [before] = await liveInvites(orgId, email('reissue'));
      vi.clearAllMocks();

      const outcome = await enroll(second, [email('reissue')], { sendEmail: true });

      const [after] = await liveInvites(orgId, email('reissue'));
      expect(after.id).not.toBe(before.id);
      expect(outcome.results).toEqual([{ email: email('reissue'), status: 'invited', inviteId: after.id }]);
      expect(parseCourseIdsFromInviteMetadata(after.metadata).sort()).toEqual([first, second].sort());
      expect(mocks.enqueueEmail).toHaveBeenCalledWith('studentOrgInvite', expect.anything());
    });

    it('runs the caller side effects only after the chunk commits', async () => {
      const courseId = await createCourse(orgId, 'after-commit');
      let seenAtEffect: unknown[] = [];
      const inChunk = vi.fn(async (join: { sideEffects: Array<() => Promise<void>> }) => {
        join.sideEffects.push(async () => {
          seenAtEffect = await liveInvites(orgId, email('after-commit'));
        });
      });

      await enroll(courseId, [email('after-commit')], { inChunk });

      expect(seenAtEffect).toHaveLength(1);
    });

    it('rolls a chunk back, and drops its queued side effects, when the caller work inside it fails', async () => {
      const courseId = await createCourse(orgId, 'rollback');
      const effect = vi.fn(async () => {});
      const inChunk = vi.fn(async (join: { sideEffects: Array<() => Promise<void>> }) => {
        join.sideEffects.push(effect);
        throw new Error('map row write failed');
      });

      const outcome = await enroll(courseId, [email('rollback')], { inChunk });

      expect(inChunk).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ status: 'invited' })], 0);
      expect(outcome.results).toEqual([{ email: email('rollback'), status: 'failed', reason: 'CHUNK_FAILED' }]);
      expect(await orgMembersByEmail(orgId, email('rollback'))).toHaveLength(0);
      expect(await liveInvites(orgId, email('rollback'))).toHaveLength(0);
      expect(effect).not.toHaveBeenCalled();
    });

    it('refuses a course from another organization and writes nothing', async () => {
      await expect(enroll(otherCourseId, [email('cross-org')])).rejects.toMatchObject({ code: 'COURSE_NOT_FOUND' });

      expect(await orgMembersByEmail(orgId, email('cross-org'))).toHaveLength(0);
      expect(await orgMembersByEmail(otherOrgId, email('cross-org'))).toHaveLength(0);
    });

    it('refuses a course students can only join through a learning path', async () => {
      const courseId = await createCourse(orgId, 'path-only', { enrollOnlyInLearningPath: true });
      await createMember(orgId, 'path-only-joined', ROLE.STUDENT);

      await expect(enroll(courseId, [email('path-only-joined')])).rejects.toMatchObject({ code: 'PATH_ONLY_COURSE' });
      expect(await courseMembers(courseId)).toHaveLength(0);
    });

    it('keeps what committed chunks enrolled when a later chunk is refused', async () => {
      const courseId = await createCourse(orgId, 'refused-later');
      const firstId = await createMember(orgId, 'refused-later-1', ROLE.STUDENT);
      await createMember(orgId, 'refused-later-2', ROLE.STUDENT);
      const inChunk = async (join: { tx: typeof db }, _results: unknown, index: number) => {
        if (index === 0) {
          await join.tx
            .update(schema.course)
            .set({ enrollOnlyInLearningPath: true })
            .where(eq(schema.course.id, courseId));
        }
      };

      const outcome = await enroll(courseId, [email('refused-later-1'), email('refused-later-2')], {
        chunkSize: 1,
        inChunk: inChunk as never
      });

      expect(outcome.results).toEqual([
        expect.objectContaining({ email: email('refused-later-1'), status: 'enrolled', profileId: firstId }),
        { email: email('refused-later-2'), status: 'failed', reason: 'PATH_ONLY_COURSE' }
      ]);
      expect((await courseMembers(courseId)).map((member) => member.profileId)).toEqual([firstId]);
    });

    it('fails a chunk over the seat limit and still enrolls a later student who needs no seat', async () => {
      const { seatOrgId, seatCourseId } = await createSeatOrg('seats', 18);
      const joinedId = await createMember(seatOrgId, 'seats-joined', ROLE.STUDENT);
      expect(await countActiveStudents(seatOrgId)).toBe(19);

      const outcome = await enroll(seatCourseId, [email('seat-1'), email('seat-2'), email('seats-joined')], {
        organizationId: seatOrgId,
        chunkSize: 1
      });

      expect(outcome.results).toEqual([
        expect.objectContaining({ email: email('seat-1'), status: 'invited' }),
        { email: email('seat-2'), status: 'failed', reason: 'QUOTA_EXCEEDED' },
        expect.objectContaining({ email: email('seats-joined'), status: 'enrolled', profileId: joinedId })
      ]);
      expect(await countActiveStudents(seatOrgId)).toBe(20);
      expect(await orgMembersByEmail(seatOrgId, email('seat-2'))).toHaveLength(0);
    });

    it('needs a seat to renew a lapsed invite', async () => {
      const { seatOrgId, seatCourseId } = await createSeatOrg('lapsed-full', 19);
      await enroll(seatCourseId, [email('lapsed-full')], { organizationId: seatOrgId });
      await expireInvite(seatOrgId, email('lapsed-full'));
      await db.insert(schema.organizationmember).values({
        organizationId: seatOrgId,
        email: email('lapsed-full-holder'),
        roleId: ROLE.STUDENT,
        verified: false
      });
      expect(await countActiveStudents(seatOrgId)).toBe(20);

      const outcome = await enroll(seatCourseId, [email('lapsed-full')], { organizationId: seatOrgId });

      expect(outcome.results).toEqual([{ email: email('lapsed-full'), status: 'failed', reason: 'QUOTA_EXCEEDED' }]);
      expect(await liveInvites(seatOrgId, email('lapsed-full'))).toHaveLength(1);
      expect(await countActiveStudents(seatOrgId)).toBe(20);
    });

    it('refreshes seat stats after renewing a lapsed invite, but not for a live invite left as it was', async () => {
      const { seatOrgId, seatCourseId } = await createSeatOrg('lapsed-renew', 0);
      await enroll(seatCourseId, [email('lapsed-renew')], { organizationId: seatOrgId });
      await expireInvite(seatOrgId, email('lapsed-renew'));
      vi.clearAllMocks();

      const renewed = await enroll(seatCourseId, [email('lapsed-renew')], { organizationId: seatOrgId });

      expect(renewed.results).toEqual([expect.objectContaining({ status: 'invited' })]);
      expect(mocks.invalidateOrgStats).toHaveBeenCalledWith(seatOrgId);
      vi.clearAllMocks();

      const unchanged = await enroll(seatCourseId, [email('lapsed-renew')], { organizationId: seatOrgId });

      expect(unchanged.results).toEqual([expect.objectContaining({ status: 'already_invited' })]);
      expect(mocks.invalidateOrgStats).not.toHaveBeenCalled();
    });

    it('creates the missing compliance record of a student who was already enrolled', async () => {
      const courseId = await createCourse(orgId, 'compliance', {
        type: 'COMPLIANCE',
        compliance: { retakeIntervalMonths: 12 },
        certificate: { deadline: new Date(Date.now() + 30 * 86_400_000).toISOString() }
      });
      const profileId = await createMember(orgId, 'compliance-joined', ROLE.STUDENT);
      const [course] = await db.select().from(schema.course).where(eq(schema.course.id, courseId));
      await db.insert(schema.groupmember).values({
        groupId: course!.groupId!,
        profileId,
        roleId: ROLE.STUDENT,
        email: email('compliance-joined')
      });

      const outcome = await enroll(courseId, [email('compliance-joined')]);

      expect(outcome.results).toEqual([expect.objectContaining({ status: 'already_enrolled', profileId })]);
      const records = await db
        .select()
        .from(schema.courseCompletionRecord)
        .where(eq(schema.courseCompletionRecord.courseId, courseId));
      expect(records.map((record) => record.profileId)).toEqual([profileId]);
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
      const courseId = await createCourse(orgId, 'tagged');
      const tagsBefore = await orgTagCount(orgId);
      await assignCourseTagsByName(orgId, courseId, { tagNames: ['Safety', 'Onboarding'], mode: 'replace' });
      expect(await tagNames(courseId)).toEqual(['Onboarding', 'Safety']);

      await assignCourseTagsByName(orgId, courseId, { tagNames: [' safety ', 'Compliance'], mode: 'merge' });
      expect(await tagNames(courseId)).toEqual(['Compliance', 'Onboarding', 'Safety']);
      expect(await orgTagCount(orgId)).toBe(tagsBefore + 3);

      const replaced = await assignCourseTagsByName(orgId, courseId, { tagNames: ['Compliance'], mode: 'replace' });
      expect(replaced.map((tag) => tag.name)).toEqual(['Compliance']);
      expect(await tagNames(courseId)).toEqual(['Compliance']);
      expect(await orgTagCount(orgId)).toBe(tagsBefore + 3);
    });

    it("refuses another organization's course and leaves no new tags behind", async () => {
      const tagsBefore = await orgTagCount(orgId);
      await expect(
        assignCourseTagsByName(orgId, otherCourseId, { tagNames: ['Stray'], mode: 'replace' })
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(await orgTagCount(orgId)).toBe(tagsBefore);
      expect(await tagNames(otherCourseId)).toEqual([]);
    });

    it("joins a caller's transaction and rolls back with it", async () => {
      const courseId = await createCourse(orgId, 'tag-rollback');
      const tagsBefore = await orgTagCount(orgId);
      await expect(
        db.transaction(async (tx) => {
          const join = { tx, sideEffects: [] };
          await assignCourseTagsByName(orgId, courseId, { tagNames: ['Joined'], mode: 'replace' }, join);
          await runSideEffects(join.sideEffects);
          throw new Error('caller failed');
        })
      ).rejects.toThrow('caller failed');

      expect(await tagNames(courseId)).toEqual([]);
      expect(await orgTagCount(orgId)).toBe(tagsBefore);
    });
  });
});
