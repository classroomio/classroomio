import { createHash, randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import type { Context, Next } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import { upsertJobStep } from '@cio/db/queries/jobs';
import { countActiveStudents } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import {
  parseCourseIdsFromInviteMetadata,
  parseMigrationCourseIdsFromInviteMetadata
} from '@cio/utils/functions/invite-metadata';

type TLaunchJob = { organizationId: string; runId: string; launchId: string };

const state = vi.hoisted(() => ({
  auth: { orgId: '', actorId: '', scopes: ['public_api:*'] as string[], type: 'api' as string },
  launches: [] as TLaunchJob[],
  launchJobStates: {} as Record<string, string>,
  onEvents: null as null | ((events: any[]) => Promise<void>)
}));

const mocks = vi.hoisted(() => ({
  email: vi.fn(async (_template: string, _input: unknown) => true),
  memberAdded: vi.fn(async () => {}),
  orgMemberAdded: vi.fn(async () => {}),
  courseEvent: vi.fn(async () => {}),
  publishWebhook: vi.fn(async () => {}),
  events: vi.fn(async (events: any[]) => {
    await state.onEvents?.(events);
  })
}));

vi.mock('@api/middlewares/automation-key-or-oauth', () => ({
  automationKeyOrOAuthMiddleware: async (c: Context, next: Next) => {
    c.set('automationKey', {
      id: 'key',
      organizationId: state.auth.orgId,
      createdByProfileId: state.auth.actorId,
      scopes: state.auth.scopes,
      type: state.auth.type
    } as never);
    c.set('orgId', state.auth.orgId);
    c.set('actorId', state.auth.actorId);
    await next();
  }
}));
vi.mock('@api/middlewares/rate-limiter', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createRateLimiter: () => async (_c: Context, next: Next) => next(),
  createAuthenticationFailureRateLimiter: () => async (_c: Context, next: Next) => next()
}));
vi.mock('@api/services/organization/automation-usage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  assertPublicApiAllowed: async () => 'EARLY_ADOPTER',
  reserveMcpAutomationUsage: async () => 'reservation',
  completeMcpAutomationUsage: async () => undefined,
  releaseMcpAutomationUsage: async () => undefined
}));
vi.mock('@cio/core/config/storage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getStorageConfig: () => ({ bucketDocuments: 'private-documents' })
}));
vi.mock('@cio/core/utils/s3', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  uploadToS3: async () => ({ success: true })
}));
vi.mock('@cio/jobs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  enqueueMigrationRun: async (input: { runId: string }) => ({ jobId: `migration-run-${input.runId}` }),
  getMigrationLaunchJobState: async (launchId: string) => state.launchJobStates[launchId] ?? null,
  enqueueMigrationLaunch: async (input: TLaunchJob) => {
    state.launches.push(input);
    return { jobId: `migration-launch-${input.launchId}` };
  }
}));
vi.mock('@cio/core/services/learning-path/template-email', () => ({ enqueueWorkerTemplateEmail: mocks.email }));
vi.mock('@cio/core/services/webhook/emit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  emitCourseMemberAddedWebhookEvent: mocks.memberAdded,
  emitOrganizationMemberWebhookEvent: mocks.orgMemberAdded,
  emitCourseWebhookEvent: mocks.courseEvent,
  emitCoursePublishWebhookEvent: mocks.publishWebhook
}));
vi.mock('@cio/core/services/posthog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureServerEvents: mocks.events
}));
vi.mock('@cio/core/utils/redis/analytics-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateAnalyticsCourseStructure: async () => undefined
}));
vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: async () => undefined
}));
vi.mock('@cio/core/services/organization/student-milestone', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  notifyStudentMilestone: async () => undefined
}));

const { v1Router } = await import('@api/routes/v1');
const { Hono } = await import('@api/utils/hono');
const { MIGRATION_JOB_DOMAIN, runMigration, sourceIdDigest } = await import('@cio/core/services/migration/runner');
const { finishExhaustedMigrationLaunch, reapStalledMigrationLaunches, runMigrationLaunch } = await import(
  '@cio/core/services/migration/launch'
);
const { acceptOrganizationInvite } = await import('@api/services/organization/invite');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

const app = new Hono().route('/public-api/v1', v1Router);
type TBody = { success: boolean; data?: any; code?: string };

