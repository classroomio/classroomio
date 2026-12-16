import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';

const jobs = vi.hoisted(() => ({
  enqueueIntegrityCheck: vi.fn(async () => undefined),
  enqueueIntegrityExerciseRecheck: vi.fn(async () => undefined),
  enqueueIntegrityEngineDocumentDelete: vi.fn(async () => undefined),
  enqueueIntegrityEngineTenantPurge: vi.fn(async () => undefined)
}));

vi.mock('@cio/jobs', async (importOriginal) => ({ ...(await importOriginal<object>()), ...jobs }));
vi.mock('@cio/core/services/webhook/emit', () => ({ emitCourseWebhookEvent: vi.fn(async () => undefined) }));

process.env.INTEGRITY_ENGINE_URL = 'http://engine.test';
process.env.INTEGRITY_ENGINE_KEY = 'engine-key';
process.env.INTEGRITY_CALLBACK_SECRET = 'callback-secret';
process.env.INTEGRITY_CALLBACK_API_URL = 'http://api.test';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type TWorld = {
  orgId: string;
  courseId: string;
  otherCourseId: string;
  exerciseId: string;
  submissionId: string;
  documentId: string;
  checkId: string;
  adminId: string;
  tutorId: string;
  otherTutorId: string;
  studentId: string;
};

