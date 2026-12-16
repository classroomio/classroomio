import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';

const jobs = vi.hoisted(() => ({
  enqueueIntegrityCheck: vi.fn(async () => undefined),
  enqueueIntegrityExerciseRecheck: vi.fn(async () => undefined),
  enqueueIntegrityEngineDocumentDelete: vi.fn(async () => undefined),
  enqueueIntegrityEngineTenantPurge: vi.fn(async () => undefined)
}));

const engine = vi.hoisted(() => ({
  submitIntegrityCheck: vi.fn(async (request: { checkId: string; runId: string }) => ({
    accepted: true as const,
    checkId: request.checkId,
    runId: request.runId
  })),
  requestIntegrityClusters: vi.fn()
}));

vi.mock('@cio/jobs', async (importOriginal) => ({ ...(await importOriginal<object>()), ...jobs }));
vi.mock('@cio/core/services/webhook/emit', () => ({ emitCourseWebhookEvent: vi.fn(async () => undefined) }));
vi.mock('@cio/core/services/integrity/engine-client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...engine
}));

process.env.INTEGRITY_ENGINE_URL = 'http://engine.test';
process.env.INTEGRITY_ENGINE_KEY = 'engine-key';
process.env.INTEGRITY_CALLBACK_SECRET = 'callback-secret';
process.env.INTEGRITY_CALLBACK_API_URL = 'http://api.test';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const ESSAY_HTML =
  '<p>My own opening sentence about the topic.</p><p>Copied paragraph that came from somewhere else entirely, pasted in one go.</p>';
const PASTED_TEXT = 'Copied paragraph that came from somewhere else entirely,\npasted in one go.';

type TWorld = {
  orgId: string;
  courseId: string;
  exerciseId: string;
  questionId: number;
  submissionId: string;
  secondSubmissionId: string;
  documentId: string;
  secondDocumentId: string;
  checkId: string;
  adminId: string;
  tutorId: string;
  studentId: string;
};

const SUMMARY = {
  activeMs: 120_000,
  elapsedMs: 300_000,
  typedChars: 40,
  pastedChars: 74,
  deletedChars: 2,
  pasteCount: 1,
  largestPasteChars: 74,
  focusLossCount: 1,
  focusAwayMs: 20_000,
  revisionCount: 1,
  sessionCount: 1,
  finalChars: 114
};

