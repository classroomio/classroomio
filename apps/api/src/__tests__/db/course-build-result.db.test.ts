import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const resultWrites = vi.hoisted(() => ({ fail: false }));

vi.mock('@cio/db/queries/course-build', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/db/queries/course-build')>();

  return {
    ...original,
    upsertCourseBuildResult: async (...args: Parameters<typeof original.upsertCourseBuildResult>) => {
      if (resultWrites.fail) throw new Error('Failed to record course build result');

      return original.upsertCourseBuildResult(...args);
    }
  };
});

import {
  reapStalledCourseBuilds,
  recordCourseBuildResult,
  refreshEndedCourseBuildResult
} from '@cio/core/services/course-builder/result';
import { db } from '@cio/db/drizzle';
import {
  addCourseBuildJobCost,
  cancelCourseBuildJob,
  createCourseBuildCourses,
  createCourseBuildJob,
  createCourseBuildSources,
  getCourseBuildJobById,
  getCourseBuildResultByJobId,
  settleCourseBuildBudget,
  replaceCourseBuildSourcePages
} from '@cio/db/queries/course-build';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const scope = {
  websiteUrl: 'https://acme.com/',
  locale: 'en',
  answers: { firstOutcome: 'Onboard faster', jobRole: 'Ops lead', companySize: '20-50', learningMethod: 'Short' },
  courseCount: 2,
  maxPagesPerSource: 300,
  productSitePages: 25,
  budgetUsd: 2.5
};

const ordersText =
  'Open Work orders and pick New. Enter the customer, the site and the work to be done, then save the order. ' +
  'The order starts in the draft state until a dispatcher assigns it to a technician. Technicians see assigned ' +
  'work orders in their own queue and mark them complete when the job is done.';

const question = {
  type: 'single',
  prompt: 'Where do pinned charts live?',
  points: 1,
  options: [
    { label: 'The dashboard', correct: true },
    { label: 'The audit log', correct: false },
    { label: 'The settings page', correct: false }
  ],
  supportBlockIds: ['a1b2c3d4-2'],
  bloom: 'remember'
};

const packageCourse = {
  key: 'work-orders',
  title: 'Work orders',
  description: 'Create and assign work orders.',
  audience: 'Operations managers',
  outcomes: ['Create a work order'],
  sections: [
    {
      key: 'create',
      title: 'Create work orders',
      lessons: [
        {
          key: 'create-1',
          title: 'Create a work order',
          sourceUrls: ['https://help.acme.com/orders'],
          blocks: [
            {
              type: 'text',
              html: '<p>Open Work orders and pick New.</p>',
              citations: [
                {
                  pageUrl: 'https://help.acme.com/orders',
                  blockIds: ['a1b2c3d4-2'],
                  contentHash: 'a1b2c3d4',
                  fetchedAt: '2026-11-27T09:50:00.000Z'
                }
              ]
            }
          ]
        }
      ],
      check: [question]
    }
  ],
  finalQuiz: [question],
  practiceTasks: []
};

const plan = {
  title: 'Work orders',
  course: { key: 'work-orders', title: 'Work orders', kind: 'product', pageIds: ['p1', 'p2'] },
  sections: [{ lessons: [{}, {}] }, { lessons: [{}] }],
  basis: 'documentation',
  estimateUsd: 1.2,
  sourceChars: 20_000
};

const written = {
  course: packageCourse,
  gaps: [{ topic: 'Bulk edits', detail: 'The pages stop before reassignment.' }],
  issues: [],
  stats: { uncitedParagraphs: 0, skippedMedia: 0, images: 0, videos: 0, droppedQuestions: 0 },
  conformance: {
    lessons: [{ lessonKey: 'create-1', failures: [], stated: {}, statedIn: {}, words: 400 }],
    rewritten: []
  }
};

const finished = {
  course: packageCourse,
  valid: true,
  check: { claims: 12, issuesByKind: { 'unknown-link': 1 }, unchecked: 0 },
  repair: { repaired: [], removed: [], correctedCitations: 1, reported: [], failures: [] },
  merges: [],
  removedItems: [{ kind: 'question', target: 'finalQuiz#2', reason: 'retested the same fact' }],
  gaps: [{ topic: 'Bulk edits', detail: 'The pages stop before reassignment.' }]
};