describe.skipIf(!shouldRun)('originality trust boundaries (database)', () => {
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
    const email = `${label}-${suffix}@integrity.test`;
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
    const [, , studentMember] = await db
      .insert(schema.groupmember)
      .values([
        { groupId: course.groupId, profileId: tutorId, roleId: ROLE.TUTOR },
        { groupId: otherCourse.groupId, profileId: otherTutorId, roleId: ROLE.TUTOR },
        { groupId: course.groupId, profileId: studentId, roleId: ROLE.STUDENT }
      ])
      .returning();

    const [exercise] = await db
      .insert(schema.exercise)
      .values({ title: 'Essay', order: 0, slug: `essay-${label}-${suffix}`, courseId: course.courseId })
      .returning();
    const [question] = await db
      .insert(schema.question)
      .values({ exerciseId: exercise.id, questionTypeId: 3, title: 'Write an essay', order: 0 })
      .returning();
    const [submission] = await db
      .insert(schema.submission)
      .values({ exerciseId: exercise.id, courseId: course.courseId, submittedBy: studentMember.id })
      .returning();
    const [document] = await db
      .insert(schema.integrityDocument)
      .values({
        orgId: org.id,
        submissionId: submission.id,
        questionId: question.id,
        sourceKind: 'answer',
        text: 'The same essay text appears in both organizations for this test.',
        wordCount: 11,
        contentHash: 'hash'
      })
      .returning();
    const [check] = await db
      .insert(schema.integrityCheck)
      .values({
        orgId: org.id,
        courseId: course.courseId,
        exerciseId: exercise.id,
        submissionId: submission.id,
        status: 'processing',
        runId: randomUUID()
      })
      .returning();

    return {
      orgId: org.id,
      courseId: course.courseId,
      otherCourseId: otherCourse.courseId,
      exerciseId: exercise.id,
      submissionId: submission.id,
      documentId: document.id,
      checkId: check.id,
      adminId,
      tutorId,
      otherTutorId,
      studentId
    };
  }

  function sessionFor(profileId: string | null, orgRoles: Record<string, number> = {}) {
    return { 'x-test-user': profileId ?? '', 'x-test-org-roles': JSON.stringify(orgRoles) };
  }

  async function call(
    method: string,
    path: string,
    options: { headers?: Record<string, string>; body?: unknown } = {}
  ) {
    const response = await app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const json = (await response.json().catch(() => null)) as { code?: string; data?: unknown } | null;

    return { status: response.status, json };
  }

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

    const { originalityRouter } = await import('@api/routes/course/originality');
    const { organizationOriginalityRouter } = await import('@api/routes/organization/originality');
    const { internalRouter } = await import('@api/routes/internal');

    app = new Hono()
      .use('*', async (c, next) => {
        const userId = c.req.header('x-test-user');
        c.set('user' as never, (userId ? { id: userId } : null) as never);
        c.set('session' as never, (userId ? { userId } : null) as never);
        c.set('orgRoles' as never, JSON.parse(c.req.header('x-test-org-roles') ?? '{}') as never);
        await next();
      })
      .route('/course/:courseId', originalityRouter)
      .route('/organization/originality', organizationOriginalityRouter)
      .route('/internal', internalRouter);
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

  function reportPath(world: TWorld) {
    return `/course/${world.courseId}/submission/${world.submissionId}/originality`;
  }

  describe('grader routes', () => {
    it('lets the course tutor and the org admin read the report', async () => {
      const asTutor = await call('GET', reportPath(enterprise), { headers: sessionFor(enterprise.tutorId) });
      const asAdmin = await call('GET', reportPath(enterprise), { headers: sessionFor(enterprise.adminId) });

      expect(asTutor.status).toBe(200);
      expect(asAdmin.status).toBe(200);
    });

    it('rejects a student, a tutor of another course and an admin of another org', async () => {
      const asStudent = await call('GET', reportPath(enterprise), { headers: sessionFor(enterprise.studentId) });
      const asOtherTutor = await call('GET', reportPath(enterprise), { headers: sessionFor(enterprise.otherTutorId) });
      const asOtherAdmin = await call('GET', reportPath(enterprise), {
        headers: sessionFor(otherEnterprise.adminId, { [otherEnterprise.orgId]: ROLE.ADMIN })
      });
      const signedOut = await call('GET', reportPath(enterprise), { headers: sessionFor(null) });

      expect(asStudent.status).toBe(403);
      expect(asOtherTutor.status).toBe(403);
      expect(asOtherAdmin.status).toBe(403);
      expect(signedOut.status).toBe(401);
    });

    it('does not serve a submission of another course through a course the caller grades', async () => {
      const crossCourse = await call(
        'GET',
        `/course/${enterprise.courseId}/submission/${otherEnterprise.submissionId}/originality`,
        {
          headers: sessionFor(enterprise.tutorId)
        }
      );

      expect(crossCourse.status).toBe(404);
    });

    it('rejects org settings changes from members who are not org admins', async () => {
      const asTutor = await call('PUT', '/organization/originality', {
        headers: {
          ...sessionFor(enterprise.tutorId, { [enterprise.orgId]: ROLE.TUTOR }),
          'cio-org-id': enterprise.orgId
        },
        body: { enabled: true }
      });

      expect(asTutor.status).toBe(403);
    });
  });

  describe('plan gating', () => {
    const basicAdmin = () => ({
      ...sessionFor(basic.adminId, { [basic.orgId]: ROLE.ADMIN }),
      'cio-org-id': basic.orgId
    });

    it('answers UPGRADE_REQUIRED on every write path for an organization without Enterprise', async () => {
      const writes = await Promise.all([
        call('PUT', '/organization/originality', { headers: basicAdmin(), body: { enabled: true } }),
        call('PUT', `/course/${basic.courseId}/exercise/${basic.exerciseId}/originality/settings`, {
          headers: sessionFor(basic.adminId),
          body: { enabled: true }
        }),
        call('POST', `${reportPath(basic)}/checks`, { headers: sessionFor(basic.adminId) }),
        call('POST', `/course/${basic.courseId}/exercise/${basic.exerciseId}/originality/checks`, {
          headers: sessionFor(basic.adminId)
        }),
        call('PATCH', reportPath(basic), { headers: sessionFor(basic.adminId), body: { reviewStatus: 'no_concern' } })
      ]);

      for (const write of writes) {
        expect(write.status).toBe(403);
        expect(write.json?.code).toBe('UPGRADE_REQUIRED');
      }
      expect(jobs.enqueueIntegrityCheck).not.toHaveBeenCalled();
      expect(jobs.enqueueIntegrityExerciseRecheck).not.toHaveBeenCalled();
    });

    it('never queues an automatic check for an organization without Enterprise', async () => {
      const { queueAutomaticIntegrityCheck } = await import('@cio/core/services/integrity/queue');
      const queued = await queueAutomaticIntegrityCheck({
        orgId: basic.orgId,
        courseId: basic.courseId,
        exerciseId: basic.exerciseId,
        submissionId: basic.submissionId
      });

      expect(queued).toBeNull();
      expect(jobs.enqueueIntegrityCheck).not.toHaveBeenCalled();
    });

    it('keeps existing reports readable after a downgrade while blocking writes', async () => {
      const read = await call('GET', reportPath(downgraded), { headers: sessionFor(downgraded.tutorId) });
      const settings = await call('GET', '/organization/originality', {
        headers: {
          ...sessionFor(downgraded.adminId, { [downgraded.orgId]: ROLE.ADMIN }),
          'cio-org-id': downgraded.orgId
        }
      });
      const review = await call('PATCH', reportPath(downgraded), {
        headers: sessionFor(downgraded.tutorId),
        body: { reviewStatus: 'no_concern' }
      });

      expect(read.status).toBe(200);
      expect((read.json?.data as { check: { id: string } | null }).check?.id).toBe(downgraded.checkId);
      expect(settings.status).toBe(200);
      expect(review.status).toBe(403);
      expect(review.json?.code).toBe('UPGRADE_REQUIRED');
    });

    it('lets an Enterprise grader queue a recheck', async () => {
      const { db, schema } = await modules();
      const { eq } = await import('drizzle-orm');
      await db
        .update(schema.integrityCheck)
        .set({ status: 'completed' })
        .where(eq(schema.integrityCheck.id, enterprise.checkId));

      const recheck = await call('POST', `${reportPath(enterprise)}/checks`, {
        headers: sessionFor(enterprise.tutorId)
      });

      expect(recheck.status).toBe(202);
      expect(jobs.enqueueIntegrityCheck).toHaveBeenCalledWith({
        checkId: enterprise.checkId,
        organizationId: enterprise.orgId
      });
    });
  });

  describe('student report', () => {
    function studentPath(world: TWorld) {
      return `/course/${world.courseId}/exercise/${world.exerciseId}/submission/${world.submissionId}/originality`;
    }

    async function setStudentVisibility(world: TWorld, studentVisibility: 'hidden' | 'score_only' | 'full_report') {
      const { db, schema } = await modules();
      await db
        .insert(schema.integrityExerciseSettings)
        .values({ exerciseId: world.exerciseId, studentVisibility })
        .onConflictDoUpdate({ target: schema.integrityExerciseSettings.exerciseId, set: { studentVisibility } });
    }

    beforeAll(async () => {
      const { db, schema } = await modules();
      const { eq } = await import('drizzle-orm');
      await db
        .update(schema.integrityCheck)
        .set({ status: 'completed', similarityPercent: 42.5, completedAt: new Date().toISOString() })
        .where(eq(schema.integrityCheck.id, downgraded.checkId));
      await db.update(schema.course).set({ isPublished: true }).where(eq(schema.course.id, downgraded.courseId));
      await db.insert(schema.integrityMatch).values({
        checkId: downgraded.checkId,
        orgId: downgraded.orgId,
        documentId: downgraded.documentId,
        sourceKind: 'submission',
        sourceDocumentId: downgraded.documentId,
        matchType: 'identical',
        matchedWords: 5,
        spans: [
          {
            start: 0,
            end: 20,
            sourceStart: 0,
            sourceEnd: 20,
            words: 5,
            type: 'identical',
            quoted: false,
            cited: false,
            inBibliography: false
          }
        ]
      });
    });

    it('answers only the student who submitted', async () => {
      const asTutor = await call('GET', studentPath(downgraded), { headers: sessionFor(downgraded.tutorId) });
      const asOtherOrgStudent = await call('GET', studentPath(downgraded), {
        headers: sessionFor(enterprise.studentId)
      });
      const asOwner = await call('GET', studentPath(downgraded), { headers: sessionFor(downgraded.studentId) });

      expect(asTutor.status).toBe(404);
      expect(asOtherOrgStudent.status).not.toBe(200);
      expect(asOwner.status).toBe(200);
    });

    it('hides the score unless the exercise shares it', async () => {
      await setStudentVisibility(downgraded, 'hidden');
      const hidden = await call('GET', studentPath(downgraded), { headers: sessionFor(downgraded.studentId) });

      await setStudentVisibility(downgraded, 'score_only');
      const scoreOnly = await call('GET', studentPath(downgraded), { headers: sessionFor(downgraded.studentId) });

      expect(hidden.json?.data).toEqual({ visibility: 'hidden', check: null, documents: [], sources: [] });
      expect(scoreOnly.json?.data).toMatchObject({
        visibility: 'score_only',
        check: { status: 'completed', similarityPercent: 42.5 },
        documents: [],
        sources: []
      });
    });

    it('shows the full report with source types only, never another submission', async () => {
      await setStudentVisibility(downgraded, 'full_report');
      const full = await call('GET', studentPath(downgraded), { headers: sessionFor(downgraded.studentId) });
      const data = full.json?.data as {
        documents: Array<{ text: string; spans: Array<{ sourceKey: string }> }>;
        sources: Array<Record<string, unknown>>;
      };

      expect(full.status).toBe(200);
      expect(data.documents).toHaveLength(1);
      expect(data.documents[0].spans).toHaveLength(1);
      expect(data.sources).toHaveLength(1);
      expect(Object.keys(data.sources[0]).sort()).toEqual(['key', 'kind', 'matchedWords', 'title', 'url']);
      expect(data.sources[0].kind).toBe('same_course_submission');
      expect(data.documents[0].spans[0].sourceKey).toBe(data.sources[0].key);
    });
  });

  describe('engine callback', () => {
    async function freshRun(world: TWorld) {
      const { db, schema } = await modules();
      const { eq } = await import('drizzle-orm');
      const runId = randomUUID();
      await db
        .update(schema.integrityCheck)
        .set({ status: 'processing', runId })
        .where(eq(schema.integrityCheck.id, world.checkId));

      return runId;
    }

    function callbackBody(world: TWorld, runId: string, sourceDocumentId: string) {
      return {
        checkId: world.checkId,
        runId,
        status: 'completed',
        engineVersion: 'test',
        errorCode: null,
        result: {
          similarityPercent: 100,
          documents: [
            {
              documentId: world.documentId,
              wordCount: 11,
              matchedWords: 11,
              similarityPercent: 100,
              excludedSpans: [],
              flags: {
                hiddenCharacters: { count: 0, positions: [] },
                homoglyphs: { count: 0, positions: [] },
                spacing: { count: 0, positions: [] }
              }
            }
          ],
          matches: [
            {
              documentId: world.documentId,
              sourceDocumentId,
              matchType: 'identical',
              matchedWords: 11,
              spans: [
                {
                  start: 0,
                  end: 20,
                  sourceStart: 0,
                  sourceEnd: 20,
                  words: 4,
                  type: 'identical',
                  quoted: false,
                  cited: false,
                  inBibliography: false
                }
              ]
            }
          ]
        },
        usage: { webQueries: 0, aiWords: 0 }
      };
    }

    async function tokenFor(checkId: string, organizationId: string, runId: string) {
      const { mintIntegrityJobToken } = await import('@cio/core/services/integrity/engine-token');

      return mintIntegrityJobToken({ checkId, organizationId, runId })!;
    }

    it('rejects a signed-in session without a job token', async () => {
      const runId = await freshRun(enterprise);
      const response = await call('POST', '/internal/integrity/checks/result', {
        headers: sessionFor(enterprise.adminId, { [enterprise.orgId]: ROLE.ADMIN }),
        body: callbackBody(enterprise, runId, enterprise.documentId)
      });

      expect(response.status).toBe(401);
    });

    it('rejects an expired token and a token for another check', async () => {
      const runId = await freshRun(enterprise);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() - 2 * 86_400_000);
      const expired = await tokenFor(enterprise.checkId, enterprise.orgId, runId);
      vi.useRealTimers();
      const otherCheck = await tokenFor(otherEnterprise.checkId, otherEnterprise.orgId, runId);

      const withExpired = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${expired}` },
        body: callbackBody(enterprise, runId, enterprise.documentId)
      });
      const withOtherCheck = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${otherCheck}` },
        body: callbackBody(enterprise, runId, enterprise.documentId)
      });

      expect(withExpired.status).toBe(401);
      expect(withOtherCheck.status).toBe(400);
    });

    it('drops a source from another organization and ignores a stale run', async () => {
      const { db, schema } = await modules();
      const { eq } = await import('drizzle-orm');
      const runId = await freshRun(enterprise);
      const token = await tokenFor(enterprise.checkId, enterprise.orgId, runId);

      const applied = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${token}` },
        body: callbackBody(enterprise, runId, otherEnterprise.documentId)
      });
      const matches = await db
        .select()
        .from(schema.integrityMatch)
        .where(eq(schema.integrityMatch.checkId, enterprise.checkId));

      expect(applied.status).toBe(200);
      expect(matches).toEqual([]);
      expect(jobs.enqueueIntegrityEngineDocumentDelete).toHaveBeenCalledWith({
        organizationId: enterprise.orgId,
        documentIds: [otherEnterprise.documentId]
      });

      const staleRunId = randomUUID();
      const staleToken = await tokenFor(enterprise.checkId, enterprise.orgId, staleRunId);
      const stale = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${staleToken}` },
        body: callbackBody(enterprise, staleRunId, enterprise.documentId)
      });

      expect(stale.status).toBe(200);
      expect(stale.json?.data).toEqual({ applied: false, reason: 'stale_run' });
    });

    it('accepts the token minted for the run, stores the result once and acknowledges a retry', async () => {
      const { getIntegrityCheckById } = await import('@cio/db/queries/integrity');
      const runId = await freshRun(otherEnterprise);
      const token = await tokenFor(otherEnterprise.checkId, otherEnterprise.orgId, runId);

      const response = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${token}` },
        body: callbackBody(otherEnterprise, runId, enterprise.documentId)
      });
      const check = await getIntegrityCheckById(otherEnterprise.checkId);

      expect(response.status).toBe(200);
      expect(check?.status).toBe('completed');
      expect(check?.similarityPercent).toBe(100);

      const repeated = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${token}` },
        body: callbackBody(otherEnterprise, runId, enterprise.documentId)
      });

      const afterRepeat = await getIntegrityCheckById(otherEnterprise.checkId);

      expect(repeated.status).toBe(200);
      expect(repeated.json?.data).toEqual({ applied: true });
      expect(afterRepeat?.status).toBe('completed');
      expect(afterRepeat?.completedAt).toBe(check?.completedAt);
    });
  });

  describe('run fencing', () => {
    async function seedCheck(label: string) {
      const { db, schema } = await modules();
      const [exercise] = await db
        .insert(schema.exercise)
        .values({ title: 'Essay', order: 0, slug: `essay-${label}-${suffix}`, courseId: enterprise.courseId })
        .returning();
      const [question] = await db
        .insert(schema.question)
        .values({ exerciseId: exercise.id, questionTypeId: 3, title: 'Write an essay', order: 0 })
        .returning();
      const [submission] = await db
        .insert(schema.submission)
        .values({ exerciseId: exercise.id, courseId: enterprise.courseId })
        .returning();
      const [document] = await db
        .insert(schema.integrityDocument)
        .values({
          orgId: enterprise.orgId,
          submissionId: submission.id,
          questionId: question.id,
          sourceKind: 'answer',
          text: `An essay for ${label}.`,
          wordCount: 4,
          contentHash: `hash-${label}`
        })
        .returning();
      const [check] = await db
        .insert(schema.integrityCheck)
        .values({
          orgId: enterprise.orgId,
          courseId: enterprise.courseId,
          exerciseId: exercise.id,
          submissionId: submission.id
        })
        .returning();

      return { exerciseId: exercise.id, submissionId: submission.id, documentId: document.id, checkId: check.id };
    }

    it('lets only the run that owns a check change it', async () => {
      const integrity = await import('@cio/db/queries/integrity');
      const seeded = await seedCheck('fence');
      const target = {
        orgId: enterprise.orgId,
        courseId: enterprise.courseId,
        exerciseId: seeded.exerciseId,
        submissionId: seeded.submissionId
      };
      const oldRun = randomUUID();

      expect(await integrity.markIntegrityCheckDispatched(seeded.checkId, oldRun)).toBe(true);
      expect(await integrity.markIntegrityCheckDispatched(seeded.checkId, randomUUID())).toBe(false);
      expect(await integrity.queueIntegrityCheck({ ...target, trigger: 'recheck' }, { onlyWhenIdle: true })).toBeNull();

      await integrity.queueIntegrityCheck({ ...target, trigger: 'recheck' });
      expect(await integrity.markIntegrityCheckFailed(seeded.checkId, 'engine_rejected', oldRun)).toBe(false);
      expect(await integrity.requeueIntegrityCheckRun(seeded.checkId, oldRun)).toBe(false);
      expect((await integrity.getIntegrityCheckById(seeded.checkId))?.status).toBe('queued');

      const newRun = randomUUID();
      await integrity.markIntegrityCheckDispatched(seeded.checkId, newRun);
      await integrity.completeIntegrityCheckRun(seeded.checkId, enterprise.orgId, newRun, {
        status: 'completed',
        errorCode: null,
        similarityPercent: 0,
        flags: null,
        documentResults: [],
        engineVersion: 'test'
      });

      expect(await integrity.requeueIntegrityCheckRun(seeded.checkId, newRun)).toBe(false);
      expect((await integrity.getIntegrityCheckById(seeded.checkId))?.status).toBe('completed');
    });

    it('keeps a match when only its source document is deleted', async () => {
      const { db, schema } = await modules();
      const { eq } = await import('drizzle-orm');
      const { listIntegrityMatchesByCheck } = await import('@cio/db/queries/integrity');
      const checked = await seedCheck('kept-match');
      const source = await seedCheck('deleted-source');
      await db.insert(schema.integrityMatch).values({
        checkId: checked.checkId,
        orgId: enterprise.orgId,
        documentId: checked.documentId,
        sourceKind: 'submission',
        sourceDocumentId: source.documentId,
        matchType: 'identical',
        matchedWords: 4,
        spans: []
      });

      await db.delete(schema.integrityDocument).where(eq(schema.integrityDocument.id, source.documentId));
      const matches = await listIntegrityMatchesByCheck(checked.checkId);

      expect(matches).toHaveLength(1);
      expect(matches[0].sourceDocumentId).toBeNull();
    });
  });

  describe('engine cleanup', () => {
    it('records the engine copy of every document a cascade deletes', async () => {
      const { db, schema } = await modules();
      const { eq } = await import('drizzle-orm');
      const { listPendingIntegrityEngineRemovals } = await import('@cio/db/queries/integrity');
      const [exercise] = await db
        .insert(schema.exercise)
        .values({ title: 'Essay', order: 0, slug: `essay-removed-${suffix}`, courseId: enterprise.courseId })
        .returning();
      const [question] = await db
        .insert(schema.question)
        .values({ exerciseId: exercise.id, questionTypeId: 3, title: 'Write an essay', order: 0 })
        .returning();
      const [submission] = await db
        .insert(schema.submission)
        .values({ exerciseId: exercise.id, courseId: enterprise.courseId })
        .returning();
      const [document] = await db
        .insert(schema.integrityDocument)
        .values({
          orgId: enterprise.orgId,
          submissionId: submission.id,
          questionId: question.id,
          sourceKind: 'answer',
          text: 'An essay whose exercise is deleted.',
          wordCount: 6,
          contentHash: 'hash'
        })
        .returning();

      await db.delete(schema.exercise).where(eq(schema.exercise.id, exercise.id));
      const pending = await listPendingIntegrityEngineRemovals(10_000);

      expect(pending).toContainEqual({ documentId: document.id, orgId: enterprise.orgId });
    });
  });

  describe('exercise lineage', () => {
    it('keeps every clone of an assignment on the first run of it', async () => {
      const { db, schema } = await modules();
      const { getExerciseLineageRootId, linkIntegrityExerciseCopies } = await import('@cio/db/queries/integrity');
      const [nextTerm, termAfter] = await db
        .insert(schema.exercise)
        .values([
          { title: 'Essay', order: 0, slug: `essay-next-${suffix}`, courseId: enterprise.courseId },
          { title: 'Essay', order: 0, slug: `essay-after-${suffix}`, courseId: enterprise.courseId }
        ])
        .returning();

      await linkIntegrityExerciseCopies([{ sourceExerciseId: enterprise.exerciseId, exerciseId: nextTerm.id }]);
      await linkIntegrityExerciseCopies([{ sourceExerciseId: nextTerm.id, exerciseId: termAfter.id }]);

      expect(await getExerciseLineageRootId(enterprise.exerciseId)).toBe(enterprise.exerciseId);
      expect(await getExerciseLineageRootId(nextTerm.id)).toBe(enterprise.exerciseId);
      expect(await getExerciseLineageRootId(termAfter.id)).toBe(enterprise.exerciseId);
    });
  });
});
