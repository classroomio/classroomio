import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';
import {
  ZPublicApiExerciseOriginalityResponse,
  ZPublicApiExerciseOriginalitySettingsResponse,
  ZPublicApiOriginalitySettingsResponse,
  ZPublicApiSubmissionOriginalityResponse,
  ZPublicApiSubmissionOriginalitySourceResponse
} from '@cio/utils/validation/public-api';

const jobs = vi.hoisted(() => ({
  enqueueIntegrityCheck: vi.fn(async () => undefined),
  enqueueIntegrityExerciseRecheck: vi.fn(async () => undefined),
  enqueueIntegrityEngineDocumentDelete: vi.fn(async () => undefined),
  enqueueIntegrityEngineTenantPurge: vi.fn(async () => undefined)
}));

vi.mock('@cio/jobs', async (importOriginal) => {
  const originalModule = await importOriginal<object>();

  return { ...originalModule, ...jobs };
});
vi.mock('@cio/core/services/webhook/emit', () => ({ emitCourseWebhookEvent: vi.fn(async () => undefined) }));

process.env.INTEGRITY_ENGINE_URL = 'http://engine.test';
process.env.INTEGRITY_ENGINE_KEY = 'engine-key';
process.env.INTEGRITY_CALLBACK_SECRET = 'callback-secret';
process.env.INTEGRITY_CALLBACK_API_URL = 'http://api.test';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const ALL_ORIGINALITY_SCOPES = [
  'organization:read',
  'organization:write',
  'course:exercise:read',
  'course:exercise:write',
  'course:submission:read',
  'course:submission:write'
];

type TWorld = {
  orgId: string;
  courseId: string;
  otherCourseId: string;
  exerciseId: string;
  submissionId: string;
  checkId: string;
  matchId: string;
  adminId: string;
  tutorId: string;
  otherTutorId: string;
  studentId: string;
};