describe.skipIf(!shouldRun)('course build results (database)', () => {
  let organizationId = '';
  let profileId = '';
  let userId = '';

  async function build(values: Record<string, unknown> = {}) {
    return createCourseBuildJob({ organizationId, profileId, scope, ...values } as never);
  }

  beforeAll(async () => {
    const id = randomUUID();
    const email = `course-build-result-${id}@example.test`;
    await db.insert(schema.user).values({ id, name: 'Builder', email, emailVerified: true });
    userId = id;
    await db.insert(schema.profile).values({ id, fullname: 'Builder', username: `r${id.slice(0, 8)}`, email });
    profileId = id;
    const [organization] = await db
      .insert(schema.organization)
      .values({ name: `course-build-result-${id.slice(0, 8)}` })
      .returning();
    organizationId = organization.id;
  }, 60_000);

  afterAll(async () => {
    if (organizationId) {
      await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    }
    if (profileId) await db.delete(schema.profile).where(eq(schema.profile.id, profileId));
    if (userId) await db.delete(schema.user).where(eq(schema.user.id, userId));
  });

  it('writes one row per build, which a repeat call replaces instead of duplicating', async () => {
    const job = await build({
      status: 'RUNNING',
      stage: 'export',
      gate: { passed: true, teachablePages: 9, words: 5_400, reason: 'enough-material' },
      sourceMap: { needsConfirmation: [{ url: 'https://docs.acme.io/' }], skipped: [] },
      courseList: {
        courses: [],
        coverage: { used: ['p1', 'p2'], excluded: [], unplaced: [] },
        issues: [],
        droppedForBudget: [],
        setAside: [],
        plannedCount: 1
      },
      costUsd: 0.84,
      costByRole: { 'plan:planner': 0.21, 'write:1:writer': 0.63 },
      secondsByStage: { plan: 20, 'write:1': 300 },
      startedAt: new Date(Date.now() - 420_000).toISOString()
    });
    const [source] = await createCourseBuildSources([
      {
        jobId: job.id,
        position: 0,
        kind: 'help-center',
        url: 'https://help.acme.com/',
        source: { kind: 'help-center', url: 'https://help.acme.com/' },
        status: 'READ',
        outcome: 'read',
        completeness: { declared: 12, declaredBy: 'sitemap', read: 12, ratio: 1, status: 'complete' },
        pagesRead: 12
      } as never
    ]);
    await replaceCourseBuildSourcePages(source.id, [
      {
        jobId: job.id,
        sourceId: source.id,
        url: 'https://help.acme.com/orders',
        position: 0,
        page: {
          id: 'help-orders',
          url: 'https://help.acme.com/orders',
          title: 'Work orders',
          kind: 'page',
          summary: null,
          labels: [],
          parentId: null,
          position: 0,
          order: 0,
          depth: 1,
          path: ['Work orders'],
          updatedAt: null,
          locale: 'en',
          content: { format: 'markdown', text: ordersText }
        }
      } as never
    ]);
    await createCourseBuildCourses([
      {
        jobId: job.id,
        position: 0,
        title: 'Work orders',
        status: 'READY',
        plan,
        sectionsTotal: 2,
        written,
        finished
      } as never
    ]);
    await db
      .update(schema.courseBuildJob)
      .set({
        status: 'COMPLETED',
        stage: 'done',
        finishedAt: new Date().toISOString(),
        error: null
      })
      .where(eq(schema.courseBuildJob.id, job.id));

    await recordCourseBuildResult(job.id, 'export');
    const stored = await getCourseBuildResultByJobId(job.id);

    expect(stored).toMatchObject({
      organizationId,
      jobId: job.id,
      status: 'COMPLETED',
      endedStage: 'export',
      gatePassed: true,
      gateReason: 'enough-material',
      siteHost: 'acme.com',
      locale: 'en',
      coursesAsked: 2,
      budgetUsd: 2.5,
      sourcesFound: 1,
      sourcesRead: 1,
      sourcesFailed: 0,
      sourcesHeld: 1,
      pagesRead: 12,
      teachablePages: 9,
      teachableWords: 5_400,
      coursesPlanned: 1,
      coursesReady: 1,
      coursesFailed: 0,
      sections: 1,
      lessons: 1,
      exercises: 2,
      questions: 2,
      costUsd: 0.84,
      learningPackageVersion: '1.0'
    });
    expect(stored?.durationSeconds).toBeGreaterThanOrEqual(419);
    expect(stored?.sources).toEqual([
      {
        kind: 'help-center',
        host: 'help.acme.com',
        outcome: 'read',
        pagesRead: 12,
        pagesDeclared: 12,
        completeness: 'complete'
      }
    ]);
    expect(stored?.pages).toEqual([
      {
        kind: 'help-center',
        host: 'help.acme.com',
        path: '/orders',
        title: 'Work orders',
        words: expect.any(Number),
        blocks: expect.any(Number),
        rung: 1,
        representation: 'markdown',
        teachable: true,
        referenceOnly: false,
        excluded: null
      }
    ]);
    expect(stored?.pagesTruncated).toBe(0);
    expect(stored?.courses?.[0]).toMatchObject({
      position: 0,
      basis: 'documentation',
      estimateUsd: 1.2,
      sourceCharacters: 20_000,
      sourcePages: 2,
      costUsd: 0.63,
      claims: { total: 12, flaggedByKind: { 'unknown-link': 1 } },
      removedItems: 1,
      gaps: 1
    });
    expect(stored?.models?.planner).toMatchObject({ model: 'claude-sonnet-5-5', effort: 'high' });

    await db.update(schema.courseBuildJob).set({ costUsd: 0.9 }).where(eq(schema.courseBuildJob.id, job.id));
    await recordCourseBuildResult(job.id, 'export');

    const rows = await db.select().from(schema.courseBuildResult).where(eq(schema.courseBuildResult.jobId, job.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: stored?.id, costUsd: 0.9 });
  }, 30_000);

  it('accumulates each stage role tokens under `<stage>:<role>`, beside its cost', async () => {
    const job = await build({ status: 'RUNNING', stage: 'write' });

    await addCourseBuildJobCost(job.id, 'write:1', {
      byRole: { writer: 0.4 },
      seconds: 120,
      usageByRole: {
        writer: {
          requests: 4,
          inputTokens: 10_000,
          cacheReadTokens: 2_000,
          cacheWriteTokens: 1_000,
          outputTokens: 6_000
        }
      }
    });
    await addCourseBuildJobCost(job.id, 'write:1', {
      byRole: { writer: 0.15, quiz: 0.05 },
      seconds: 30,
      usageByRole: {
        writer: { requests: 1, inputTokens: 3_000, cacheReadTokens: 0, cacheWriteTokens: 500, outputTokens: 2_000 },
        quiz: { requests: 1, inputTokens: 1_500, cacheReadTokens: 300, cacheWriteTokens: 0, outputTokens: 900 }
      }
    });

    const refreshed = await db
      .select()
      .from(schema.courseBuildJob)
      .where(eq(schema.courseBuildJob.id, job.id))
      .then((rows) => rows[0]);

    expect(refreshed.costByRole).toMatchObject({ 'write:1:writer': 0.55, 'write:1:quiz': 0.05 });
    expect(refreshed.secondsByStage['write:1']).toBe(150);
    expect(refreshed.usageByRole['write:1:writer']).toEqual({
      requests: 5,
      inputTokens: 13_000,
      cacheReadTokens: 2_000,
      cacheWriteTokens: 1_500,
      outputTokens: 8_000
    });
    expect(refreshed.usageByRole['write:1:quiz']).toEqual({
      requests: 1,
      inputTokens: 1_500,
      cacheReadTokens: 300,
      cacheWriteTokens: 0,
      outputTokens: 900
    });

    await recordCourseBuildResult(job.id, 'write');
    const stored = await getCourseBuildResultByJobId(job.id);
    expect(stored?.usageByRole).toEqual(refreshed.usageByRole);
  }, 30_000);

  it('keeps the row when the operational build is pruned, and starts it over from another build', async () => {
    const job = await build({ status: 'RUNNING', stage: 'plan' });
    await db
      .update(schema.courseBuildJob)
      .set({ status: 'COMPLETED', stage: 'done', finishedAt: new Date().toISOString() })
      .where(eq(schema.courseBuildJob.id, job.id));
    await recordCourseBuildResult(job.id, 'plan');

    await db.delete(schema.courseBuildJob).where(eq(schema.courseBuildJob.id, job.id));

    const kept = await db
      .select()
      .from(schema.courseBuildResult)
      .where(eq(schema.courseBuildResult.organizationId, organizationId));
    expect(kept.some((row) => row.jobId === null && row.status === 'COMPLETED')).toBe(true);
  }, 30_000);

  it('records a canceled build with the stage it was canceled in, and a build started from onboarding as such', async () => {
    const job = await build({ status: 'RUNNING', stage: 'write' });
    const [starter] = await db
      .insert(schema.onboardingStarterJob)
      .values({
        organizationId,
        profileId,
        mode: 'website',
        inputHash: randomUUID(),
        input: {
          productName: 'Acme',
          firstOutcome: 'onboard-customers',
          contextMode: 'website',
          websiteUrl: 'https://acme.com/',
          jobRole: 'Ops lead',
          companySize: '20-50',
          learningMethod: 'Short lessons',
          locale: 'en'
        },
        status: 'COMPLETED',
        stage: 'done',
        courseBuildJobId: job.id
      })
      .returning();

    const canceled = await cancelCourseBuildJob(job.id);
    expect(canceled).toMatchObject({ status: 'CANCELED', endedStage: 'write' });
    if (!canceled) throw new Error('The build was not canceled');

    await recordCourseBuildResult(job.id, canceled.endedStage);

    const stored = await getCourseBuildResultByJobId(job.id);
    expect(stored).toMatchObject({ status: 'CANCELED', endedStage: 'write', startedVia: 'onboarding' });
    expect(stored?.errorCode).toBeNull();

    await db.delete(schema.onboardingStarterJob).where(eq(schema.onboardingStarterJob.id, starter.id));
  }, 30_000);

  it('reaps a stalled build and records its result, with the stage it stalled in, in one transaction', async () => {
    const longAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    const staleBefore = new Date(Date.now() - 20 * 60_000).toISOString();
    const stalled = await build({ status: 'RUNNING', stage: 'write', updatedAt: longAgo });
    resultWrites.fail = true;

    await expect(reapStalledCourseBuilds(staleBefore, [])).rejects.toThrow();
    resultWrites.fail = false;
    expect(await getCourseBuildJobById(stalled.id)).toMatchObject({ status: 'RUNNING', stage: 'write' });
    expect(await getCourseBuildResultByJobId(stalled.id)).toBeNull();

    const reaped = await reapStalledCourseBuilds(staleBefore, []);

    expect(reaped).toEqual(expect.arrayContaining([expect.objectContaining({ id: stalled.id, stage: 'write' })]));
    expect(await getCourseBuildResultByJobId(stalled.id)).toMatchObject({
      status: 'FAILED',
      endedStage: 'write',
      errorCode: 'STALLED'
    });
  }, 30_000);

  it('brings spend that settles after a build ended into its result, keeping the stage it ended in', async () => {
    const job = await build({ status: 'RUNNING', stage: 'read' });
    await cancelCourseBuildJob(job.id);
    await recordCourseBuildResult(job.id, 'read');

    await settleCourseBuildBudget(job.id, 'source:late', 0, 0.01);
    await refreshEndedCourseBuildResult(job.id);

    expect(await getCourseBuildResultByJobId(job.id)).toMatchObject({
      status: 'CANCELED',
      endedStage: 'read',
      costUsd: 0.01
    });
  }, 30_000);

  it('writes nothing, and throws nothing, for a build that does not exist', async () => {
    await expect(recordCourseBuildResult(randomUUID(), 'done')).resolves.toBeUndefined();
  });
});