describe.skipIf(!shouldRun)('originality phase two (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const groupIds: string[] = [];
  const userIds: string[] = [];
  let enterprise: TWorld;
  let otherEnterprise: TWorld;
  let basic: TWorld;
  let app: Hono;

  async function modules() {
    const { db } = await import('@cio/db/drizzle');
    const schema = await import('@cio/db/schema');

    return { db, schema };
  }

  async function createProfile(label: string) {
    const { db, schema } = await modules();
    const email = `${label}-${suffix}@integrity2.test`;
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: label, username: `${label}-${suffix}`, email });
    userIds.push(user.id);

    return user.id;
  }

  async function createWorld(label: string, plans: Array<{ planName: 'BASIC' | 'ENTERPRISE'; isActive: boolean }>) {
    const { db, schema } = await modules();
    const [org] = await db
      .insert(schema.organization)
      .values({ name: `${label}-${suffix}`, siteName: `${label}-p2-${suffix}` })
      .returning();
    orgIds.push(org.id);
    for (const plan of plans) {
      await db.insert(schema.organizationPlan).values({ orgId: org.id, ...plan });
    }

    const adminId = await createProfile(`${label}-admin`);
    const tutorId = await createProfile(`${label}-tutor`);
    const studentId = await createProfile(`${label}-student`);
    const secondStudentId = await createProfile(`${label}-student2`);
    await db.insert(schema.organizationmember).values([
      { organizationId: org.id, profileId: adminId, roleId: ROLE.ADMIN, verified: true },
      { organizationId: org.id, profileId: tutorId, roleId: ROLE.TUTOR, verified: true },
      { organizationId: org.id, profileId: studentId, roleId: ROLE.STUDENT, verified: true },
      { organizationId: org.id, profileId: secondStudentId, roleId: ROLE.STUDENT, verified: true }
    ]);

    const [group] = await db.insert(schema.group).values({ name: label, organizationId: org.id }).returning();
    groupIds.push(group.id);
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: label, groupId: group.id, slug: `${label}-p2-${suffix}`, isPublished: true })
      .returning();
    const [, studentMember, secondStudentMember] = await db
      .insert(schema.groupmember)
      .values([
        { groupId: group.id, profileId: tutorId, roleId: ROLE.TUTOR },
        { groupId: group.id, profileId: studentId, roleId: ROLE.STUDENT },
        { groupId: group.id, profileId: secondStudentId, roleId: ROLE.STUDENT }
      ])
      .returning();

    const [exercise] = await db
      .insert(schema.exercise)
      .values({ title: 'Essay', order: 0, slug: `essay-${label}-p2-${suffix}`, courseId: course.id })
      .returning();
    const [question] = await db
      .insert(schema.question)
      .values({ exerciseId: exercise.id, questionTypeId: 3, title: 'Write an essay', order: 0 })
      .returning();
    const [submission, secondSubmission] = await db
      .insert(schema.submission)
      .values([
        { exerciseId: exercise.id, courseId: course.id, submittedBy: studentMember.id },
        { exerciseId: exercise.id, courseId: course.id, submittedBy: secondStudentMember.id }
      ])
      .returning();
    await db.insert(schema.questionAnswer).values([
      {
        questionId: question.id,
        submissionId: submission.id,
        groupMemberId: studentMember.id,
        answerData: { type: 'TEXTAREA', text: ESSAY_HTML }
      },
      {
        questionId: question.id,
        submissionId: secondSubmission.id,
        groupMemberId: secondStudentMember.id,
        answerData: { type: 'TEXTAREA', text: ESSAY_HTML }
      }
    ]);
    const [document, secondDocument] = await db
      .insert(schema.integrityDocument)
      .values([
        {
          orgId: org.id,
          submissionId: submission.id,
          questionId: question.id,
          sourceKind: 'answer',
          text: 'My own opening sentence about the topic.\nCopied paragraph that came from somewhere else entirely, pasted in one go.',
          wordCount: 19,
          contentHash: 'hash'
        },
        {
          orgId: org.id,
          submissionId: secondSubmission.id,
          questionId: question.id,
          sourceKind: 'answer',
          text: 'Another essay.',
          wordCount: 2,
          contentHash: 'hash2'
        }
      ])
      .returning();
    const [check] = await db
      .insert(schema.integrityCheck)
      .values({
        orgId: org.id,
        courseId: course.id,
        exerciseId: exercise.id,
        submissionId: submission.id,
        status: 'processing',
        runId: randomUUID()
      })
      .returning();

    return {
      orgId: org.id,
      courseId: course.id,
      exerciseId: exercise.id,
      questionId: question.id,
      submissionId: submission.id,
      secondSubmissionId: secondSubmission.id,
      documentId: document.id,
      secondDocumentId: secondDocument.id,
      checkId: check.id,
      adminId,
      tutorId,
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

  async function setOrgSettings(world: TWorld, values: Record<string, unknown>) {
    const { db, schema } = await modules();
    await db
      .insert(schema.integrityOrgSettings)
      .values({ orgId: world.orgId, ...values })
      .onConflictDoUpdate({ target: schema.integrityOrgSettings.orgId, set: values });
  }

  async function setExerciseSettings(world: TWorld, values: Record<string, unknown>) {
    const { db, schema } = await modules();
    await db
      .insert(schema.integrityExerciseSettings)
      .values({ exerciseId: world.exerciseId, ...values })
      .onConflictDoUpdate({ target: schema.integrityExerciseSettings.exerciseId, set: values });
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
    await setOrgSettings(enterprise, { enabled: true });
    await setOrgSettings(otherEnterprise, { enabled: true });
    await setOrgSettings(basic, { enabled: true, processEvidenceEnabled: true });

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
      await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, orgIds));
      await db.delete(schema.integrityWritingTrace).where(inArray(schema.integrityWritingTrace.orgId, orgIds));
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
        const submissions = await db
          .select({ id: schema.submission.id })
          .from(schema.submission)
          .where(inArray(schema.submission.courseId, courseIds));
        const submissionIds = submissions.map((submission) => submission.id);
        if (submissionIds.length > 0) {
          await db.delete(schema.questionAnswer).where(inArray(schema.questionAnswer.submissionId, submissionIds));
        }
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

  describe('settings', () => {
    it('round-trips the new organization and exercise toggles', async () => {
      const adminHeaders = {
        ...sessionFor(enterprise.adminId, { [enterprise.orgId]: ROLE.ADMIN }),
        'cio-org-id': enterprise.orgId
      };
      const orgUpdate = await call('PUT', '/organization/originality', {
        headers: adminHeaders,
        body: { paraphraseEnabled: false, webSourcesEnabled: true, processEvidenceEnabled: true }
      });
      const exerciseUpdate = await call(
        'PUT',
        `/course/${enterprise.courseId}/exercise/${enterprise.exerciseId}/originality/settings`,
        { headers: sessionFor(enterprise.tutorId), body: { processEvidenceEnabled: true, webSourcesEnabled: false } }
      );

      expect(orgUpdate.status).toBe(200);
      expect((orgUpdate.json?.data as { settings: Record<string, unknown> }).settings).toMatchObject({
        paraphraseEnabled: false,
        webSourcesEnabled: true,
        processEvidenceEnabled: true
      });
      expect(exerciseUpdate.status).toBe(200);
      expect(exerciseUpdate.json?.data).toMatchObject({
        overrides: { processEvidenceEnabled: true, webSourcesEnabled: false },
        effective: { processEvidenceEnabled: true, webSourcesEnabled: false }
      });

      await setOrgSettings(enterprise, { paraphraseEnabled: true, webSourcesEnabled: false });
      await setExerciseSettings(enterprise, { webSourcesEnabled: null });
    });

    it('answers UPGRADE_REQUIRED when an organization without Enterprise turns the new toggles on', async () => {
      const response = await call('PUT', '/organization/originality', {
        headers: { ...sessionFor(basic.adminId, { [basic.orgId]: ROLE.ADMIN }), 'cio-org-id': basic.orgId },
        body: { processEvidenceEnabled: true }
      });

      expect(response.status).toBe(403);
      expect(response.json?.code).toBe('UPGRADE_REQUIRED');
    });
  });

  describe('writing-process evidence', () => {
    function statusPath(world: TWorld) {
      return `/course/${world.courseId}/exercise/${world.exerciseId}/originality/writing-process`;
    }

    it('tells a course member whether the exercise records writing-process evidence', async () => {
      await setOrgSettings(enterprise, { processEvidenceEnabled: true });
      await setExerciseSettings(enterprise, { processEvidenceEnabled: false });
      const off = await call('GET', statusPath(enterprise), { headers: sessionFor(enterprise.studentId) });

      await setExerciseSettings(enterprise, { processEvidenceEnabled: true });
      const on = await call('GET', statusPath(enterprise), { headers: sessionFor(enterprise.studentId) });
      const outsider = await call('GET', statusPath(enterprise), { headers: sessionFor(otherEnterprise.studentId) });

      await setExerciseSettings(basic, { processEvidenceEnabled: true });
      const notEntitled = await call('GET', statusPath(basic), { headers: sessionFor(basic.studentId) });

      expect(off.json?.data).toEqual({ enabled: false });
      expect(on.json?.data).toEqual({ enabled: true });
      expect(outsider.status).toBe(403);
      expect(notEntitled.json?.data).toEqual({ enabled: false });
    });

    it('stores a trace with the paste located in the essay text and never the paste text', async () => {
      const { recordSubmissionWritingTraces } = await import('@api/services/integrity/writing-trace');
      const { db, schema } = await modules();
      const trace = {
        questionId: enterprise.questionId,
        summary: SUMMARY,
        pastes: [{ atMs: 200_000, chars: PASTED_TEXT.length, text: PASTED_TEXT }],
        timeline: [
          { atMs: 200_000, chars: 114 },
          { atMs: 10_000, chars: 40 }
        ]
      };

      const stored = await recordSubmissionWritingTraces(
        enterprise.courseId,
        enterprise.exerciseId,
        enterprise.submissionId,
        [trace]
      );
      const [row] = await db
        .select()
        .from(schema.integrityWritingTrace)
        .where(eq(schema.integrityWritingTrace.submissionId, enterprise.submissionId));
      const documentText =
        'My own opening sentence about the topic.\nCopied paragraph that came from somewhere else entirely, pasted in one go.';

      expect(stored).toBe(1);
      expect(row.pasteSpans).toHaveLength(1);
      expect(JSON.stringify(row)).not.toContain('somewhere else');
      expect(documentText.slice(row.pasteSpans[0].start!, row.pasteSpans[0].end!)).toBe(
        'Copied paragraph that came from somewhere else entirely, pasted in one go.'
      );
      expect(row.timeline.map((point) => point.atMs)).toEqual([10_000, 200_000]);
    });

    it('stores nothing when the exercise has not opted in or the plan does not include Originality', async () => {
      const { recordSubmissionWritingTraces } = await import('@api/services/integrity/writing-trace');
      const trace = { questionId: basic.questionId, summary: SUMMARY, pastes: [], timeline: [] };
      await setExerciseSettings(otherEnterprise, { processEvidenceEnabled: true });

      const notEntitled = await recordSubmissionWritingTraces(basic.courseId, basic.exerciseId, basic.submissionId, [
        trace
      ]);
      const orgNotAllowed = await recordSubmissionWritingTraces(
        otherEnterprise.courseId,
        otherEnterprise.exerciseId,
        otherEnterprise.submissionId,
        [{ ...trace, questionId: otherEnterprise.questionId }]
      );

      expect(notEntitled).toBe(0);
      expect(orgNotAllowed).toBe(0);
    });

    it('returns the trace in the grader report with pastes that overlap a match marked', async () => {
      const { db, schema } = await modules();
      await db.insert(schema.integrityMatch).values({
        checkId: enterprise.checkId,
        orgId: enterprise.orgId,
        documentId: enterprise.documentId,
        sourceKind: 'submission',
        sourceDocumentId: enterprise.secondDocumentId,
        matchType: 'identical',
        matchedWords: 8,
        spans: [
          {
            start: 45,
            end: 80,
            sourceStart: 0,
            sourceEnd: 10,
            words: 8,
            type: 'identical',
            quoted: false,
            cited: false,
            inBibliography: false
          }
        ]
      });

      const report = await call(
        'GET',
        `/course/${enterprise.courseId}/submission/${enterprise.submissionId}/originality`,
        {
          headers: sessionFor(enterprise.tutorId)
        }
      );
      const data = report.json?.data as {
        writingTraces: Array<{ documentId: string; summary: unknown; pasteSpans: Array<{ overlapsMatch: boolean }> }>;
      };

      expect(report.status).toBe(200);
      expect(data.writingTraces).toHaveLength(1);
      expect(data.writingTraces[0].documentId).toBe(enterprise.documentId);
      expect(data.writingTraces[0].summary).toEqual(SUMMARY);
      expect(data.writingTraces[0].pasteSpans[0].overlapsMatch).toBe(true);

      await db.delete(schema.integrityMatch).where(eq(schema.integrityMatch.checkId, enterprise.checkId));
    });
  });

  describe('dispatch', () => {
    async function queuedCheck(world: TWorld) {
      const { db, schema } = await modules();
      await db
        .update(schema.integrityCheck)
        .set({ status: 'queued', runId: null, trigger: 'submission' })
        .where(eq(schema.integrityCheck.id, world.checkId));
    }

    it('asks the engine for contract 1.1 with paraphrase and bounded web searches when credits allow', async () => {
      const { dispatchIntegrityCheck } = await import('@cio/core/services/integrity/dispatch');
      const { getIntegrityCheckById } = await import('@cio/db/queries/integrity');
      await setOrgSettings(enterprise, { webSourcesEnabled: true, paraphraseEnabled: true });
      await queuedCheck(enterprise);

      const outcome = await dispatchIntegrityCheck(enterprise.checkId, enterprise.orgId);
      const request = engine.submitIntegrityCheck.mock.calls[0][0] as Record<string, unknown>;
      const check = await getIntegrityCheckById(enterprise.checkId);

      expect(outcome.status).toBe('dispatched');
      expect(request.contractVersion).toBe('1.1');
      expect(request.options).toEqual({ paraphrase: true, webSources: { maxQueries: 8 } });
      expect(check?.webMaxQueries).toBe(8);
      expect(check?.webStatus).toBeNull();
    });

    it('skips web searches when the organization lacks AI credits for a whole check', async () => {
      const { dispatchIntegrityCheck } = await import('@cio/core/services/integrity/dispatch');
      const { getIntegrityCheckById } = await import('@cio/db/queries/integrity');
      const { db, schema } = await modules();
      await db
        .update(schema.organizationPlan)
        .set({ payload: { aiTokenAllowance: 0 } })
        .where(eq(schema.organizationPlan.orgId, enterprise.orgId));
      await queuedCheck(enterprise);

      await dispatchIntegrityCheck(enterprise.checkId, enterprise.orgId);
      const request = engine.submitIntegrityCheck.mock.calls[0][0] as Record<string, unknown>;
      const check = await getIntegrityCheckById(enterprise.checkId);

      expect(request.options).toEqual({ paraphrase: true, webSources: null });
      expect(check?.webStatus).toBe('insufficient_credits');
      expect(check?.webMaxQueries).toBeNull();

      await db
        .update(schema.organizationPlan)
        .set({ payload: null })
        .where(eq(schema.organizationPlan.orgId, enterprise.orgId));
      await setOrgSettings(enterprise, { webSourcesEnabled: false });
    });
  });

  describe('engine callback', () => {
    async function processingRun(world: TWorld, webMaxQueries: number | null) {
      const { db, schema } = await modules();
      const runId = randomUUID();
      await db
        .update(schema.integrityCheck)
        .set({ status: 'processing', runId, webMaxQueries, webStatus: null, webQueries: 0 })
        .where(eq(schema.integrityCheck.id, world.checkId));

      return runId;
    }

    async function tokenFor(world: TWorld, runId: string) {
      const { mintIntegrityJobToken } = await import('@cio/core/services/integrity/engine-token');

      return mintIntegrityJobToken({ checkId: world.checkId, organizationId: world.orgId, runId })!;
    }

    function span(start: number, end: number, type: 'identical' | 'paraphrase') {
      return {
        start,
        end,
        sourceStart: 0,
        sourceEnd: 10,
        words: 6,
        type,
        quoted: false,
        cited: false,
        inBibliography: false
      };
    }

    function body(world: TWorld, runId: string, webQueries: number) {
      return {
        checkId: world.checkId,
        runId,
        status: 'completed',
        engineVersion: 'test',
        errorCode: null,
        contractVersion: '1.1',
        webStatus: 'ok',
        result: {
          similarityPercent: 30,
          paraphrasePercent: 40,
          documents: [
            {
              documentId: world.documentId,
              wordCount: 19,
              matchedWords: 6,
              similarityPercent: 30,
              paraphraseWords: 8,
              paraphrasePercent: 40,
              language: 'en',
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
              sourceKind: 'submission',
              sourceDocumentId: world.secondDocumentId,
              crossLanguage: true,
              sourceLanguage: 'es',
              matchType: 'paraphrase',
              matchedWords: 8,
              spans: [span(0, 40, 'paraphrase')]
            },
            {
              documentId: world.documentId,
              sourceKind: 'web',
              sourceDocumentId: null,
              sourceUrl: 'https://example.org/article',
              sourceTitle: 'An article',
              matchType: 'identical',
              matchedWords: 6,
              spans: [{ ...span(41, 80, 'identical'), sourceStart: 0, sourceEnd: 0 }]
            },
            {
              documentId: world.documentId,
              sourceKind: 'web',
              sourceDocumentId: null,
              sourceUrl: 'javascript:alert(1)',
              sourceTitle: 'Bad',
              matchType: 'identical',
              matchedWords: 6,
              spans: [span(41, 80, 'identical')]
            }
          ]
        },
        usage: { webQueries, aiWords: 0, webFetches: 3 }
      };
    }

    it('stores reworded, translated and web matches and bills web searches up to the allowed number once', async () => {
      const { db, schema } = await modules();
      const { getIntegrityCheckById } = await import('@cio/db/queries/integrity');
      const runId = await processingRun(enterprise, 8);
      const token = await tokenFor(enterprise, runId);

      const first = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${token}` },
        body: body(enterprise, runId, 12)
      });
      const retry = await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${token}` },
        body: body(enterprise, runId, 12)
      });
      const check = await getIntegrityCheckById(enterprise.checkId);
      const matches = await db
        .select()
        .from(schema.integrityMatch)
        .where(eq(schema.integrityMatch.checkId, enterprise.checkId));
      const usage = await db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, enterprise.orgId));

      expect(first.status).toBe(200);
      expect(retry.status).toBe(200);
      expect(check).toMatchObject({ paraphrasePercent: 40, webStatus: 'ok', webQueries: 8, costUnits: 24_000 });
      expect(matches).toHaveLength(2);
      const paraphrase = matches.find((match) => match.matchType === 'paraphrase');
      const web = matches.find((match) => match.sourceKind === 'web');
      expect(paraphrase).toMatchObject({ crossLanguage: true, sourceLanguage: 'es' });
      expect(web).toMatchObject({
        sourceUrl: 'https://example.org/article',
        sourceTitle: 'An article',
        sourceDocumentId: null
      });
      expect(usage).toHaveLength(1);
      expect(usage[0]).toMatchObject({
        costUnits: 24_000,
        model: 'integrity-web-search',
        userId: enterprise.studentId
      });
    });

    it('bills nothing more when a later run did not ask for web searches', async () => {
      const { db, schema } = await modules();
      await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, enterprise.orgId));
      const runId = await processingRun(enterprise, null);
      const token = await tokenFor(enterprise, runId);

      await call('POST', '/internal/integrity/checks/result', {
        headers: { Authorization: `Bearer ${token}` },
        body: body(enterprise, runId, 5)
      });
      const usage = await db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, enterprise.orgId));
      const { getIntegrityCheckById } = await import('@cio/db/queries/integrity');
      const check = await getIntegrityCheckById(enterprise.checkId);

      expect(usage).toHaveLength(0);
      expect(check).toMatchObject({ webQueries: 0, costUnits: 24_000, webStatus: null });
    });
  });

  describe('clusters', () => {
    function clustersPath(world: TWorld) {
      return `/course/${world.courseId}/exercise/${world.exerciseId}/originality/clusters`;
    }

    it('returns the engine clusters of the exercise with student names and drops unknown members', async () => {
      engine.requestIntegrityClusters.mockResolvedValue({
        engineVersion: 'test',
        clusters: [
          {
            members: [enterprise.submissionId, enterprise.secondSubmissionId, otherEnterprise.submissionId],
            sharedWords: 120,
            edges: [
              {
                a: enterprise.submissionId,
                b: enterprise.secondSubmissionId,
                sharedWords: 100,
                matchTypes: ['identical']
              },
              { a: enterprise.submissionId, b: otherEnterprise.submissionId, sharedWords: 20, matchTypes: ['minor'] }
            ]
          }
        ]
      });

      const response = await call('GET', clustersPath(enterprise), { headers: sessionFor(enterprise.tutorId) });
      const data = response.json?.data as {
        status: string;
        clusters: Array<{ members: Array<{ submissionId: string; studentName: string }>; edges: unknown[] }>;
      };
      const request = engine.requestIntegrityClusters.mock.calls[0][0] as {
        tenantId: string;
        members: Array<{ key: string; documentIds: string[] }>;
      };

      expect(response.status).toBe(200);
      expect(request.tenantId).toBe(enterprise.orgId);
      expect(request.members.map((member) => member.key).sort()).toEqual(
        [enterprise.submissionId, enterprise.secondSubmissionId].sort()
      );
      expect(data.status).toBe('ok');
      expect(data.clusters).toHaveLength(1);
      expect(data.clusters[0].members.map((member) => member.submissionId).sort()).toEqual(
        [enterprise.submissionId, enterprise.secondSubmissionId].sort()
      );
      expect(data.clusters[0].members.some((member) => member.studentName === 'ent-student')).toBe(true);
      expect(data.clusters[0].edges).toHaveLength(1);
    });

    it('rejects students and admins of another organization', async () => {
      const asStudent = await call('GET', clustersPath(enterprise), { headers: sessionFor(enterprise.studentId) });
      const asOtherAdmin = await call('GET', clustersPath(enterprise), {
        headers: sessionFor(otherEnterprise.adminId, { [otherEnterprise.orgId]: ROLE.ADMIN })
      });

      expect(asStudent.status).toBe(403);
      expect(asOtherAdmin.status).toBe(403);
      expect(engine.requestIntegrityClusters).not.toHaveBeenCalled();
    });

    it('does not call the engine for an organization without Enterprise', async () => {
      const response = await call('GET', clustersPath(basic), { headers: sessionFor(basic.adminId) });

      expect(response.status).toBe(200);
      expect((response.json?.data as { status: string }).status).toBe('not_entitled');
      expect(engine.requestIntegrityClusters).not.toHaveBeenCalled();
    });
  });
});