describe('migration launch (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const userIds: string[] = [];

  const email = (label: string) => `${label}-${suffix}@launch.test`;

  const course = (sourceId: string) => ({
    sourceId,
    title: `Course ${sourceId}`,
    description: '<p>About</p>',
    sections: [],
    exercises: [],
    lessons: [{ sourceId: `${sourceId}-l1`, title: 'Welcome', order: 1, blocks: [{ type: 'note', html: '<p>Hi</p>' }] }]
  });

  const pkg = (system: string, courses: string[], students: Array<[string, string, string[]]>) => ({
    formatVersion: 1,
    source: { system },
    courses: courses.map(course),
    students: students.map(([sourceId, address, enrolled]) => ({
      sourceId,
      email: address,
      enrollments: enrolled.map((courseSourceId) => ({ courseSourceId }))
    }))
  });

  const post = (path: string, body: unknown) =>
    app.request(`/public-api/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  const json = async (response: Response) => (await response.json()) as TBody;

  const createProfile = async (label: string) => {
    const id = randomUUID();
    userIds.push(id);
    await db.insert(schema.user).values({ id, name: label, email: email(label), emailVerified: true });
    await db
      .insert(schema.profile)
      .values({ id, fullname: label, username: `${label}-${suffix}`, email: email(label) });

    return id;
  };

  const createOrg = async (label: string) => {
    const id = randomUUID();
    orgIds.push(id);
    await db.insert(schema.organization).values({ id, name: label, siteName: `${label}-${suffix}` });
    const adminId = await createProfile(`${label}-admin`);
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: id, profileId: adminId, roleId: ROLE.ADMIN, verified: true, status: 'ACTIVE' });

    return { orgId: id, adminId };
  };

  const addHolders = async (organizationId: string, label: string, count: number) => {
    const rows = Array.from({ length: count }, (_, index) => ({
      organizationId,
      email: email(`${label}-holder-${index}`),
      roleId: ROLE.STUDENT,
      verified: false
    }));
    return db.insert(schema.organizationmember).values(rows).returning({ id: schema.organizationmember.id });
  };

  const actAs = (orgId: string, actorId: string) => {
    state.auth = { orgId, actorId, scopes: ['public_api:*'], type: 'api' };
  };

  const importRun = async (orgId: string, adminId: string, migration: ReturnType<typeof pkg>) => {
    actAs(orgId, adminId);
    const created = await json(await post('/migrations', { package: migration }));
    if (!created.data) throw new Error(`create failed: ${JSON.stringify(created)}`);
    const runId = created.data.migrationId as string;
    await runMigration({ organizationId: orgId, runId, loadPackage: async () => migration });

    return runId;
  };

  const runLatestLaunch = () => runMigrationLaunch(state.launches.at(-1)!);

  /** Drops a launch's finished course step and puts it back to RUNNING, as when its job died before saving the step. */
  const interruptLaunch = async (runId: string, launchId: string, sourceId: string) => {
    await db
      .delete(schema.jobStep)
      .where(
        and(
          eq(schema.jobStep.runId, runId),
          eq(schema.jobStep.stepKey, `launch:${launchId}:course:${sourceIdDigest(sourceId)}`)
        )
      );
    await db.update(schema.migrationRun).set({ launchStatus: 'RUNNING' }).where(eq(schema.migrationRun.id, runId));
  };

  const courseIdsOf = async (orgId: string, runId: string) => {
    const [run] = await db.select().from(schema.migrationRun).where(eq(schema.migrationRun.id, runId));
    const courses = (run!.report as { courses: { sourceId: string; courseId: string }[] }).courses;
    expect(run!.organizationId).toBe(orgId);

    return Object.fromEntries(courses.map((entry) => [entry.sourceId, entry.courseId]));
  };

  const membersByEmail = (orgId: string, addresses: string[]) =>
    db
      .select()
      .from(schema.organizationmember)
      .where(
        and(eq(schema.organizationmember.organizationId, orgId), inArray(schema.organizationmember.email, addresses))
      );

  const liveInvite = async (orgId: string, address: string) => {
    const [invite] = await db
      .select()
      .from(schema.organizationInvite)
      .where(
        and(
          eq(schema.organizationInvite.organizationId, orgId),
          eq(schema.organizationInvite.email, address),
          eq(schema.organizationInvite.isRevoked, false)
        )
      );
    return invite;
  };

  const grantsOf = async (profileId: string) =>
    (
      await db
        .select({ courseId: schema.courseEnrollmentGrant.courseId, source: schema.courseEnrollmentGrant.source })
        .from(schema.courseEnrollmentGrant)
        .where(eq(schema.courseEnrollmentGrant.profileId, profileId))
    )
      .map((grant) => [grant.courseId, grant.source])
      .sort();

  // Each captured learner_enrolled records whether its grant was already committed when the event ran.
  let committedAtCapture: boolean[] = [];

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    committedAtCapture = [];
    state.onEvents = async (events) => {
      for (const event of events) {
        const grants = await grantsOf(event.distinctId);
        committedAtCapture.push(grants.some(([courseId]) => courseId === event.properties.course_id));
      }
    };
  });

  afterAll(async () => {
    const groupIds = (
      await db.select({ id: schema.group.id }).from(schema.group).where(inArray(schema.group.organizationId, orgIds))
    ).map((row) => row.id);
    const courseIds = groupIds.length
      ? (
          await db.select({ id: schema.course.id }).from(schema.course).where(inArray(schema.course.groupId, groupIds))
        ).map((row) => row.id)
      : [];
    if (courseIds.length) {
      const lessonIds = (
        await db.select({ id: schema.lesson.id }).from(schema.lesson).where(inArray(schema.lesson.courseId, courseIds))
      ).map((row) => row.id);
      if (lessonIds.length) {
        await db.delete(schema.lessonRevision).where(inArray(schema.lessonRevision.lessonId, lessonIds));
        await db.delete(schema.blockPlacement).where(inArray(schema.blockPlacement.lessonId, lessonIds));
      }
      await db.delete(schema.courseEnrollmentGrant).where(inArray(schema.courseEnrollmentGrant.courseId, courseIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    const runIds = (
      await db
        .select({ id: schema.migrationRun.id })
        .from(schema.migrationRun)
        .where(inArray(schema.migrationRun.organizationId, orgIds))
    ).map((row) => row.id);
    if (runIds.length) await db.delete(schema.jobStep).where(inArray(schema.jobStep.runId, runIds));
    await db.delete(schema.block).where(inArray(schema.block.organizationId, orgIds));
    await db.delete(schema.organizationInvite).where(inArray(schema.organizationInvite.organizationId, orgIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('creates no member, invite or seat before launch, then publishes and enrolls with emails off and webhooks on', async () => {
    const { orgId, adminId } = await createOrg('default');
    const joinedId = await createProfile('joined');
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: joinedId, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    const seatsBefore = await countActiveStudents(orgId);

    const runId = await importRun(
      orgId,
      adminId,
      pkg(
        'moodle',
        ['c1', 'c2'],
        [
          ['u-joined', email('joined'), ['c1']],
          ['u1', email('new-1'), ['c1', 'c2']],
          ['u2', email('new-2'), ['c2']]
        ]
      )
    );
    const courseIds = await courseIdsOf(orgId, runId);

    expect(await membersByEmail(orgId, [email('new-1'), email('new-2')])).toEqual([]);
    expect(await liveInvite(orgId, email('new-1'))).toBeUndefined();
    expect(await countActiveStudents(orgId)).toBe(seatsBefore);
    const drafts = await db
      .select()
      .from(schema.course)
      .where(inArray(schema.course.id, Object.values(courseIds)));
    expect(drafts.every((row) => !row.isPublished)).toBe(true);

    const response = await post(`/migrations/${runId}/launch`, {});
    expect(response.status).toBe(202);
    expect((await json(response)).data.launchStatus).toBe('QUEUED');

    const launched = await runLatestLaunch();
    expect(launched?.launchStatus).toBe('SUCCEEDED');

    const published = await db
      .select()
      .from(schema.course)
      .where(inArray(schema.course.id, Object.values(courseIds)));
    expect(published.every((row) => row.isPublished)).toBe(true);

    const grants = await db
      .select()
      .from(schema.courseEnrollmentGrant)
      .where(eq(schema.courseEnrollmentGrant.profileId, joinedId));
    expect(grants.map((grant) => [grant.courseId, grant.source])).toEqual([[courseIds.c1, 'MIGRATION']]);

    const invite = await liveInvite(orgId, email('new-1'));
    expect(parseCourseIdsFromInviteMetadata(invite?.metadata).sort()).toEqual([courseIds.c1, courseIds.c2].sort());
    expect(parseMigrationCourseIdsFromInviteMetadata(invite?.metadata).sort()).toEqual(
      [courseIds.c1, courseIds.c2].sort()
    );
    expect(await countActiveStudents(orgId)).toBe(seatsBefore + 2);

    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.memberAdded).toHaveBeenCalledTimes(1);
    expect(mocks.orgMemberAdded).toHaveBeenCalledTimes(2);
    expect(mocks.publishWebhook).toHaveBeenCalledTimes(2);

    const enrolledEvents = mocks.events.mock.calls.flatMap(([events]) => events as Array<Record<string, any>>);
    expect(enrolledEvents).toEqual([
      expect.objectContaining({
        event: 'learner_enrolled',
        distinctId: joinedId,
        properties: expect.objectContaining({ course_id: courseIds.c1, source: 'migration', migration_run_id: runId })
      })
    ]);
    expect(committedAtCapture).toEqual([true]);

    const maps = await db
      .select()
      .from(schema.migrationSourceMap)
      .where(
        and(eq(schema.migrationSourceMap.organizationId, orgId), eq(schema.migrationSourceMap.sourceKind, 'student'))
      );
    expect(maps.map((row) => [row.sourceId, row.targetKind]).sort()).toEqual([
      ['u-joined', 'organizationmember'],
      ['u1', 'organizationmember'],
      ['u2', 'organizationmember']
    ]);

    const detail = await json(await app.request(`/public-api/v1/migrations/${runId}`));
    expect(detail.data.launch.failedStudents).toEqual([]);
    expect(detail.data.launch.courses).toHaveLength(2);
    expect(detail.data.report.launch).toBeUndefined();
  });

  it('sends emails and no webhooks when asked', async () => {
    const { orgId, adminId } = await createOrg('quiet');
    const runId = await importRun(orgId, adminId, pkg('canvas', ['c1'], [['u1', email('quiet-1'), ['c1']]]));

    expect((await post(`/migrations/${runId}/launch`, { sendEmail: true, sendWebhooks: false })).status).toBe(202);
    expect((await runLatestLaunch())?.launchStatus).toBe('SUCCEEDED');

    expect(mocks.email).toHaveBeenCalledWith('studentOrgInvite', expect.objectContaining({ to: email('quiet-1') }));
    expect(mocks.memberAdded).not.toHaveBeenCalled();
    expect(mocks.orgMemberAdded).not.toHaveBeenCalled();
    expect(mocks.courseEvent).not.toHaveBeenCalled();
    expect(mocks.publishWebhook).not.toHaveBeenCalled();
  });

  it('imports and launches a course whose source id is longer than a checkpoint key', async () => {
    const { orgId, adminId } = await createOrg('long-id');
    const longId = 'c'.repeat(200);
    const runId = await importRun(orgId, adminId, pkg('moodle', [longId], [['u1', email('long-1'), [longId]]]));
    expect((await courseIdsOf(orgId, runId))[longId]).toBeDefined();

    expect((await post(`/migrations/${runId}/launch`, {})).status).toBe(202);
    const launched = await runLatestLaunch();

    expect(launched?.launchStatus).toBe('SUCCEEDED');
    expect((launched?.report as { launch: any }).launch.courses[0]).toMatchObject({ published: true, invited: 1 });
  });

  it('enrolls without publishing when publish is false', async () => {
    const { orgId, adminId } = await createOrg('draft');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], [['u1', email('draft-1'), ['c1']]]));
    const courseIds = await courseIdsOf(orgId, runId);

    expect((await post(`/migrations/${runId}/launch`, { publish: false })).status).toBe(202);
    const launched = await runLatestLaunch();

    expect(launched?.launchStatus).toBe('SUCCEEDED');
    expect((launched?.report as { launch: any }).launch.courses[0]).toMatchObject({ published: false, invited: 1 });
    const [row] = await db.select().from(schema.course).where(eq(schema.course.id, courseIds.c1!));
    expect(row!.isPublished).toBe(false);
    expect(mocks.publishWebhook).not.toHaveBeenCalled();
  });

  it('refuses to publish a course with nothing in it, and a launch after adding content publishes it with a link', async () => {
    const { orgId, adminId } = await createOrg('empty');
    const migration = pkg('moodle', ['c1'], [['u1', email('empty-1'), ['c1']]]);
    const [emptyCourse] = migration.courses;
    emptyCourse!.lessons = [];
    const runId = await importRun(orgId, adminId, migration);
    const courseIds = await courseIdsOf(orgId, runId);

    await post(`/migrations/${runId}/launch`, {});
    const refused = (await runLatestLaunch())!;
    expect(refused.launchStatus).toBe('FAILED');
    expect((refused.report as { launch: any }).launch).toMatchObject({
      courses: [{ published: false, error: { code: 'COURSE_CONTENT_MISSING' } }],
      failedStudents: [{ email: email('empty-1'), reason: 'COURSE_NOT_PUBLISHED' }]
    });
    expect(await membersByEmail(orgId, [email('empty-1')])).toEqual([]);

    await db
      .insert(schema.lesson)
      .values({ title: 'Welcome', slug: `welcome-${suffix}`, courseId: courseIds.c1!, order: 1 });
    await post(`/migrations/${runId}/launch`, {});
    expect((await runLatestLaunch())?.launchStatus).toBe('SUCCEEDED');
    const [row] = await db.select().from(schema.course).where(eq(schema.course.id, courseIds.c1!));
    expect(row).toMatchObject({ isPublished: true, slug: expect.stringMatching(/^course-c1/) });
  });

  it('keeps the imported name on a new invite', async () => {
    const { orgId, adminId } = await createOrg('named');
    const migration = pkg('moodle', ['c1'], [['u1', email('named-1'), ['c1']]]);
    const students = migration.students.map((student) => ({ ...student, name: 'Ada Lovelace' }));
    const runId = await importRun(orgId, adminId, { ...migration, students });

    await post(`/migrations/${runId}/launch`, {});
    await runLatestLaunch();

    expect((await liveInvite(orgId, email('named-1')))?.metadata).toMatchObject({ fullname: 'Ada Lovelace' });
  });

  it('ends a launch whose job died without saving its result, so it can be launched again', async () => {
    const { orgId, adminId } = await createOrg('stranded');
    const strand = async (system: string) => {
      const runId = await importRun(orgId, adminId, pkg(system, ['c1'], []));
      await post(`/migrations/${runId}/launch`, {});
      const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
      await db
        .update(schema.migrationRun)
        .set({ launchStatus: 'RUNNING', updatedAt: hourAgo })
        .where(eq(schema.migrationRun.id, runId));

      return { runId, launchId: state.launches.at(-1)!.launchId };
    };
    const dead = await strand('moodle');
    const alive = await strand('canvas');
    state.launchJobStates = { [dead.launchId]: 'failed', [alive.launchId]: 'active' };

    const reaped = await reapStalledMigrationLaunches(new Date(Date.now() - 30 * 60_000).toISOString());

    const reapedIds = reaped.map((run) => run.id);
    expect(reapedIds).toContain(dead.runId);
    expect(reapedIds).not.toContain(alive.runId);
    expect((await post(`/migrations/${dead.runId}/launch`, {})).status).toBe(202);
    expect((await runLatestLaunch())?.launchStatus).toBe('SUCCEEDED');
  });

  it('turns students over the seat limit into failed rows, and a launch after adding seats enrolls only them', async () => {
    const { orgId, adminId } = await createOrg('seats');
    const holders = await addHolders(orgId, 'seats', 19);
    const runId = await importRun(
      orgId,
      adminId,
      pkg(
        'moodle',
        ['c1', 'c2'],
        [
          ['s1', email('seat-1'), ['c1']],
          ['s2', email('seat-2'), ['c2']],
          ['s3', email('seat-3'), ['c2']]
        ]
      )
    );

    await post(`/migrations/${runId}/launch`, {});
    const first = await runLatestLaunch();
    const firstLaunch = (first?.report as { launch: any }).launch;
    expect(first?.launchStatus).toBe('PARTIAL');
    expect(
      firstLaunch.failedStudents.map((row: { sourceId: string; reason: string }) => [row.sourceId, row.reason])
    ).toEqual([
      ['s2', 'QUOTA_EXCEEDED'],
      ['s3', 'QUOTA_EXCEEDED']
    ]);
    expect(await membersByEmail(orgId, [email('seat-2'), email('seat-3')])).toEqual([]);
    expect(await countActiveStudents(orgId)).toBe(20);

    await db.delete(schema.organizationmember).where(
      inArray(
        schema.organizationmember.id,
        holders.slice(0, 2).map((holder) => holder.id)
      )
    );

    expect((await post(`/migrations/${runId}/launch`, {})).status).toBe(202);
    const second = await runLatestLaunch();
    const secondLaunch = (second?.report as { launch: any }).launch;
    expect(second?.launchStatus).toBe('SUCCEEDED');
    expect(secondLaunch.courses.map((row: any) => [row.sourceId, row.invited, row.alreadyInvited, row.failed])).toEqual(
      [
        ['c1', 0, 1, 0],
        ['c2', 2, 0, 0]
      ]
    );
    expect(await countActiveStudents(orgId)).toBe(20);
  });

  it('takes no seat for a student who already learns in another academy of the account', async () => {
    const parent = await createOrg('pool-parent');
    const child = await createOrg('pool-child');
    await db
      .update(schema.organization)
      .set({ parentOrganizationId: parent.orgId })
      .where(eq(schema.organization.id, child.orgId));
    await addHolders(parent.orgId, 'pool', 20);
    const runId = await importRun(
      child.orgId,
      child.adminId,
      pkg(
        'moodle',
        ['c1'],
        [
          ['s1', email('pool-holder-0'), ['c1']],
          ['s2', email('pool-newcomer'), ['c1']]
        ]
      )
    );
    const [run] = await db.select().from(schema.migrationRun).where(eq(schema.migrationRun.id, runId));
    expect(run!.plan).toMatchObject({ students: { newSeats: 1, seatsAvailable: 0 } });

    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.email, email('pool-holder-1')));
    await post(`/migrations/${runId}/launch`, {});
    const launched = await runLatestLaunch();

    expect(launched?.launchStatus).toBe('SUCCEEDED');
    expect(await membersByEmail(child.orgId, [email('pool-holder-0'), email('pool-newcomer')])).toHaveLength(2);
  });

  it('renews a lapsed invite only into a free seat, never past the limit, and reuses a live one without a seat', async () => {
    const { orgId, adminId } = await createOrg('renew');
    const holders = await addHolders(orgId, 'renew', 19);
    for (const [label, expiresAt] of [
      ['lapsed', new Date(Date.now() - 60_000)],
      ['live', new Date(Date.now() + 86_400_000)]
    ] as const) {
      await db
        .insert(schema.organizationmember)
        .values({ organizationId: orgId, email: email(label), roleId: ROLE.STUDENT, verified: false });
      await db.insert(schema.organizationInvite).values({
        organizationId: orgId,
        roleId: ROLE.STUDENT,
        email: email(label),
        tokenHash: randomUUID(),
        createdByProfileId: adminId,
        expiresAt: expiresAt.toISOString(),
        isRevoked: false,
        metadata: { source: 'AUDIENCE_IMPORT' }
      });
    }
    expect(await countActiveStudents(orgId)).toBe(20);

    const runId = await importRun(
      orgId,
      adminId,
      pkg(
        'moodle',
        ['c1', 'c2'],
        [
          ['lapsed', email('lapsed'), ['c1']],
          ['live', email('live'), ['c2']]
        ]
      )
    );
    await post(`/migrations/${runId}/launch`, {});
    const launched = await runLatestLaunch();
    const report = (launched?.report as { launch: any }).launch;

    expect(launched?.launchStatus).toBe('PARTIAL');
    expect(report.failedStudents.map((row: any) => [row.sourceId, row.reason])).toEqual([['lapsed', 'QUOTA_EXCEEDED']]);
    expect(report.courses.find((row: any) => row.sourceId === 'c2')).toMatchObject({ invited: 1, failed: 0 });
    expect(await countActiveStudents(orgId)).toBe(20);

    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.id, holders[0]!.id));
    expect(await countActiveStudents(orgId)).toBe(19);

    await post(`/migrations/${runId}/launch`, {});
    const renewed = await runLatestLaunch();
    expect(renewed?.launchStatus).toBe('SUCCEEDED');
    expect((renewed?.report as { launch: any }).launch.courses.find((row: any) => row.sourceId === 'c1')).toMatchObject(
      {
        invited: 1,
        failed: 0
      }
    );
    expect(await countActiveStudents(orgId)).toBe(20);
  });

  it('sends no learner_enrolled and grants nothing for a chunk that rolls back', async () => {
    const { orgId, adminId } = await createOrg('rollback');
    const joinedId = await createProfile('rollback-joined');
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: joinedId, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    await addHolders(orgId, 'rollback', 19);
    expect(await countActiveStudents(orgId)).toBe(20);

    const runId = await importRun(
      orgId,
      adminId,
      pkg(
        'moodle',
        ['c1'],
        [
          ['joined', email('rollback-joined'), ['c1']],
          ['new', email('rollback-new'), ['c1']]
        ]
      )
    );
    await post(`/migrations/${runId}/launch`, {});
    const launched = await runLatestLaunch();
    const report = (launched?.report as { launch: any }).launch;

    expect(launched?.launchStatus).toBe('PARTIAL');
    expect(report.failedStudents.map((row: any) => [row.sourceId, row.reason]).sort()).toEqual([
      ['joined', 'QUOTA_EXCEEDED'],
      ['new', 'QUOTA_EXCEEDED']
    ]);
    expect(await grantsOf(joinedId)).toEqual([]);
    expect(mocks.events).not.toHaveBeenCalled();
  });

  it('keeps a live invite that already covers the course: same token, its own source, one grant (first source wins)', async () => {
    const { orgId, adminId } = await createOrg('first');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], [['kept', email('first-kept'), ['c1']]]));
    const courseIds = await courseIdsOf(orgId, runId);

    const token = randomUUID();
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, email: email('first-kept'), roleId: ROLE.STUDENT, verified: false });
    const [before] = await db
      .insert(schema.organizationInvite)
      .values({
        organizationId: orgId,
        roleId: ROLE.STUDENT,
        email: email('first-kept'),
        tokenHash,
        createdByProfileId: adminId,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        isRevoked: false,
        metadata: { source: 'AUDIENCE_IMPORT', courseIds: [courseIds.c1] }
      })
      .returning();

    await post(`/migrations/${runId}/launch`, {});
    const launched = await runLatestLaunch();
    expect(launched?.launchStatus).toBe('SUCCEEDED');
    expect((launched?.report as { launch: any }).launch.courses[0]).toMatchObject({ alreadyInvited: 1, invited: 0 });

    const after = await liveInvite(orgId, email('first-kept'));
    expect(after).toMatchObject({ id: before!.id, tokenHash, isRevoked: false });
    expect(parseMigrationCourseIdsFromInviteMetadata(after?.metadata)).toEqual([]);

    const profileId = await createProfile('first-kept');
    await acceptOrganizationInvite(token, { id: profileId, email: email('first-kept'), emailVerified: true } as never);
    expect(await grantsOf(profileId)).toEqual([[courseIds.c1, 'ORG_AUDIENCE']]);
  });

  it('ends a launch that ran out of retries FAILED when nothing landed and PARTIAL once a course was published', async () => {
    const { orgId, adminId } = await createOrg('exhausted');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], []));
    const courseIds = await courseIdsOf(orgId, runId);
    const step = (launchId: string, part: string, result: Record<string, unknown>) =>
      upsertJobStep({
        domain: MIGRATION_JOB_DOMAIN,
        runId,
        stepKey: `launch:${launchId}:${part}`,
        status: 'completed',
        result
      });
    const empty = {
      sourceId: 'c1',
      courseId: courseIds.c1,
      published: false,
      enrolled: 0,
      invited: 0,
      alreadyEnrolled: 0,
      alreadyInvited: 0,
      failed: 0
    };

    await post(`/migrations/${runId}/launch`, { publish: false });
    const first = state.launches.at(-1)!;
    await step(first.launchId, `course:${sourceIdDigest('c1')}`, { course: empty, failures: [] });
    expect((await finishExhaustedMigrationLaunch(orgId, runId, first.launchId))?.launchStatus).toBe('FAILED');

    expect((await post(`/migrations/${runId}/launch`, {})).status).toBe(202);
    const second = state.launches.at(-1)!;
    await step(second.launchId, `publish:${sourceIdDigest('c1')}`, { published: true });
    expect((await finishExhaustedMigrationLaunch(orgId, runId, second.launchId))?.launchStatus).toBe('PARTIAL');
    expect((await finishExhaustedMigrationLaunch(orgId, runId, first.launchId))?.launchStatus).toBe('PARTIAL');
  });

  it('reports what its committed chunks did when a launch is retried or runs out of retries', async () => {
    const { orgId, adminId } = await createOrg('chunks');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], [['u1', email('chunks-1'), ['c1']]]));
    await post(`/migrations/${runId}/launch`, {});
    const launch = state.launches.at(-1)!;
    expect((await runLatestLaunch())?.launchStatus).toBe('SUCCEEDED');

    await interruptLaunch(runId, launch.launchId, 'c1');
    const retried = await runMigrationLaunch(launch);
    expect(retried?.launchStatus).toBe('SUCCEEDED');
    expect((retried?.report as { launch: any }).launch.courses[0]).toMatchObject({ invited: 1, alreadyInvited: 0 });

    await interruptLaunch(runId, launch.launchId, 'c1');
    const exhausted = await finishExhaustedMigrationLaunch(orgId, runId, launch.launchId);
    expect(exhausted?.launchStatus).toBe('PARTIAL');
    expect((exhausted?.report as { launch: any }).launch.courses[0]).toMatchObject({
      sourceId: 'c1',
      published: true,
      invited: 1
    });

    await db.update(schema.migrationRun).set({ launchStatus: 'RUNNING' }).where(eq(schema.migrationRun.id, runId));
    await db
      .delete(schema.jobStep)
      .where(
        and(
          eq(schema.jobStep.runId, runId),
          eq(schema.jobStep.stepKey, `launch:${launch.launchId}:chunk:${sourceIdDigest('c1')}:0`)
        )
      );
    const unrecorded = await finishExhaustedMigrationLaunch(orgId, runId, launch.launchId);
    expect((unrecorded?.report as { launch: any }).launch).toMatchObject({
      courses: [{ published: true, invited: 0, failed: 1 }],
      failedStudents: [{ sourceId: 'u1', reason: 'RETRIES_EXHAUSTED' }]
    });
  });

  it('refuses, and never publishes again, a course unpublished after its launch published it', async () => {
    const { orgId, adminId } = await createOrg('unpublished');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], [['u1', email('unpublished-1'), ['c1']]]));
    const courseIds = await courseIdsOf(orgId, runId);
    await post(`/migrations/${runId}/launch`, {});
    const launch = state.launches.at(-1)!;
    await runLatestLaunch();

    await interruptLaunch(runId, launch.launchId, 'c1');
    await db.update(schema.course).set({ isPublished: false }).where(eq(schema.course.id, courseIds.c1!));
    const retried = await runMigrationLaunch(launch);

    expect((retried?.report as { launch: any }).launch).toMatchObject({
      courses: [{ published: false, error: { code: 'COURSE_UNPUBLISHED' }, invited: 1, failed: 0 }],
      failedStudents: []
    });
    const [row] = await db.select().from(schema.course).where(eq(schema.course.id, courseIds.c1!));
    expect(row!.isPublished).toBe(false);
  });

  it('allows one launch at a time and refuses runs and courses it cannot launch', async () => {
    const { orgId, adminId } = await createOrg('guard');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], [['u1', email('guard-1'), ['c1']]]));

    const responses = await Promise.all([
      post(`/migrations/${runId}/launch`, {}),
      post(`/migrations/${runId}/launch`, {})
    ]);
    const bodies = await Promise.all(responses.map(json));
    expect(responses.map((response) => response.status).sort()).toEqual([202, 409]);
    expect(bodies.find((body) => !body.success)?.code).toBe('MIGRATION_LAUNCH_ACTIVE');
    expect(state.launches.filter((job) => job.runId === runId)).toHaveLength(1);

    expect((await post(`/migrations/${runId}/launch`, {})).status).toBe(409);
    await runLatestLaunch();

    const unknown = await post(`/migrations/${runId}/launch`, { courseSourceIds: ['nope'] });
    expect(unknown.status).toBe(400);

    const [running] = await db
      .insert(schema.migrationRun)
      .values({
        organizationId: orgId,
        createdByProfileId: adminId,
        channel: 'public_api',
        sourceSystem: 'canvas',
        inputKind: 'package_json',
        status: 'RUNNING'
      })
      .returning();
    const unfinished = await post(`/migrations/${running!.id}/launch`, {});
    expect(unfinished.status).toBe(409);
    expect((await json(unfinished)).code).toBe('MIGRATION_NOT_LAUNCHABLE');
  });

  it('merges a new course into a live invite: the old link still works and the covered course keeps its source', async () => {
    const { orgId, adminId } = await createOrg('merge');
    const runId = await importRun(
      orgId,
      adminId,
      pkg('moodle', ['c1', 'c2'], [['both', email('merge-both'), ['c1', 'c2']]])
    );
    const courseIds = await courseIdsOf(orgId, runId);

    const token = randomUUID();
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, email: email('merge-both'), roleId: ROLE.STUDENT, verified: false });
    await db.insert(schema.organizationInvite).values({
      organizationId: orgId,
      roleId: ROLE.STUDENT,
      email: email('merge-both'),
      tokenHash: createHash('sha256').update(token).digest('hex'),
      createdByProfileId: adminId,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      isRevoked: false,
      metadata: { source: 'AUDIENCE_IMPORT', courseIds: [courseIds.c1] }
    });

    await post(`/migrations/${runId}/launch`, {});
    expect((await runLatestLaunch())?.launchStatus).toBe('SUCCEEDED');

    const merged = await liveInvite(orgId, email('merge-both'));
    expect(parseCourseIdsFromInviteMetadata(merged?.metadata).sort()).toEqual([courseIds.c1, courseIds.c2].sort());
    expect(parseMigrationCourseIdsFromInviteMetadata(merged?.metadata)).toEqual([courseIds.c2]);

    const profileId = await createProfile('merge-both');
    await acceptOrganizationInvite(token, { id: profileId, email: email('merge-both'), emailVerified: true } as never);
    expect(await grantsOf(profileId)).toEqual(
      [
        [courseIds.c1, 'ORG_AUDIENCE'],
        [courseIds.c2, 'MIGRATION']
      ].sort()
    );
  });

  it('refuses a key from another organization with 404 and leaves the run untouched', async () => {
    const { orgId, adminId } = await createOrg('foreign');
    const other = await createOrg('foreign-other');
    const runId = await importRun(orgId, adminId, pkg('moodle', ['c1'], [['u1', email('foreign-1'), ['c1']]]));

    actAs(other.orgId, other.adminId);
    const response = await post(`/migrations/${runId}/launch`, {});
    expect(response.status).toBe(404);

    const [run] = await db.select().from(schema.migrationRun).where(eq(schema.migrationRun.id, runId));
    expect(run).toMatchObject({ launchStatus: 'NOT_LAUNCHED', launchOptions: null });
    expect(state.launches.some((job) => job.runId === runId)).toBe(false);
  });
});