describe.skipIf(!shouldRun)('Originality public API boundaries (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const groupIds: string[] = [];
  const userIds: string[] = [];
  let enterprise: TWorld;
  let otherEnterprise: TWorld;
  let basic: TWorld;
  let downgraded: TWorld;
  let app: Hono;

  async function modules() {
    const { db } = await import('@cio/db/drizzle');
    const schema = await import('@cio/db/schema');

    return { db, schema };
  }

  async function createProfile(label: string) {
    const { db, schema } = await modules();
    const email = `${label}-${suffix}@originality-api.test`;
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: label, username: `${label}-${suffix}`, email });
    userIds.push(user.id);

    return user.id;
  }

  async function createCourse(orgId: string, label: string) {
    const { db, schema } = await modules();
    const [group] = await db.insert(schema.group).values({ name: label, organizationId: orgId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: label, groupId: group.id, slug: `${label}-${suffix}` })
      .returning();
    groupIds.push(group.id);

    return { groupId: group.id, courseId: course.id };
  }

  async function createEssaySubmission(orgId: string, courseId: string, memberId: string, label: string, text: string) {
    const { db, schema } = await modules();
    const [exercise] = await db
      .insert(schema.exercise)
      .values({ title: `Essay ${label}`, order: 0, slug: `essay-${label}-${suffix}`, courseId })
      .returning();
    const [question] = await db
      .insert(schema.question)
      .values({ exerciseId: exercise.id, questionTypeId: 3, title: 'Write an essay', order: 0 })
      .returning();
    const [submission] = await db
      .insert(schema.submission)
      .values({ exerciseId: exercise.id, courseId, submittedBy: memberId })
      .returning();
    const [document] = await db
      .insert(schema.integrityDocument)
      .values({
        orgId,
        submissionId: submission.id,
        questionId: question.id,
        sourceKind: 'answer',
        text,
        wordCount: text.split(' ').length,
        contentHash: `hash-${label}`
      })
      .returning();

    return { exerciseId: exercise.id, submissionId: submission.id, documentId: document.id };
  }

  async function createWorld(label: string, plans: Array<{ planName: 'BASIC' | 'ENTERPRISE'; isActive: boolean }>) {
    const { db, schema } = await modules();
    const [org] = await db
      .insert(schema.organization)
      .values({ name: `${label}-${suffix}`, siteName: `${label}-${suffix}` })
      .returning();
    orgIds.push(org.id);
    for (const plan of plans) {
      await db.insert(schema.organizationPlan).values({ orgId: org.id, ...plan });
    }

    const adminId = await createProfile(`${label}-admin`);
    const tutorId = await createProfile(`${label}-tutor`);
    const otherTutorId = await createProfile(`${label}-other-tutor`);
    const studentId = await createProfile(`${label}-student`);
    await db.insert(schema.organizationmember).values([
      { organizationId: org.id, profileId: adminId, roleId: ROLE.ADMIN, verified: true },
      { organizationId: org.id, profileId: tutorId, roleId: ROLE.TUTOR, verified: true },
      { organizationId: org.id, profileId: otherTutorId, roleId: ROLE.TUTOR, verified: true },
      { organizationId: org.id, profileId: studentId, roleId: ROLE.STUDENT, verified: true }
    ]);

    const course = await createCourse(org.id, `${label}-course`);
    const otherCourse = await createCourse(org.id, `${label}-other-course`);
    const [, , studentMember, otherStudentMember] = await db
      .insert(schema.groupmember)
      .values([
        { groupId: course.groupId, profileId: tutorId, roleId: ROLE.TUTOR },
        { groupId: otherCourse.groupId, profileId: otherTutorId, roleId: ROLE.TUTOR },
        { groupId: course.groupId, profileId: studentId, roleId: ROLE.STUDENT },
        { groupId: otherCourse.groupId, profileId: studentId, roleId: ROLE.STUDENT }
      ])
      .returning();

    const essay = 'The same essay text appears in both courses for this public API test.';
    const checked = await createEssaySubmission(org.id, course.courseId, studentMember.id, `${label}-a`, essay);
    const source = await createEssaySubmission(
      org.id,
      otherCourse.courseId,
      otherStudentMember.id,
      `${label}-b`,
      essay
    );
    const flags = {
      hiddenCharacters: { count: 1, positions: [{ start: 3, end: 4 }] },
      homoglyphs: { count: 0, positions: [] },
      spacing: { count: 0, positions: [] }
    };
    const [check] = await db
      .insert(schema.integrityCheck)
      .values({
        orgId: org.id,
        courseId: course.courseId,
        exerciseId: checked.exerciseId,
        submissionId: checked.submissionId,
        status: 'completed',
        similarityPercent: 100,
        flags,
        documentResults: [
          {
            documentId: checked.documentId,
            wordCount: 12,
            matchedWords: 12,
            similarityPercent: 100,
            excludedSpans: [],
            flags
          }
        ],
        engineVersion: 'test-engine',
        completedAt: new Date().toISOString()
      })
      .returning();
    const [match] = await db
      .insert(schema.integrityMatch)
      .values({
        checkId: check.id,
        orgId: org.id,
        documentId: checked.documentId,
        sourceKind: 'submission',
        sourceDocumentId: source.documentId,
        matchType: 'identical',
        matchedWords: 12,
        spans: [
          {
            start: 0,
            end: essay.length,
            sourceStart: 0,
            sourceEnd: essay.length,
            words: 12,
            type: 'identical',
            quoted: false,
            cited: false,
            inBibliography: false
          }
        ]
      })
      .returning();

    return {
      orgId: org.id,
      courseId: course.courseId,
      otherCourseId: otherCourse.courseId,
      exerciseId: checked.exerciseId,
      submissionId: checked.submissionId,
      checkId: check.id,
      matchId: match.id,
      adminId,
      tutorId,
      otherTutorId,
      studentId
    };
  }

  function keyFor(world: TWorld, profileId: string, scopes: string[] = ALL_ORIGINALITY_SCOPES) {
    return { 'x-test-org': world.orgId, 'x-test-actor': profileId, 'x-test-scopes': scopes.join(',') };
  }

  async function call(
    method: string,
    path: string,
    headers: Record<string, string>,
    body?: unknown
  ): Promise<{ status: number; json: { code?: string; data?: any } | null }> {
    const response = await app.request(`/public-api/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = (await response.json().catch(() => null)) as { code?: string; data?: unknown } | null;

    return { status: response.status, json };
  }

  const reportPath = (world: TWorld) => `/courses/${world.courseId}/submissions/${world.submissionId}/originality`;
  const exercisePath = (world: TWorld) => `/courses/${world.courseId}/exercises/${world.exerciseId}`;

  beforeAll(async () => {
    const { db, schema } = await modules();
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.submissionstatus).values({ id: 1, label: 'Submitted' }).onConflictDoNothing();
    await db
      .insert(schema.questionType)
      .values({ id: 3, label: 'Paragraph', typename: 'TEXTAREA' })
      .onConflictDoNothing();

    enterprise = await createWorld('ent', [{ planName: 'ENTERPRISE', isActive: true }]);
    otherEnterprise = await createWorld('ent2', [{ planName: 'ENTERPRISE', isActive: true }]);
    basic = await createWorld('basic', []);
    downgraded = await createWorld('down', [
      { planName: 'ENTERPRISE', isActive: false },
      { planName: 'BASIC', isActive: true }
    ]);

    await db.insert(schema.integrityOrgSettings).values([
      { orgId: enterprise.orgId, enabled: true },
      { orgId: downgraded.orgId, enabled: true }
    ]);

    const { publicApiScopesMiddleware } = await import('@api/middlewares/public-api-scopes');
    const { v1CoursesRouter } = await import('@api/routes/v1/courses');
    const { v1OrganizationRouter } = await import('@api/routes/v1/organization');

    app = new Hono()
      .use('*', async (c, next) => {
        const orgId = c.req.header('x-test-org');
        const actorId = c.req.header('x-test-actor');
        const scopes = (c.req.header('x-test-scopes') ?? '').split(',').filter(Boolean);
        if (orgId) {
          c.set(
            'automationKey' as never,
            {
              id: randomUUID(),
              type: 'api',
              organizationId: orgId,
              createdByProfileId: actorId,
              scopes
            } as never
          );
          c.set('orgId' as never, orgId as never);
          c.set('actorId' as never, (actorId || null) as never);
        }
        await next();
      })
      .use('*', publicApiScopesMiddleware)
      .route('/public-api/v1/courses', v1CoursesRouter)
      .route('/public-api/v1/organization', v1OrganizationRouter);
  });

  afterAll(async () => {
    const { db, schema } = await modules();
    if (orgIds.length > 0) {
      await db.delete(schema.integrityMatch).where(inArray(schema.integrityMatch.orgId, orgIds));
      await db.delete(schema.integrityCheck).where(inArray(schema.integrityCheck.orgId, orgIds));
      await db.delete(schema.integrityDocument).where(inArray(schema.integrityDocument.orgId, orgIds));
      await db.delete(schema.integrityOrgSettings).where(inArray(schema.integrityOrgSettings.orgId, orgIds));
    }
    if (groupIds.length > 0) {
      const courses = await db
        .select({ id: schema.course.id })
        .from(schema.course)
        .where(inArray(schema.course.groupId, groupIds));
      const courseIds = courses.map((course) => course.id);
      if (courseIds.length > 0) {
        await db.delete(schema.submission).where(inArray(schema.submission.courseId, courseIds));
        await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
      }
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.course).where(inArray(schema.course.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (orgIds.length > 0) {
      await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
      await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, orgIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    }
    if (userIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
      await db.delete(schema.user).where(inArray(schema.user.id, userIds));
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('reads', () => {
    it('serves the report to the course tutor and the org admin, matching the documented shape', async () => {
      const asTutor = await call('GET', reportPath(enterprise), keyFor(enterprise, enterprise.tutorId));
      const asAdmin = await call('GET', reportPath(enterprise), keyFor(enterprise, enterprise.adminId));

      expect(asTutor.status).toBe(200);
      expect(asAdmin.status).toBe(200);
      expect(ZPublicApiSubmissionOriginalityResponse.parse(asTutor.json?.data).check?.similarityPercent).toBe(100);
      expect(asTutor.json?.data.check).not.toHaveProperty('engineVersion');
    });

    it('hides the source student from a grader who cannot grade the source course', async () => {
      const asTutor = await call('GET', reportPath(enterprise), keyFor(enterprise, enterprise.tutorId));
      const asAdmin = await call('GET', reportPath(enterprise), keyFor(enterprise, enterprise.adminId));

      expect(asTutor.json?.data.matches[0].source).toMatchObject({ canView: false, studentName: null });
      expect(asAdmin.json?.data.matches[0].source).toMatchObject({ canView: true });
    });

    it('opens a matched source only for a grader of both courses', async () => {
      const path = `${reportPath(enterprise)}/sources/${enterprise.matchId}`;
      const asTutor = await call('GET', path, keyFor(enterprise, enterprise.tutorId));
      const asAdmin = await call('GET', path, keyFor(enterprise, enterprise.adminId));

      expect(asTutor.status).toBe(403);
      expect(asTutor.json?.code).toBe('INTEGRITY_SOURCE_FORBIDDEN');
      expect(asAdmin.status).toBe(200);
      expect(ZPublicApiSubmissionOriginalitySourceResponse.parse(asAdmin.json?.data).spans).toHaveLength(1);
    });

    it('serves the exercise overview, exercise settings and org settings in their documented shapes', async () => {
      const overview = await call(
        'GET',
        `${exercisePath(enterprise)}/originality`,
        keyFor(enterprise, enterprise.tutorId)
      );
      const settings = await call(
        'GET',
        `${exercisePath(enterprise)}/originality-settings`,
        keyFor(enterprise, enterprise.tutorId)
      );
      const orgSettings = await call(
        'GET',
        '/organization/originality-settings',
        keyFor(enterprise, enterprise.adminId)
      );

      expect(overview.status).toBe(200);
      expect(ZPublicApiExerciseOriginalityResponse.parse(overview.json?.data).summary.flagged).toBe(1);
      expect(settings.status).toBe(200);
      expect(ZPublicApiExerciseOriginalitySettingsResponse.parse(settings.json?.data).effective.enabled).toBe(true);
      expect(orgSettings.status).toBe(200);
      expect(ZPublicApiOriginalitySettingsResponse.parse(orgSettings.json?.data).entitlement.entitled).toBe(true);
    });

    it('adds the originality summary to the submission list and detail', async () => {
      const list = await call(
        'GET',
        `/courses/${enterprise.courseId}/submissions`,
        keyFor(enterprise, enterprise.adminId)
      );
      const detail = await call(
        'GET',
        `/courses/${enterprise.courseId}/submissions/${enterprise.submissionId}`,
        keyFor(enterprise, enterprise.adminId)
      );
      const expected = {
        status: 'completed',
        similarityPercent: 100,
        flagCount: 1,
        reviewStatus: 'unreviewed'
      };

      expect(list.status).toBe(200);
      expect(list.json?.data[0].originality).toEqual(expected);
      expect(detail.status).toBe(200);
      expect(detail.json?.data.originality).toEqual(expected);
    });
  });

  describe('callers', () => {
    it.each([
      ['GET', (world: TWorld) => reportPath(world)],
      ['GET', (world: TWorld) => `${reportPath(world)}/sources/${world.matchId}`],
      ['GET', (world: TWorld) => `${exercisePath(world)}/originality`],
      ['GET', (world: TWorld) => `${exercisePath(world)}/originality-settings`]
    ])('rejects a student and a tutor of another course on %s %#', async (method, path) => {
      const asStudent = await call(method, path(enterprise), keyFor(enterprise, enterprise.studentId));
      const asOtherTutor = await call(method, path(enterprise), keyFor(enterprise, enterprise.otherTutorId));

      expect(asStudent.status).toBe(403);
      expect(asOtherTutor.status).toBe(403);
    });

    it('answers 404 to an admin of another organization for every course route', async () => {
      const otherAdmin = keyFor(otherEnterprise, otherEnterprise.adminId);
      const responses = await Promise.all([
        call('GET', reportPath(enterprise), otherAdmin),
        call('PATCH', reportPath(enterprise), otherAdmin, { reviewStatus: 'no_concern' }),
        call('POST', `${reportPath(enterprise)}/checks`, otherAdmin),
        call('GET', `${reportPath(enterprise)}/sources/${enterprise.matchId}`, otherAdmin),
        call('GET', `${exercisePath(enterprise)}/originality`, otherAdmin),
        call('POST', `${exercisePath(enterprise)}/originality/checks`, otherAdmin),
        call('GET', `${exercisePath(enterprise)}/originality-settings`, otherAdmin),
        call('PATCH', `${exercisePath(enterprise)}/originality-settings`, otherAdmin, { enabled: false })
      ]);

      for (const response of responses) {
        expect(response.status).toBe(404);
      }
      expect(jobs.enqueueIntegrityCheck).not.toHaveBeenCalled();
      expect(jobs.enqueueIntegrityExerciseRecheck).not.toHaveBeenCalled();
    });

    it("does not serve another organization's submission or exercise through a course the caller grades", async () => {
      const ownTutor = keyFor(enterprise, enterprise.tutorId);
      const crossSubmission = await call(
        'GET',
        `/courses/${enterprise.courseId}/submissions/${otherEnterprise.submissionId}/originality`,
        ownTutor
      );
      const crossExercise = await call(
        'GET',
        `/courses/${enterprise.courseId}/exercises/${otherEnterprise.exerciseId}/originality`,
        ownTutor
      );
      const crossMatch = await call(
        'GET',
        `${reportPath(enterprise)}/sources/${otherEnterprise.matchId}`,
        keyFor(enterprise, enterprise.adminId)
      );

      expect(crossSubmission.status).toBe(404);
      expect(crossExercise.status).toBe(404);
      expect(crossMatch.status).toBe(404);
    });

    it('limits the organization settings to org admins', async () => {
      const asTutor = await call('GET', '/organization/originality-settings', keyFor(enterprise, enterprise.tutorId));
      const write = await call('PATCH', '/organization/originality-settings', keyFor(enterprise, enterprise.tutorId), {
        enabled: false
      });

      expect(asTutor.status).toBe(403);
      expect(write.status).toBe(403);
    });

    it('limits exercise settings changes to the course team', async () => {
      const asTutor = await call(
        'PATCH',
        `${exercisePath(enterprise)}/originality-settings`,
        keyFor(enterprise, enterprise.tutorId),
        { studentVisibility: 'score_only' }
      );
      const asOtherTutor = await call(
        'PATCH',
        `${exercisePath(enterprise)}/originality-settings`,
        keyFor(enterprise, enterprise.otherTutorId),
        { studentVisibility: 'full_report' }
      );

      expect(asTutor.status).toBe(200);
      expect(asTutor.json?.data.overrides.studentVisibility).toBe('score_only');
      expect(asOtherTutor.status).toBe(403);
    });
  });

  describe('key scopes', () => {
    it.each([
      ['GET', (world: TWorld) => reportPath(world), 'course:submission:read'],
      ['PATCH', (world: TWorld) => reportPath(world), 'course:submission:write'],
      ['POST', (world: TWorld) => `${reportPath(world)}/checks`, 'course:submission:write'],
      ['GET', (world: TWorld) => `${reportPath(world)}/sources/${world.matchId}`, 'course:submission:read'],
      ['GET', (world: TWorld) => `${exercisePath(world)}/originality`, 'course:submission:read'],
      ['POST', (world: TWorld) => `${exercisePath(world)}/originality/checks`, 'course:submission:write'],
      ['GET', (world: TWorld) => `${exercisePath(world)}/originality-settings`, 'course:exercise:read'],
      ['PATCH', (world: TWorld) => `${exercisePath(world)}/originality-settings`, 'course:exercise:write'],
      ['GET', () => '/organization/originality-settings', 'organization:read'],
      ['PATCH', () => '/organization/originality-settings', 'organization:write']
    ])('%s %# refuses a key without %s', async (method, path, scope) => {
      const scopes = ALL_ORIGINALITY_SCOPES.filter((candidate) => candidate !== scope);
      const body = method === 'GET' ? undefined : { enabled: false };
      const response = await call(method, path(enterprise), keyFor(enterprise, enterprise.adminId, scopes), body);

      expect(response.status).toBe(403);
      expect(response.json?.code).toBe('FORBIDDEN');
    });

    it('does not let an exercise-scoped key read submission reports through the exercise path', async () => {
      const response = await call(
        'GET',
        `${exercisePath(enterprise)}/originality`,
        keyFor(enterprise, enterprise.adminId, ['course:exercise:read'])
      );

      expect(response.status).toBe(403);
    });
  });

  describe('plan gating', () => {
    it('answers UPGRADE_REQUIRED on every write path for an organization without Enterprise', async () => {
      const admin = keyFor(basic, basic.adminId);
      const writes = await Promise.all([
        call('PATCH', '/organization/originality-settings', admin, { enabled: true }),
        call('PATCH', `${exercisePath(basic)}/originality-settings`, admin, { enabled: true }),
        call('POST', `${reportPath(basic)}/checks`, admin),
        call('POST', `${exercisePath(basic)}/originality/checks`, admin),
        call('PATCH', reportPath(basic), admin, { reviewStatus: 'no_concern' })
      ]);

      for (const write of writes) {
        expect(write.status).toBe(403);
        expect(write.json?.code).toBe('UPGRADE_REQUIRED');
      }
      expect(jobs.enqueueIntegrityCheck).not.toHaveBeenCalled();
      expect(jobs.enqueueIntegrityExerciseRecheck).not.toHaveBeenCalled();
    });

    it('keeps reports readable with the same key after a downgrade while blocking writes', async () => {
      const tutor = keyFor(downgraded, downgraded.tutorId);
      const report = await call('GET', reportPath(downgraded), tutor);
      const overview = await call('GET', `${exercisePath(downgraded)}/originality`, tutor);
      const review = await call('PATCH', reportPath(downgraded), tutor, { reviewStatus: 'no_concern' });
      const recheck = await call('POST', `${reportPath(downgraded)}/checks`, tutor);

      expect(report.status).toBe(200);
      expect(report.json?.data.entitlement.entitled).toBe(false);
      expect(overview.status).toBe(200);
      expect(review.json?.code).toBe('UPGRADE_REQUIRED');
      expect(recheck.json?.code).toBe('UPGRADE_REQUIRED');
    });
  });

  describe('writes', () => {
    it('records a review as the key creator without touching the grade', async () => {
      const response = await call('PATCH', reportPath(enterprise), keyFor(enterprise, enterprise.tutorId), {
        reviewStatus: 'needs_follow_up',
        reviewNote: 'Ask the student about the shared paragraph'
      });

      expect(response.status).toBe(200);
      expect(response.json?.data).toMatchObject({
        checkId: enterprise.checkId,
        reviewStatus: 'needs_follow_up',
        reviewedBy: enterprise.tutorId
      });
    });

    it('queues a submission recheck once and refuses a second while it runs', async () => {
      const tutor = keyFor(enterprise, enterprise.tutorId);
      const first = await call('POST', `${reportPath(enterprise)}/checks`, tutor);
      const second = await call('POST', `${reportPath(enterprise)}/checks`, tutor);

      expect(first.status).toBe(202);
      expect(first.json?.data).toMatchObject({ checkId: enterprise.checkId, status: 'queued', trigger: 'recheck' });
      expect(jobs.enqueueIntegrityCheck).toHaveBeenCalledWith({
        checkId: enterprise.checkId,
        organizationId: enterprise.orgId
      });
      expect(second.status).toBe(409);
      expect(second.json?.code).toBe('INTEGRITY_CHECK_IN_PROGRESS');
    });

    it('rate-limits exercise rechecks to one every five minutes', async () => {
      const tutor = keyFor(enterprise, enterprise.tutorId);
      const first = await call('POST', `${exercisePath(enterprise)}/originality/checks`, tutor);
      const second = await call('POST', `${exercisePath(enterprise)}/originality/checks`, tutor);

      expect(first.status).toBe(202);
      expect(second.status).toBe(429);
      expect(second.json?.code).toBe('INTEGRITY_RECHECK_RATE_LIMITED');
      expect(jobs.enqueueIntegrityExerciseRecheck).toHaveBeenCalledTimes(1);
    });

    it('saves organization settings for an Enterprise admin', async () => {
      const response = await call(
        'PATCH',
        '/organization/originality-settings',
        keyFor(enterprise, enterprise.adminId),
        {
          minMatchWords: 12,
          studentVisibility: 'score_only'
        }
      );

      expect(response.status).toBe(200);
      expect(response.json?.data.settings).toMatchObject({
        enabled: true,
        minMatchWords: 12,
        studentVisibility: 'score_only'
      });
    });
  });
});
