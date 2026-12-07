import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

type Row = Record<string, any>;

const store = vi.hoisted(() => ({
  jobs: new Map<string, Row>(),
  sources: new Map<string, Row>(),
  pages: [] as Row[],
  courses: new Map<string, Row>(),
  results: new Map<string, Row>(),
  enqueued: [] as Array<{ stage: string; payload: Row }>,
  emails: [] as Array<{ message: Row; options: Row }>,
  nextId: 0
}));

const id = () => `00000000-0000-4000-8000-${String(++store.nextId).padStart(12, '0')}`;

vi.mock('@cio/db/queries/course-build', () => ({
  createCourseBuildJob: vi.fn(async (values: Row) => {
    const job = {
      id: id(),
      status: 'PENDING',
      stage: 'queued',
      costUsd: 0,
      reservedUsd: 0,
      reservedUsdByHolder: {},
      costByRole: {},
      secondsByStage: {},
      ...values
    };
    store.jobs.set(job.id, job);
    return job;
  }),
  getCourseBuildJobById: vi.fn(async (jobId: string) => store.jobs.get(jobId) ?? null),
  withCourseBuildStartLock: vi.fn(async (_organizationId: string, work: (tx: unknown) => Promise<unknown>) =>
    work(undefined)
  ),
  withRunningCourseBuildJob: vi.fn(async (jobId: string, work: (tx: unknown, job: Row) => Promise<unknown>) => {
    const job = store.jobs.get(jobId);
    return job?.status === 'RUNNING' ? work(undefined, job) : null;
  }),
  hasActiveCourseBuildJob: vi.fn(async (organizationId: string) =>
    [...store.jobs.values()].some(
      (job) => job.organizationId === organizationId && ['PENDING', 'RUNNING'].includes(job.status)
    )
  ),
  updateCourseBuildJob: vi.fn(async (jobId: string, patch: Row) => Object.assign(store.jobs.get(jobId)!, patch)),
  getCourseBuildMainPageLocale: vi.fn(async () => stages.siteLocale),
  claimCourseBuildJob: vi.fn(async (jobId: string) => {
    const job = store.jobs.get(jobId);
    if (job?.status !== 'PENDING') return null;
    Object.assign(job, { status: 'RUNNING', stage: 'discover' });
    return job;
  }),
  updateRunningCourseBuildJob: vi.fn(async (jobId: string, patch: Row) => {
    const job = store.jobs.get(jobId);
    if (job?.status !== 'RUNNING') return null;
    return Object.assign(job, patch);
  }),
  addCourseBuildJobCost: vi.fn(async () => undefined),
  reserveCourseBuildBudget: vi.fn(async () => 'reserved'),
  holdCourseBuildBudget: vi.fn(
    async (jobId: string, holder: string, amountUsd: number, fits: (job: Row, tx: unknown) => Promise<boolean>) => {
      const job = store.jobs.get(jobId);
      if (job?.status !== 'RUNNING' || !(await fits(job, undefined))) return false;
      job.reservedUsd = (job.reservedUsd ?? 0) + amountUsd;
      job.reservedUsdByHolder = {
        ...job.reservedUsdByHolder,
        [holder]: (job.reservedUsdByHolder?.[holder] ?? 0) + amountUsd
      };

      return true;
    }
  ),
  releaseCourseBuildHold: vi.fn(async (jobId: string, holder: string, amountUsd: number) => {
    const job = store.jobs.get(jobId);
    if (!job) return;
    const held = job.reservedUsdByHolder?.[holder] ?? 0;
    job.reservedUsd = Math.max(0, (job.reservedUsd ?? 0) - Math.min(amountUsd, held));
    const holders = { ...job.reservedUsdByHolder };
    if (held > amountUsd) holders[holder] = held - amountUsd;
    else delete holders[holder];
    job.reservedUsdByHolder = holders;
  }),
  settleCourseBuildBudget: vi.fn(async () => undefined),
  releaseCourseBuildReservations: vi.fn(async () => undefined),
  touchCourseBuildJob: vi.fn(async () => undefined),
  createCourseBuildSources: vi.fn(async (rows: Row[]) =>
    rows.map((row) => {
      const source = { id: id(), status: 'PENDING', pagesRead: 0, ...row };
      store.sources.set(source.id, source);
      return source;
    })
  ),
  listCourseBuildSources: vi.fn(async (jobId: string) =>
    [...store.sources.values()].filter((source) => source.jobId === jobId)
  ),
  getCourseBuildSourceById: vi.fn(async (sourceId: string) => store.sources.get(sourceId) ?? null),
  updateCourseBuildSource: vi.fn(async (sourceId: string, patch: Row) =>
    Object.assign(store.sources.get(sourceId)!, patch)
  ),
  countUnfinishedCourseBuildSources: vi.fn(
    async (jobId: string) =>
      [...store.sources.values()].filter(
        (source) => source.jobId === jobId && ['PENDING', 'READING'].includes(source.status)
      ).length
  ),
  replaceCourseBuildSourcePages: vi.fn(async (sourceId: string, rows: Row[]) => {
    store.pages = [
      ...store.pages.filter((page) => page.sourceId !== sourceId),
      ...rows.map((row) => ({ id: id(), ...row }))
    ];
  }),
  listCourseBuildPages: vi.fn(async (jobId: string) => store.pages.filter((page) => page.jobId === jobId)),
  setCourseBuildPageCards: vi.fn(async () => undefined),
  createCourseBuildCourses: vi.fn(async (rows: Row[]) =>
    rows.map((row) => {
      const course = { id: id(), status: 'PLANNED', courseId: null, written: null, finished: null, ...row };
      store.courses.set(course.id, course);
      return course;
    })
  ),
  listCourseBuildCourses: vi.fn(async (jobId: string) =>
    [...store.courses.values()].filter((course) => course.jobId === jobId)
  ),
  getCourseBuildCourseById: vi.fn(async (courseId: string) => store.courses.get(courseId) ?? null),
  updateCourseBuildCourse: vi.fn(async (courseId: string, patch: Row) =>
    Object.assign(store.courses.get(courseId)!, patch)
  ),
  incrementCourseBuildSectionsWritten: vi.fn(async () => undefined),
  withCourseBuildResultLock: vi.fn(async (_jobId: string, work: () => Promise<unknown>) => work()),
  cancelCourseBuildJob: vi.fn(async (jobId: string) => {
    const job = store.jobs.get(jobId);
    if (!job || !['PENDING', 'RUNNING'].includes(job.status)) return null;
    const endedStage = job.stage;
    Object.assign(job, { status: 'CANCELED', stage: 'done' });

    return { ...job, endedStage };
  }),
  failPendingCourseBuildJob: vi.fn(async (jobId: string, error: Row) => {
    const job = store.jobs.get(jobId);
    if (job?.status !== 'PENDING') return null;

    return Object.assign(job, { status: 'FAILED', stage: 'done', error });
  }),
  upsertCourseBuildResult: vi.fn(async (row: Row) => {
    store.results.set(row.jobId, row);
    return row;
  }),
  getCourseBuildResultByJobId: vi.fn(async (jobId: string) => store.results.get(jobId) ?? null),
  getCourseBuildStarterMode: vi.fn(async () => null),
  listCourseImportDraftWarnings: vi.fn(async () => ({})),
  claimCourseBuildPageTheme: vi.fn(async (jobId: string, staleBefore: string) => {
    const job = store.jobs.get(jobId);
    const free = !job?.pageTheme || (job.pageTheme.state === 'designing' && job.pageTheme.since < staleBefore);
    if (job?.status !== 'RUNNING' || !free) return false;
    job.pageTheme = { state: 'designing', since: new Date().toISOString() };
    return true;
  }),
  setCourseBuildPageTheme: vi.fn(async (jobId: string, pageTheme: Row) => {
    store.jobs.get(jobId)!.pageTheme = pageTheme;
  }),
  setCourseBuildPageThemeIfUnset: vi.fn(async (jobId: string, pageTheme: Row) => {
    const job = store.jobs.get(jobId);
    if (!job) return null;
    if (!job.pageTheme) job.pageTheme = pageTheme;

    return job.pageTheme;
  }),
  findOrganizationPageTheme: vi.fn(async (organizationId: string, contractVersion: number, tokensHash: string) => {
    const job = [...store.jobs.values()]
      .reverse()
      .find(
        (row) =>
          row.organizationId === organizationId &&
          row.pageTheme?.state === 'ready' &&
          row.pageTheme.theme.tokensHash === tokensHash &&
          row.pageTheme.theme.contractVersion === contractVersion
      );
    return job ? { jobId: job.id, pageTheme: job.pageTheme } : null;
  })
}));

vi.mock('@cio/jobs', () => ({
  enqueueCourseBuildStage: vi.fn(async (stage: string, payload: Row) => {
    store.enqueued.push({ stage, payload });
  }),
  enqueueEmailSend: vi.fn(async (message: Row, options: Row) => {
    store.emails.push({ message, options });
  })
}));

vi.mock('@cio/db/queries/auth', () => ({
  getProfileById: vi.fn(async () => ({ id: 'profile-1', email: 'admin@acme.com' }))
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: vi.fn(async () => ({ id: 'org-1', name: 'Acme' }))
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  recordTokenUsage: vi.fn(async () => undefined),
  getTokenBalance: vi.fn(async () => ({ remaining: 1_000_000 })),
  recordFlatCostUnits: vi.fn(async () => undefined)
}));

const supadata = vi.hoisted(() => ({ fetchNativeCaptions: vi.fn() }));

vi.mock('@cio/db/queries/youtube-caption', () => ({
  getYoutubeCaption: vi.fn(async () => null),
  getActiveNegativeYoutubeCaption: vi.fn(async () => null),
  upsertYoutubeCaption: vi.fn(async () => undefined)
}));
vi.mock('@cio/core/services/youtube-captions/policy', () => ({
  CAPTION_FETCH_COST_UNITS: 6_000,
  CAPTION_FETCH_MODEL_LABEL: 'supadata-youtube-captions',
  canOrgFetchYoutubeCaptions: vi.fn(async () => true),
  isSelfHostedInstance: () => false
}));
vi.mock('@cio/core/services/youtube-captions/supadata-adapter', () => ({
  SupadataAdapter: class {
    fetchNativeCaptions = supadata.fetchNativeCaptions;
  }
}));

const deleted = vi.hoisted(() => ({ courseIds: [] as string[], organizationIds: [] as string[] }));

vi.mock('@cio/core/services/course/course', () => ({
  deleteCourse: vi.fn(async (courseId: string) => {
    deleted.courseIds.push(courseId);
  })
}));

const outline = vi.hoisted(() => ({
  fail: false,
  failAfterCreate: null as null | (() => void),
  drafts: [] as Array<Record<string, any>>
}));

vi.mock('@cio/core/services/course-builder/publish', () => ({
  discardBuiltCourse: vi.fn(async (organizationId: string, courseId: string) => {
    deleted.organizationIds.push(organizationId);
    deleted.courseIds.push(courseId);
  }),
  publishImportDraft: vi.fn(async (input: Record<string, any>) => {
    if (outline.fail) throw new Error('publish failed');

    outline.drafts.push(input.draft);
    await input.onCourseCreated?.('course-outline');
    if (outline.failAfterCreate) {
      outline.failAfterCreate();
      throw new Error('import failed');
    }

    return { courseId: 'course-outline', courseImportDraftId: 'draft-outline' };
  }),
  publishPackageCourse: vi.fn(async (input: Record<string, any>) => {
    await input.onCourseCreated?.('course-1');
    stages.duringPublish?.();

    return {
      courseId: 'course-1',
      courseImportDraftId: 'draft-1',
      sections: 1,
      lessons: 1,
      exercises: 0,
      warnings: []
    };
  })
}));

const builder = vi.hoisted(() => ({
  cardSource: vi.fn(async (..._args: unknown[]) => ({ cards: new Map() }))
}));

const stages = vi.hoisted(() => ({
  gatePassed: true,
  assetsCostUsd: 1,
  workOrdersCostUsd: 1,
  refused: false,
  siteTitle: 'Acme',
  siteLocale: null as string | null,
  duringRead: null as null | ((input: Record<string, any>) => Promise<void>),
  duringPlan: null as null | (() => void),
  duringWrite: null as null | ((input: Record<string, any>) => Promise<void> | void),
  duringPublish: null as null | (() => void),
  withPage: false
}));

const themes = vi.hoisted(() => ({
  design: vi.fn()
}));

vi.mock('@cio/core/services/course-builder/html-pages', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  designPageTheme: themes.design
}));

vi.mock('@cio/course-builder', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  const source = (kind: string, url: string) => ({ kind, url, evidence: 'linked-from-site', access: 'open' });

  return {
    ...original,
    discoverSources: vi.fn(async () => ({
      inputUrl: 'https://acme.com/',
      siteUrl: 'https://acme.com/',
      brandDomain: 'acme.com',
      siteTitle: stages.siteTitle,
      sources: stages.refused
        ? []
        : [source('product-site', 'https://acme.com/'), source('help-center', 'https://help.acme.com/')],
      needsConfirmation: [],
      skipped: stages.refused ? [{ url: 'https://acme.com/', foundVia: 'input', reason: 'ai-input-disallowed' }] : [],
      youtubeChannels: []
    })),
    readStage: vi.fn(async (input: Row) => {
      await stages.duringRead?.(input);
      const source = input.source;

      return {
        source,
        outcome: 'read',
        pages: [{ id: `${source.url}page`, url: `${source.url}page`, title: 'Page' }],
        media: {},
        completeness: { declared: 1, declaredBy: 'sitemap', read: 1, ratio: 1, status: 'complete' },
        readAt: '2026-11-20T00:00:00.000Z'
      };
    }),
    prepareCorpus: vi.fn(() => ({
      corpus: { locale: 'en', pages: [], excluded: {} },
      gate: stages.gatePassed
        ? { passed: true, teachablePages: 10, words: 5000, reason: 'enough-material' }
        : { passed: false, teachablePages: 1, words: 100, reason: 'too-few-pages' },
      productPages: []
    })),
    understandStage: vi.fn(async () => ({ cards: [], cardFailures: [], glossary: [], aliasConflicts: [] })),
    planStage: vi.fn(async () => {
      stages.duringPlan?.();

      return {
        courseList: { courses: [], coverage: { used: [], excluded: [], unplaced: [] }, issues: [] },
        plans: [
          {
            title: 'Work orders',
            sections: [
              { lessons: [{ key: 'l1', title: 'Lesson', sources: [] }] },
              { lessons: [{ key: 'l2', title: 'Lesson', sources: [] }] }
            ],
            course: { key: 'c1', pageIds: [] }
          },
          {
            title: 'Assets',
            sections: [{ lessons: [{ key: 'l3', title: 'Lesson', sources: [] }] }],
            course: { key: 'c2', pageIds: [] }
          }
        ]
      };
    }),
    writeStage: vi.fn(async (_caller: unknown, input: Record<string, any>) => {
      await stages.duringWrite?.(input);

      return { course: { key: 'c1' }, gaps: [], issues: [], stats: {} };
    }),
    finishStage: vi.fn(async () => ({
      course: { key: 'c1', title: 'Work orders' },
      valid: true,
      check: { claims: 0, issuesByKind: {}, unchecked: 0 },
      gaps: [],
      removedItems: []
    })),
    courseCostEstimateUsd: vi.fn((plan: { title: string }) =>
      plan.title === 'Assets' ? stages.assetsCostUsd : stages.workOrdersCostUsd
    ),
    cardSource: builder.cardSource,
    packageLabels: vi.fn(async () => original.ENGLISH_PACKAGE_LABELS),
    buildReport: vi.fn(() => ({ sources: [] })),
    coursePackage: vi.fn(() => ({
      courses: stages.withPage
        ? [
            {
              key: 'c1',
              sections: [
                {
                  lessons: [{ blocks: [{ type: 'block', blockType: 'html', input: { kind: 'recap' }, citations: [] }] }]
                }
              ]
            }
          ]
        : []
    }))
  };
});

vi.mock('@cio/core/services/course-builder/read-media', () => ({
  extractPdfText: vi.fn(),
  captionsProviderFor: vi.fn((_budget: unknown, languages: unknown) => languages)
}));

import {
  addCourseBuildJobCost,
  getCourseBuildJobById,
  updateCourseBuildCourse,
  upsertCourseBuildResult,
  releaseCourseBuildReservations,
  reserveCourseBuildBudget,
  settleCourseBuildBudget,
  touchCourseBuildJob
} from '@cio/db/queries/course-build';
import { enqueueCourseBuildStage } from '@cio/jobs';
import { publishPackageCourse } from '@cio/core/services/course-builder/publish';
import {
  basisOfPlan,
  failCourseBuild,
  failCourseBuildCourse,
  failCourseBuildRead,
  runCourseBuildDiscover,
  runCourseBuildExport,
  runCourseBuildFinish,
  runCourseBuildPlan,
  runCourseBuildRead,
  runCourseBuildUnderstand,
  runCourseBuildWrite,
  startCourseBuild,
  withCourseBuildStage,
  type CourseBuildHost
} from '@cio/core/services/course-builder/build';
import { captionsProviderFor } from '@cio/core/services/course-builder/read-media';
import {
  DEFAULT_PAGE_THEME,
  PAGE_CONTRACT_VERSION,
  pageTokensHash
} from '@cio/core/services/course-builder/html-pages';
import { getTokenBalance, recordFlatCostUnits } from '@cio/core/services/agent/usage';
import { upsertYoutubeCaption } from '@cio/db/queries/youtube-caption';
import { fetchAndCacheYoutubeCaptions } from '@cio/core/services/youtube-captions/index';
import { canOrgFetchYoutubeCaptions } from '@cio/core/services/youtube-captions/policy';

const host = { apiKey: 'unused', fetcher: {} } as unknown as CourseBuildHost;
const ORG = '00000000-0000-4000-8000-0000000000aa';
const PROFILE = '00000000-0000-4000-8000-0000000000bb';

async function started(scope: Record<string, unknown> = {}) {
  return startCourseBuild({
    organizationId: ORG,
    profileId: PROFILE,
    scope: {
      websiteUrl: 'https://acme.com/',
      locale: 'en',
      answers: { firstOutcome: 'onboard-customers', jobRole: 'x', companySize: '1-10', learningMethod: 'x' },
      ...scope
    }
  });
}

async function plannedBuild() {
  const job = await started();
  await runCourseBuildDiscover(job.id, host);
  await runCourseBuildUnderstand(job.id, host);
  await runCourseBuildPlan(job.id, host);

  return job;
}

function reap(jobId: string) {
  store.jobs.get(jobId)!.status = 'FAILED';
}

const enqueuedStages = () => store.enqueued.map((entry) => entry.stage);

beforeEach(() => {
  store.jobs.clear();
  store.sources.clear();
  store.pages = [];
  store.courses.clear();
  store.results.clear();
  store.enqueued = [];
  store.emails = [];
  stages.gatePassed = true;
  stages.refused = false;
  stages.assetsCostUsd = 1;
  stages.workOrdersCostUsd = 1;
  stages.siteTitle = 'Acme';
  stages.siteLocale = null;
  stages.duringRead = null;
  stages.duringPlan = null;
  stages.duringWrite = null;
  stages.duringPublish = null;
  stages.withPage = false;
  themes.design.mockReset();
  themes.design.mockImplementation(async (_client: unknown, tokens: Row) => ({
    theme: {
      contractVersion: PAGE_CONTRACT_VERSION,
      tokensHash: pageTokensHash(tokens as never),
      css: '.cio-page{color:#111}',
      heights: {},
      model: 'claude-haiku-5-5',
      attempts: 1
    },
    attempts: [{ problems: [], harnessed: true }],
    last: '.cio-page{color:#111}'
  }));
  deleted.courseIds = [];
  deleted.organizationIds = [];
  outline.fail = false;
  outline.failAfterCreate = null;
  outline.drafts = [];
});

describe('course build orchestration', () => {
  it('stores the scope with its defaults and enqueues discovery', async () => {
    const job = await started();

    expect(job.scope).toMatchObject({ courseCount: 4, maxPagesPerSource: 300, budgetUsd: 2.5 });
    expect(store.enqueued).toEqual([{ stage: 'discover', payload: { jobId: job.id, organizationId: ORG } }]);
  });

  it('reads each discovered source and moves on only once every source has settled', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    const reads = store.enqueued.filter((entry) => entry.stage === 'read');
    expect(reads).toHaveLength(2);

    await runCourseBuildRead(job.id, reads[0].payload.sourceId, host);
    expect(enqueuedStages()).not.toContain('understand');

    await failCourseBuildRead(job.id, reads[1].payload.sourceId, new Error('blocked'));
    expect(enqueuedStages()).toContain('understand');
    expect(store.sources.get(reads[1].payload.sourceId)).toMatchObject({ status: 'FAILED' });
    expect(store.pages).toHaveLength(1);
  });

  it('falls back to one outline course when the gate stops, before any paid stage', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    stages.gatePassed = false;

    await runCourseBuildUnderstand(job.id, host);

    expect(store.jobs.get(job.id)).toMatchObject({
      status: 'COMPLETED',
      stage: 'done',
      gate: { passed: false, reason: 'too-few-pages' }
    });
    expect(enqueuedStages()).not.toContain('plan');
    const [row] = [...store.courses.values()];
    expect(row).toMatchObject({
      status: 'READY',
      courseId: 'course-outline',
      plan: { basis: 'outline', reason: 'empty' }
    });
    expect(outline.drafts[0].course).toMatchObject({ title: 'Getting started with Acme' });
    expect(outline.drafts[0].course.description).toBe('Draft outline: add your content.');
    expect(store.emails).toEqual([]);
  });

  it("describes the outline with the homepage's title when the homepage could be read", async () => {
    stages.siteTitle = 'Acme | Work orders for field teams';
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    stages.gatePassed = false;

    await runCourseBuildUnderstand(job.id, host);

    expect(outline.drafts[0].course.description).toBe(
      'Draft outline: add your content. Acme | Work orders for field teams'
    );
  });

  it('never quotes the homepage of a site that refuses AI input', async () => {
    stages.refused = true;
    stages.siteTitle = 'Acme | Work orders for field teams';
    const job = await started();

    await runCourseBuildDiscover(job.id, host);

    expect(outline.drafts[0].course.description).toBe('Draft outline: add your content.');
  });

  it('falls back to an outline when the site refuses AI input, and records that reason', async () => {
    stages.refused = true;
    const job = await started();

    await runCourseBuildDiscover(job.id, host);

    expect(store.jobs.get(job.id)).toMatchObject({
      status: 'COMPLETED',
      gate: { passed: false, reason: 'refuses-ai-input' }
    });
    expect([...store.courses.values()][0].plan).toMatchObject({ basis: 'outline', reason: 'refuses-ai-input' });
    expect(enqueuedStages()).not.toContain('read');
  });

  it('ends with nothing to build when the outline cannot be created', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    stages.gatePassed = false;
    outline.fail = true;

    await runCourseBuildUnderstand(job.id, host);

    expect(store.jobs.get(job.id)).toMatchObject({ status: 'NOTHING_TO_BUILD', stage: 'done' });
  });

  it('plans one row per course, then completes once every course is ready or failed', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    await runCourseBuildPlan(job.id, host);

    const courses = [...store.courses.values()];
    expect(courses.map((course) => [course.title, course.sectionsTotal])).toEqual([
      ['Work orders', 2],
      ['Assets', 1]
    ]);

    const [first, second] = courses;
    await runCourseBuildWrite(job.id, first.id, host);
    await runCourseBuildFinish(job.id, first.id, host);
    await runCourseBuildExport(job.id, first.id, host);
    expect(store.courses.get(first.id)).toMatchObject({ status: 'READY', courseId: 'course-1' });
    expect(store.jobs.get(job.id)?.status).toBe('RUNNING');

    expect(store.emails).toEqual([]);

    await failCourseBuildCourse(job.id, second.id, new Error('budget spent'));
    await failCourseBuildCourse(job.id, second.id, new Error('budget spent'));
    expect(store.jobs.get(job.id)).toMatchObject({ status: 'COMPLETED', stage: 'done' });
    expect(store.emails).toHaveLength(1);
    expect(store.emails[0].message).toMatchObject({
      template: 'courseBuildReady',
      to: 'admin@acme.com',
      fields: { orgName: 'Acme', sourceSite: 'acme.com', courses: [{ title: 'Work orders' }] }
    });
    expect(store.emails[0].options).toEqual({ idempotencyKey: `course-build-ready:${job.id}` });
  });

  it('sets aside a planned course the remaining budget could not finish, before writing anything', async () => {
    stages.assetsCostUsd = 1_000;
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    await runCourseBuildPlan(job.id, host);
    stages.assetsCostUsd = 1;

    expect([...store.courses.values()].map((course) => course.title)).toEqual(['Work orders']);
    expect(store.jobs.get(job.id)?.courseList).toMatchObject({ droppedForBudget: ['Assets'] });
  });

  it('fails the build when no course could be created', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    await runCourseBuildPlan(job.id, host);

    for (const course of store.courses.values()) await failCourseBuildCourse(job.id, course.id, new Error('refused'));

    expect(store.jobs.get(job.id)).toMatchObject({ status: 'FAILED', error: { message: 'No course could be built' } });
    expect(store.emails).toEqual([]);
  });

  it('does nothing for a build that is no longer running', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    store.jobs.get(job.id)!.status = 'CANCELED';

    await runCourseBuildUnderstand(job.id, host);
    await runCourseBuildPlan(job.id, host);

    expect(store.courses.size).toBe(0);
    expect(store.jobs.get(job.id)?.status).toBe('CANCELED');
  });

  it('refuses to start a second build of the organisation while one is pending or running', async () => {
    await started();

    await expect(started()).rejects.toMatchObject({ statusCode: 409 });
    expect(store.jobs.size).toBe(1);
    expect(enqueuedStages()).toEqual(['discover']);
  });

  it("records nothing when the caller's check refuses the start", async () => {
    const check = vi.fn(async () => {
      throw new Error('capped');
    });

    await expect(
      startCourseBuild(
        {
          organizationId: ORG,
          profileId: PROFILE,
          scope: {
            websiteUrl: 'https://acme.com/',
            locale: 'en',
            answers: { firstOutcome: 'x', jobRole: 'x', companySize: 'x', learningMethod: 'x' }
          }
        },
        { check }
      )
    ).rejects.toThrow('capped');
    expect(check).toHaveBeenCalledOnce();
    expect(store.jobs.size).toBe(0);
    expect(store.enqueued).toEqual([]);
  });

  it('fails the build at once when its first stage cannot be queued', async () => {
    vi.mocked(enqueueCourseBuildStage).mockRejectedValueOnce(new Error('redis down'));

    await expect(started()).rejects.toThrow('redis down');
    expect([...store.jobs.values()][0]).toMatchObject({ status: 'FAILED', stage: 'done' });
  });

  it('still writes the first planned course when its estimate alone exceeds the budget, and sets the rest aside', async () => {
    stages.workOrdersCostUsd = 1_000;
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    await runCourseBuildPlan(job.id, host);

    expect(store.jobs.get(job.id)).toMatchObject({ status: 'RUNNING', courseList: { droppedForBudget: ['Assets'] } });
    expect([...store.courses.values()].map((course) => course.title)).toEqual(['Work orders']);
    expect(enqueuedStages()).toContain('write');
    expect(outline.drafts).toEqual([]);
  });

  it("asks video captions in the language of the site's pages, then the scope's", async () => {
    stages.siteLocale = 'fr';
    let languages: string[] = [];
    stages.duringRead = async (input) => {
      languages = await input.captionsFor();
    };
    const job = await started();
    await runCourseBuildDiscover(job.id, host);

    await runCourseBuildRead(job.id, store.enqueued[1].payload.sourceId, host);

    expect(languages).toEqual(['fr', 'en']);
  });

  it("cards a source in the corpus language once an earlier source settled it, else by the source's own words", async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    const [first, second] = store.enqueued.filter((entry) => entry.stage === 'read');

    await runCourseBuildRead(job.id, first.payload.sourceId, host);
    await runCourseBuildRead(job.id, second.payload.sourceId, host);

    const options = builder.cardSource.mock.calls.map((call) => call[3]);
    expect(options.at(-2)).toMatchObject({ corpusLocale: undefined });
    expect(options.at(-1)).toMatchObject({ corpusLocale: 'en' });
  });

  it("pays for a source's video captions from the build's budget, held by that source", async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    const sourceId = store.enqueued[1].payload.sourceId;

    await runCourseBuildRead(job.id, sourceId, host);
    const budget = vi.mocked(captionsProviderFor).mock.calls.at(-1)![0];
    vi.mocked(reserveCourseBuildBudget).mockResolvedValueOnce('reserved').mockResolvedValueOnce('wait');

    await expect(budget.reserve(0.01)).resolves.toBe('reserved');
    await expect(budget.reserve(0.01)).resolves.toBe('wait');
    await budget.settle(0.01, 0.01);

    expect(reserveCourseBuildBudget).toHaveBeenCalledWith(job.id, `source:${sourceId}`, 0.01, 2.5);
    expect(settleCourseBuildBudget).toHaveBeenCalledWith(job.id, `source:${sourceId}`, 0.01, 0.01);
  });

  it('aborts the cards of a source still carding once the last read fails the gate, and cards no more', async () => {
    vi.useFakeTimers();
    try {
      const job = await started();
      await runCourseBuildDiscover(job.id, host);
      const [first, second] = store.enqueued.filter((entry) => entry.stage === 'read');
      let cardSignal: AbortSignal | undefined;
      let finishCards: () => void = () => undefined;
      builder.cardSource.mockImplementationOnce(async (...args: unknown[]) => {
        cardSignal = (args[3] as { signal: AbortSignal }).signal;
        await new Promise<void>((resolve) => (finishCards = resolve));

        return { cards: new Map() };
      });
      const firstRead = runCourseBuildRead(job.id, first.payload.sourceId, host);
      await vi.advanceTimersByTimeAsync(0);
      expect(cardSignal?.aborted).toBe(false);
      const cardRuns = builder.cardSource.mock.calls.length;
      stages.gatePassed = false;

      await runCourseBuildRead(job.id, second.payload.sourceId, host);
      await vi.advanceTimersByTimeAsync(2_000);

      expect(store.jobs.get(job.id)?.gate).toMatchObject({ passed: false });
      expect(cardSignal?.aborted).toBe(true);
      expect(builder.cardSource.mock.calls).toHaveLength(cardRuns);
      finishCards();
      await firstRead;
      expect(enqueuedStages()).toContain('understand');
    } finally {
      vi.useRealTimers();
    }
  });

  it('aborts a read once its build leaves RUNNING', async () => {
    vi.useFakeTimers();
    try {
      let aborted = false;
      const job = await started();
      await runCourseBuildDiscover(job.id, host);
      stages.duringRead = async (input) => {
        expect(input.signal.aborted).toBe(false);
        store.jobs.get(job.id)!.status = 'CANCELED';
        await vi.advanceTimersByTimeAsync(15_000);
        aborted = input.signal.aborted;
      };

      await runCourseBuildRead(job.id, store.enqueued[1].payload.sourceId, host);

      expect(aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a queued stage', () => {
  it('first frees what a crashed attempt of the stage left reserved, then marks the build alive each minute while it runs', async () => {
    vi.useFakeTimers();
    try {
      let finish: () => void = () => undefined;
      const running = withCourseBuildStage(
        { jobId: 'job-1', courseBuildCourseId: 'course-1' },
        () => new Promise<void>((resolve) => (finish = resolve))
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(releaseCourseBuildReservations).toHaveBeenCalledWith('job-1', 'course:course-1');
      vi.mocked(touchCourseBuildJob).mockClear();

      await vi.advanceTimersByTimeAsync(3 * 60_000);
      expect(touchCourseBuildJob).toHaveBeenCalledTimes(3);
      expect(touchCourseBuildJob).toHaveBeenCalledWith('job-1');

      finish();
      await running;
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(touchCourseBuildJob).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops marking the build alive once its stage has hung for 45 minutes', async () => {
    vi.useFakeTimers();
    try {
      void withCourseBuildStage({ jobId: 'job-1' }, () => new Promise<void>(() => undefined));
      await vi.advanceTimersByTimeAsync(0);
      vi.mocked(touchCourseBuildJob).mockClear();

      await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);

      expect(touchCourseBuildJob).toHaveBeenCalledTimes(44);
    } finally {
      vi.useRealTimers();
    }
  });

  it('frees what a read or a course held once it failed for good', async () => {
    const job = await plannedBuild();
    const [row] = [...store.courses.values()];
    const sourceId = store.enqueued.find((entry) => entry.stage === 'read')!.payload.sourceId;
    vi.mocked(releaseCourseBuildReservations).mockClear();

    await failCourseBuildRead(job.id, sourceId, new Error('blocked'));
    await failCourseBuildCourse(job.id, row.id, new Error('refused'));

    expect(releaseCourseBuildReservations).toHaveBeenCalledWith(job.id, `source:${sourceId}`);
    expect(releaseCourseBuildReservations).toHaveBeenCalledWith(job.id, `course:${row.id}`);
  });
});

describe('a stage finishing after the reap writes nothing', () => {
  it('a read stores no pages and does not settle its source', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    const sourceId = store.enqueued[1].payload.sourceId;
    stages.duringRead = async () => reap(job.id);

    await runCourseBuildRead(job.id, sourceId, host);

    expect(store.pages).toEqual([]);
    expect(store.sources.get(sourceId)?.status).not.toBe('READ');
    expect(enqueuedStages()).not.toContain('understand');
  });

  it('a plan stores no course and enqueues no write', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    stages.duringPlan = () => reap(job.id);

    await runCourseBuildPlan(job.id, host);

    expect(store.courses.size).toBe(0);
    expect(store.jobs.get(job.id)?.courseList).toBeUndefined();
    expect(enqueuedStages()).not.toContain('write');
  });

  it('an export deletes the course it just created, with its practice pages, and keeps the status the reap gave the row', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    await runCourseBuildWrite(job.id, first.id, host);
    await runCourseBuildFinish(job.id, first.id, host);
    stages.duringPublish = () => {
      reap(job.id);
      Object.assign(store.courses.get(first.id)!, { status: 'FAILED', error: { code: 'STALLED' } });
    };

    await runCourseBuildExport(job.id, first.id, host);

    expect(store.courses.get(first.id)).toMatchObject({ status: 'FAILED', error: { code: 'STALLED' } });
    expect(deleted.courseIds).toEqual(['course-1']);
    expect(deleted.organizationIds).toEqual([ORG]);
    expect(store.jobs.get(job.id)?.status).toBe('FAILED');
    expect(store.emails).toEqual([]);
  });

  it('a write that ends after the reap leaves the course as the reap left it', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    stages.duringWrite = () => {
      reap(job.id);
      store.courses.get(first.id)!.status = 'FAILED';
    };

    await runCourseBuildWrite(job.id, first.id, host);

    expect(store.courses.get(first.id)?.status).toBe('FAILED');
    expect(enqueuedStages()).not.toContain('finish');
  });
});

describe('basisOfPlan', () => {
  const plan = { course: { kind: 'product', pageIds: ['a', 'b', 'c'] } } as never;
  const corpus = (rungs: Array<[string, number, number]>) =>
    ({
      corpus: { pages: rungs.map(([pageId, rung, wordCount]) => ({ pageId, rung, wordCount })) }
    }) as never;

  it('calls a course documentation only when most of its words are documentation', () => {
    expect(
      basisOfPlan(
        plan,
        corpus([
          ['a', 1, 100],
          ['b', 2, 500],
          ['c', 2, 300]
        ])
      )
    ).toBe('product');
    expect(
      basisOfPlan(
        plan,
        corpus([
          ['a', 1, 900],
          ['b', 2, 500],
          ['x', 2, 5000]
        ])
      )
    ).toBe('documentation');
  });

  it('keeps topic courses as topics', () => {
    expect(basisOfPlan({ course: { kind: 'topic', pageIds: [] } } as never, corpus([]))).toBe('topic');
  });
});

const courseBuilderModule = '@cio/course-builder';
const { discoverSources, finishStage, planStage, readStage, understandStage, writeStage }: Record<string, Mock> =
  await import(courseBuilderModule);
const enqueueMock = vi.mocked(enqueueCourseBuildStage);
const enqueueToStore = enqueueMock.getMockImplementation()!;

function failSecondEnqueue() {
  enqueueMock.mockImplementationOnce(enqueueToStore).mockRejectedValueOnce(new Error('redis down'));
}

const enqueuedIds = (stage: string, key: string) =>
  new Set(store.enqueued.filter((entry) => entry.stage === stage).map((entry) => entry.payload[key]));

async function exported(jobId: string, courseId: string) {
  await runCourseBuildWrite(jobId, courseId, host);
  await runCourseBuildFinish(jobId, courseId, host);
  await runCourseBuildExport(jobId, courseId, host);
}

describe('a retried stage resumes from what its failed attempt stored', () => {
  it('discovery queues the reads its failed attempt did not, without discovering again', async () => {
    const job = await started();
    vi.mocked(discoverSources).mockClear();
    failSecondEnqueue();

    await expect(runCourseBuildDiscover(job.id, host)).rejects.toThrow('redis down');
    await runCourseBuildDiscover(job.id, host);

    expect(discoverSources).toHaveBeenCalledTimes(1);
    expect(store.sources.size).toBe(2);
    expect(enqueuedIds('read', 'sourceId')).toEqual(new Set(store.sources.keys()));
  });

  it('discovery runs again when its failed attempt stored nothing', async () => {
    const job = await started();
    vi.mocked(discoverSources).mockRejectedValueOnce(new Error('dns failed'));

    await expect(runCourseBuildDiscover(job.id, host)).rejects.toThrow('dns failed');
    await runCourseBuildDiscover(job.id, host);

    expect(store.sources.size).toBe(2);
    expect(enqueuedIds('read', 'sourceId').size).toBe(2);
  });

  it('discovery stores no sources for a build canceled while it ran', async () => {
    const job = await started();
    const discover = vi.mocked(discoverSources).getMockImplementation()!;
    vi.mocked(discoverSources).mockImplementationOnce(async (...args: unknown[]) => {
      store.jobs.get(job.id)!.status = 'CANCELED';
      return discover(...args);
    });

    await runCourseBuildDiscover(job.id, host);

    expect(store.sources.size).toBe(0);
    expect(enqueuedStages()).not.toContain('read');
  });

  it('a plan queues the writes of the courses it stored instead of planning again', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    vi.mocked(planStage).mockClear();
    failSecondEnqueue();

    await expect(runCourseBuildPlan(job.id, host)).rejects.toThrow('redis down');
    await runCourseBuildPlan(job.id, host);

    expect(planStage).toHaveBeenCalledTimes(1);
    expect(store.courses.size).toBe(2);
    expect(enqueuedIds('write', 'courseBuildCourseId')).toEqual(new Set(store.courses.keys()));
    expect(store.jobs.get(job.id)?.stage).toBe('write');
  });

  it('an export retried after its course is ready only settles the build', async () => {
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()];
    await exported(job.id, first.id);
    vi.mocked(publishPackageCourse).mockClear();
    stages.duringPublish = () => reap(job.id);

    await runCourseBuildExport(job.id, first.id, host);
    expect(store.jobs.get(job.id)?.status).toBe('RUNNING');

    store.courses.get(second.id)!.status = 'FAILED';
    await runCourseBuildExport(job.id, first.id, host);

    expect(publishPackageCourse).not.toHaveBeenCalled();
    expect(deleted.courseIds).toEqual([]);
    expect(store.courses.get(first.id)).toMatchObject({ status: 'READY', courseId: 'course-1' });
    expect(store.jobs.get(job.id)?.status).toBe('COMPLETED');
  });

  it('a read whose source is already READ only hands the build on, without reading it again', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    const [first, second] = store.enqueued.filter((entry) => entry.stage === 'read');
    await runCourseBuildRead(job.id, first.payload.sourceId, host);
    vi.mocked(readStage).mockClear();
    enqueueMock.mockRejectedValueOnce(new Error('redis down'));

    await expect(runCourseBuildRead(job.id, second.payload.sourceId, host)).rejects.toThrow('redis down');
    expect(store.sources.get(second.payload.sourceId)?.status).toBe('READ');
    const readAt = store.sources.get(second.payload.sourceId)?.readAt;
    await runCourseBuildRead(job.id, second.payload.sourceId, host);

    expect(readStage).toHaveBeenCalledTimes(1);
    expect(store.sources.get(second.payload.sourceId)?.readAt).toBe(readAt);
    expect(enqueuedStages()).toContain('understand');
  });

  it('an understand stage whose understanding is stored only queues the plan', async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    vi.mocked(understandStage).mockClear();
    enqueueMock.mockRejectedValueOnce(new Error('redis down'));

    await expect(runCourseBuildUnderstand(job.id, host)).rejects.toThrow('redis down');
    await runCourseBuildUnderstand(job.id, host);

    expect(understandStage).toHaveBeenCalledTimes(1);
    expect(store.jobs.get(job.id)?.stage).toBe('plan');
    expect(enqueuedStages()).toContain('plan');
  });

  it('a write whose course is already written only queues its finish, without writing again', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    vi.mocked(writeStage).mockClear();
    enqueueMock.mockRejectedValueOnce(new Error('redis down'));

    await expect(runCourseBuildWrite(job.id, first.id, host)).rejects.toThrow('redis down');
    await runCourseBuildWrite(job.id, first.id, host);

    expect(writeStage).toHaveBeenCalledTimes(1);
    expect(store.courses.get(first.id)?.status).toBe('CHECKING');
    expect(enqueuedIds('finish', 'courseBuildCourseId')).toEqual(new Set([first.id]));
  });

  it('a finish whose course is already checked only queues its export, without checking again', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    await runCourseBuildWrite(job.id, first.id, host);
    vi.mocked(finishStage).mockClear();
    enqueueMock.mockRejectedValueOnce(new Error('redis down'));

    await expect(runCourseBuildFinish(job.id, first.id, host)).rejects.toThrow('redis down');
    await runCourseBuildFinish(job.id, first.id, host);

    expect(finishStage).toHaveBeenCalledTimes(1);
    expect(store.courses.get(first.id)?.status).toBe('EXPORTING');
    expect(enqueuedIds('export', 'courseBuildCourseId')).toEqual(new Set([first.id]));
  });
});

describe('lesson visuals', () => {
  it('get no request when the build is at its cap, and the course still finishes', async () => {
    const held: Array<(() => void) | null> = [];
    stages.duringWrite = async (input) => {
      held.push(await input.holdVisuals(0.01));
    };
    const job = await plannedBuild();
    const first = [...store.courses.values()].find((course) => course.jobId === job.id)!;
    const row = store.jobs.get(job.id)!;
    row.costUsd = row.scope.budgetUsd - 0.005;

    await exported(job.id, first.id);

    expect(held).toEqual([null]);
    expect(store.courses.get(first.id)?.status).toBe('READY');
  });

  it('are held together while in flight, so two never spend what only one may', async () => {
    let hold: (costUsd: number) => Promise<(() => void) | null> = async () => null;
    stages.duringWrite = (input) => {
      hold = input.holdVisuals;
    };
    const job = await plannedBuild();
    const first = [...store.courses.values()].find((course) => course.jobId === job.id)!;
    await runCourseBuildWrite(job.id, first.id, host);
    const row = store.jobs.get(job.id)!;
    for (const course of store.courses.values()) {
      if (course.jobId === job.id) course.plan = { ...course.plan, estimateUsd: 0 };
    }
    row.costByRole = {};
    row.reservedUsdByHolder = {};
    row.pageTheme = { state: 'default', reason: 'no-browser' };
    row.costUsd = row.scope.budgetUsd - 0.015;

    const one = await hold(0.01);
    const two = await hold(0.01);
    one?.();
    const three = await hold(0.01);

    expect(one).toBeTypeOf('function');
    expect(two).toBeNull();
    expect(three).toBeTypeOf('function');
  });

  it('are held across write stages, so two stages never take the same money', async () => {
    const holds: Array<(costUsd: number) => Promise<(() => void) | null>> = [];
    stages.duringWrite = (input) => {
      holds.push(input.holdVisuals);
    };
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()].filter((course) => course.jobId === job.id);
    await runCourseBuildWrite(job.id, first.id, host);
    await runCourseBuildWrite(job.id, second.id, host);
    const row = store.jobs.get(job.id)!;
    for (const course of store.courses.values()) {
      if (course.jobId === job.id) course.plan = { ...course.plan, estimateUsd: 0 };
    }
    row.costByRole = {};
    row.reservedUsdByHolder = {};
    row.pageTheme = { state: 'default', reason: 'no-browser' };
    row.costUsd = row.scope.budgetUsd - 0.015;

    const one = await holds[0](0.01);
    const two = await holds[1](0.01);
    one?.();
    const three = await holds[1](0.01);

    expect(one).toBeTypeOf('function');
    expect(two).toBeNull();
    expect(three).toBeTypeOf('function');
  });

  it('keep the estimate of a course that moves on while the budget is read, until its spend shows', async () => {
    let hold: (costUsd: number) => Promise<(() => void) | null> = async () => null;
    stages.duringWrite = (input) => {
      hold = input.holdVisuals;
    };
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()].filter((course) => course.jobId === job.id);
    await runCourseBuildWrite(job.id, first.id, host);
    const row = store.jobs.get(job.id)!;
    for (const course of store.courses.values()) {
      if (course.jobId === job.id) course.plan = { ...course.plan, estimateUsd: 0 };
    }
    first.plan = { ...first.plan, estimateUsd: 0.06 };
    first.status = 'CHECKING';
    second.plan = { ...second.plan, estimateUsd: 0.94 };
    row.costUsd = row.scope.budgetUsd - 1;
    row.costByRole = { 'plan:planner': row.costUsd };
    row.reservedUsdByHolder = {};
    row.pageTheme = { state: 'default', reason: 'no-browser' };
    vi.mocked(getCourseBuildJobById).mockImplementationOnce(async (jobId: string) => {
      const before = structuredClone(store.jobs.get(jobId)!);
      first.status = 'EXPORTING';
      row.costUsd += 0.06;
      row.costByRole = { ...row.costByRole, [`finish:${first.position + 1}:checker`]: 0.06 };

      return before as never;
    });

    expect(await hold(0.01)).toBeNull();
  });
});

describe("the organisation's page theme", () => {
  const verifyPageTheme = vi.fn(async () => ({ ok: true, problems: [], heights: {} }));
  const browserHost = { ...host, verifyPageTheme } as CourseBuildHost;
  const themeOf = () => vi.mocked(publishPackageCourse).mock.calls.at(-1)?.[0].theme;

  async function exportedWith(buildHost: CourseBuildHost, before?: (jobId: string) => void) {
    stages.withPage = true;
    const job = await plannedBuild();
    const first = [...store.courses.values()].find((course) => course.jobId === job.id)!;
    before?.(job.id);
    await runCourseBuildWrite(job.id, first.id, buildHost);
    await runCourseBuildFinish(job.id, first.id, buildHost);
    await runCourseBuildExport(job.id, first.id, buildHost);

    return { job: store.jobs.get(job.id)!, course: store.courses.get(first.id)! };
  }

  beforeEach(() => {
    vi.mocked(publishPackageCourse).mockClear();
  });

  it('is designed once a build has a page, stored on the build and compiled into its pages, with its spend recorded', async () => {
    const { job, course } = await exportedWith(browserHost);

    expect(themes.design).toHaveBeenCalledTimes(1);
    expect(themes.design.mock.calls[0][1]).toEqual({ accent: '#1447e6', productName: 'Acme', summary: 'Acme' });
    expect(job.pageTheme).toMatchObject({ state: 'ready', theme: { css: '.cio-page{color:#111}' } });
    expect(themeOf()).toMatchObject({ css: '.cio-page{color:#111}' });
    expect(course.status).toBe('READY');
    expect(addCourseBuildJobCost).toHaveBeenCalledWith(job.id, 'theme', expect.anything());
  });

  it('starts designing when a course of two or more sections starts writing, so its export only uses it', async () => {
    stages.withPage = true;
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()].filter((course) => course.jobId === job.id);
    const designs = themes.design.mock.calls.length;

    await runCourseBuildWrite(job.id, second.id, browserHost);
    expect(store.jobs.get(job.id)?.pageTheme).toBeUndefined();

    await runCourseBuildWrite(job.id, first.id, browserHost);
    await vi.waitFor(() => expect(store.jobs.get(job.id)?.pageTheme).toMatchObject({ state: 'ready' }));
    expect(themes.design.mock.calls.length).toBe(designs + 1);

    await runCourseBuildFinish(job.id, first.id, browserHost);
    await runCourseBuildExport(job.id, first.id, browserHost);

    expect(themes.design.mock.calls.length).toBe(designs + 1);
    expect(themeOf()).toMatchObject({ css: '.cio-page{color:#111}' });
    expect(addCourseBuildJobCost).toHaveBeenCalledWith(job.id, 'theme', expect.anything());
  });

  it('designs only with what courses still to be written leave of their estimates, never what they spent', async () => {
    const { job } = await exportedWith(browserHost, (jobId) => {
      const row = store.jobs.get(jobId)!;
      for (const course of store.courses.values()) {
        if (course.jobId === jobId) course.plan = { ...course.plan, estimateUsd: 0.6 };
      }
      row.costUsd = row.scope.budgetUsd - 0.62;
      row.costByRole = { 'write:1:writer': 0.6, 'write:2:writer': 0.6 };
      row.reservedUsdByHolder = {};
    });

    expect(job.pageTheme).toMatchObject({ state: 'ready' });
  });

  it('is reused from an earlier build of the organisation with the same contract and brand, at no cost', async () => {
    const first = await exportedWith(browserHost);
    first.job.status = 'COMPLETED';
    themes.design.mockClear();

    const { job } = await exportedWith(browserHost);

    expect(themes.design).not.toHaveBeenCalled();
    expect(job.pageTheme).toMatchObject({ state: 'ready', reusedFrom: first.job.id });
    expect(themeOf()).toMatchObject({ css: '.cio-page{color:#111}' });
  });

  it('is not designed for a build without pages', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    await exported(job.id, first.id);

    expect(themes.design).not.toHaveBeenCalled();
    expect(store.jobs.get(job.id)?.pageTheme).toBeUndefined();
  });

  it('is left to the default theme when the budget has too little left over, never setting a course aside', async () => {
    const { job, course } = await exportedWith(browserHost, (jobId) => {
      const row = store.jobs.get(jobId)!;
      row.costUsd = row.scope.budgetUsd - 1.02;
      row.costByRole = { ...row.costByRole, 'plan:planner': row.costUsd };
    });

    expect(themes.design).not.toHaveBeenCalled();
    expect(job.pageTheme).toEqual({ state: 'default', reason: 'budget' });
    expect(themeOf()).toBe(DEFAULT_PAGE_THEME);
    expect(course.status).toBe('READY');
  });

  it('uses the default theme with no browser, recording why', async () => {
    const { job, course } = await exportedWith(host);

    expect(themes.design).not.toHaveBeenCalled();
    expect(job.pageTheme).toEqual({ state: 'default', reason: 'no-browser' });
    expect(themeOf()).toBe(DEFAULT_PAGE_THEME);
    expect(course.status).toBe('READY');
  });

  it('stops a design when its build stops running, and stores the default theme', async () => {
    let stopped: AbortSignal | undefined;
    themes.design.mockImplementationOnce(
      async (_client: unknown, _tokens: unknown, _verify: unknown, signal?: AbortSignal) => {
        stopped = signal;
        const job = [...store.jobs.values()].at(-1)!;
        job.status = 'CANCELLED';
        await new Promise((resolve) => signal?.addEventListener('abort', resolve, { once: true }));

        return { theme: null, attempts: [], last: null, error: String(signal?.reason) };
      }
    );
    const { job } = await exportedWith(browserHost);

    await vi.waitFor(
      () => expect(store.jobs.get(job.id)?.pageTheme).toMatchObject({ state: 'default', reason: 'error' }),
      {
        timeout: 8_000
      }
    );
    expect(stopped?.aborted).toBe(true);
  }, 15_000);

  it('uses the default theme when no theme passes the harness or designing throws', async () => {
    themes.design.mockResolvedValueOnce({ theme: null, attempts: [{ problems: ['x'], harnessed: true }], last: 'x' });
    const failed = await exportedWith(browserHost);
    failed.job.status = 'COMPLETED';
    expect(failed.job.pageTheme).toEqual({ state: 'default', reason: 'failed', attempts: 1 });
    expect(themeOf()).toBe(DEFAULT_PAGE_THEME);
    expect(failed.course.status).toBe('READY');

    themes.design.mockRejectedValueOnce(new Error('browser gone'));
    const thrown = await exportedWith(browserHost);
    expect(thrown.job.pageTheme).toEqual({ state: 'default', reason: 'error' });
    expect(themeOf()).toBe(DEFAULT_PAGE_THEME);
  });

  it('takes over a claim left by an export that died, first freeing what the theme still reserves', async () => {
    vi.mocked(releaseCourseBuildReservations).mockClear();
    const { job } = await exportedWith(browserHost, (jobId) => {
      const row = store.jobs.get(jobId)!;
      row.pageTheme = { state: 'designing', since: new Date(Date.now() - 11 * 60_000).toISOString() };
      row.reservedUsdByHolder = { theme: 0.03 };
    });
    const released = vi.mocked(releaseCourseBuildReservations).mock.calls.findIndex(([, holder]) => holder === 'theme');

    expect(job.pageTheme).toMatchObject({ state: 'ready' });
    expect(released).toBeGreaterThanOrEqual(0);
    expect(vi.mocked(releaseCourseBuildReservations).mock.invocationCallOrder[released]).toBeLessThan(
      themes.design.mock.invocationCallOrder[0]
    );
  });

  it("waits for another export's theme instead of designing a second one", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const run = exportedWith(browserHost, (jobId) => {
        store.jobs.get(jobId)!.pageTheme = { state: 'designing', since: new Date().toISOString() };
        setTimeout(() => {
          store.jobs.get(jobId)!.pageTheme = {
            state: 'ready',
            theme: {
              ...DEFAULT_PAGE_THEME,
              css: '.cio-page{color:#222}',
              contractVersion: 4,
              tokensHash: 'x',
              model: 'm',
              attempts: 1
            }
          };
        }, 4_000);
      });
      await vi.advanceTimersByTimeAsync(10_000);
      await run;
    } finally {
      vi.useRealTimers();
    }

    expect(themes.design).not.toHaveBeenCalled();
    expect(themeOf()).toMatchObject({ css: '.cio-page{color:#222}' });
  });
});

describe('a course left with unchecked lessons or questions', () => {
  const unchecked = {
    course: { key: 'c1', title: 'Work orders' },
    valid: false,
    check: { claims: 0, issuesByKind: {}, unchecked: 2 },
    gaps: [],
    removedItems: []
  };

  it('fails its finish so the stage is tried again, storing nothing and queueing no export', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    await runCourseBuildWrite(job.id, first.id, host);
    vi.mocked(finishStage).mockResolvedValueOnce(unchecked);

    await expect(runCourseBuildFinish(job.id, first.id, host)).rejects.toThrow(
      'The checks of 2 lessons or questions of "Work orders" failed'
    );
    expect(store.courses.get(first.id)).toMatchObject({ status: 'CHECKING' });
    expect(store.courses.get(first.id)?.finished).toBeFalsy();
    expect(enqueuedStages()).not.toContain('export');

    await runCourseBuildFinish(job.id, first.id, host);
    expect(store.courses.get(first.id)).toMatchObject({ status: 'EXPORTING' });
  });

  it('is failed instead of exported when it was stored finished', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    await runCourseBuildWrite(job.id, first.id, host);
    Object.assign(store.courses.get(first.id)!, { status: 'EXPORTING', finished: unchecked });
    vi.mocked(publishPackageCourse).mockClear();

    await runCourseBuildExport(job.id, first.id, host);

    expect(publishPackageCourse).not.toHaveBeenCalled();
    expect(store.courses.get(first.id)).toMatchObject({
      status: 'FAILED',
      error: { code: 'UNCHECKED_ITEMS', message: expect.stringContaining('so the course is not exported') }
    });
  });
});

describe('a final failure', () => {
  it('keeps the outcome of a course that is ready or was failed by a cancel', async () => {
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()];
    await exported(job.id, first.id);

    await failCourseBuildCourse(job.id, first.id, new Error('late'));
    expect(store.courses.get(first.id)?.status).toBe('READY');

    store.jobs.get(job.id)!.status = 'CANCELED';
    Object.assign(store.courses.get(second.id)!, {
      status: 'FAILED',
      error: { code: 'CANCELED', message: 'canceled' }
    });
    await failCourseBuildCourse(job.id, second.id, new Error('late'));

    expect(store.courses.get(second.id)?.error).toMatchObject({ code: 'CANCELED' });
    expect(store.jobs.get(job.id)?.status).toBe('CANCELED');
  });

  it('deletes the course an export created when that export fails for good, and keeps the ready course', async () => {
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()];
    await exported(job.id, first.id);
    Object.assign(store.courses.get(second.id)!, { status: 'EXPORTING', courseId: 'course-2' });

    await failCourseBuildCourse(job.id, second.id, new Error('import failed'));

    expect(deleted.courseIds).toEqual(['course-2']);
    expect(store.courses.get(second.id)).toMatchObject({ status: 'FAILED', courseId: null });
    expect(store.courses.get(first.id)).toMatchObject({ status: 'READY', courseId: 'course-1' });
    expect(store.jobs.get(job.id)?.status).toBe('COMPLETED');
  });

  it('ends a build whose discovery failed before claiming it', async () => {
    const job = await started();

    await failCourseBuild(job.id, new Error('ANTHROPIC_API_KEY is not set'));

    expect(store.jobs.get(job.id)).toMatchObject({ status: 'FAILED', stage: 'done' });
  });

  it('deletes the created course of every row that is not ready, with its practice pages, and keeps the ready ones', async () => {
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()];
    await exported(job.id, first.id);
    Object.assign(store.courses.get(second.id)!, { status: 'EXPORTING', courseId: 'course-2' });

    await failCourseBuild(job.id, new Error('worker crashed'));

    expect(store.jobs.get(job.id)?.status).toBe('FAILED');
    expect(deleted.courseIds).toEqual(['course-2']);
    expect(deleted.organizationIds).toEqual([ORG]);
  });

  it("keeps a stage's own error when its spend cannot be recorded", async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    vi.mocked(understandStage).mockRejectedValueOnce(new Error('budget exceeded'));
    vi.mocked(addCourseBuildJobCost).mockRejectedValueOnce(new Error('database down'));
    vi.mocked(addCourseBuildJobCost).mockClear();

    await expect(runCourseBuildUnderstand(job.id, host)).rejects.toThrow('budget exceeded');
    expect(addCourseBuildJobCost).toHaveBeenCalledWith(
      job.id,
      'understand',
      expect.objectContaining({ byRole: expect.anything() })
    );
  });
});

describe('an outline whose import fails after its course was created', () => {
  it('deletes the course even when its failure cannot be recorded', async () => {
    stages.gatePassed = false;
    outline.failAfterCreate = () => undefined;
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    vi.mocked(updateCourseBuildCourse)
      .mockImplementationOnce(
        async (courseId: string, patch: Row) => Object.assign(store.courses.get(courseId)!, patch) as never
      )
      .mockRejectedValueOnce(new Error('database down'));

    await runCourseBuildUnderstand(job.id, host);

    expect(deleted.courseIds).toContain('course-outline');
    expect(store.jobs.get(job.id)?.status).toBe('NOTHING_TO_BUILD');
  });

  it('keeps the outcome a cancel gave its row', async () => {
    stages.gatePassed = false;
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    outline.failAfterCreate = () => {
      store.jobs.get(job.id)!.status = 'CANCELED';
      for (const course of store.courses.values()) {
        Object.assign(course, { status: 'FAILED', error: { code: 'CANCELED', message: 'canceled' } });
      }
    };

    await runCourseBuildUnderstand(job.id, host);

    const [row] = [...store.courses.values()];
    expect(row.error).toMatchObject({ code: 'CANCELED' });
    expect(deleted.courseIds).toContain('course-outline');
  });
});

describe('spend that settles after a build ended', () => {
  it("brings the late charge into the build's result, keeping the stage it ended in", async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    const sourceId = store.enqueued.find((entry) => entry.stage === 'read')!.payload.sourceId;
    await runCourseBuildRead(job.id, sourceId, host);
    const budget = vi.mocked(captionsProviderFor).mock.calls.at(-1)![0];
    vi.mocked(upsertCourseBuildResult).mockClear();

    await budget.settle(0.01, 0.01);
    expect(upsertCourseBuildResult).not.toHaveBeenCalled();

    Object.assign(store.jobs.get(job.id)!, { status: 'CANCELED', stage: 'done', costUsd: 0.51 });
    store.results.set(job.id, { jobId: job.id, endedStage: 'read' });
    await budget.settle(0.01, 0.01);

    expect(upsertCourseBuildResult).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: job.id, endedStage: 'read', costUsd: 0.51 }),
      expect.anything()
    );
  });
});

describe('fetchAndCacheYoutubeCaptions', () => {
  const video = { youtubeVideoId: 'abc123', canonicalUrl: 'https://www.youtube.com/watch?v=abc123', apiKey: 'key' };

  beforeEach(() => {
    for (const mock of [getTokenBalance, recordFlatCostUnits, upsertYoutubeCaption, canOrgFetchYoutubeCaptions]) {
      vi.mocked(mock).mockClear();
    }
    vi.mocked(canOrgFetchYoutubeCaptions).mockResolvedValue(true);
    supadata.fetchNativeCaptions.mockReset();
    supadata.fetchNativeCaptions.mockResolvedValue({
      youtubeVideoId: 'abc123',
      language: 'en',
      isGenerated: false,
      text: 'Open Settings.',
      segments: [],
      provider: 'supadata',
      sourceTrackKind: 'manual'
    });
  });

  it("pays a build's captions from its budget, without the plan gate, the balance check or a debit to the org", async () => {
    vi.mocked(canOrgFetchYoutubeCaptions).mockResolvedValue(false);
    const budget = { reserve: vi.fn(async () => 'reserved' as const), settle: vi.fn(async () => undefined) };

    const outcome = await fetchAndCacheYoutubeCaptions({ ...video, billing: { budget } });

    expect(outcome).toMatchObject({ text: 'Open Settings.', providerCalls: 1 });
    expect(budget.reserve).toHaveBeenCalledWith(0.01);
    expect(budget.settle).toHaveBeenCalledWith(0.01, 0.01);
    expect(canOrgFetchYoutubeCaptions).not.toHaveBeenCalled();
    expect(getTokenBalance).not.toHaveBeenCalled();
    expect(recordFlatCostUnits).not.toHaveBeenCalled();
  });

  it('calls no provider and caches nothing when the budget cannot cover the fetch', async () => {
    const budget = { reserve: vi.fn(async () => 'spent' as const), settle: vi.fn(async () => undefined) };

    const outcome = await fetchAndCacheYoutubeCaptions({ ...video, billing: { budget } });

    expect(outcome).toEqual({ unavailable: true, reason: 'budget_exhausted', providerCalls: 0 });
    expect(supadata.fetchNativeCaptions).not.toHaveBeenCalled();
    expect(budget.settle).not.toHaveBeenCalled();
    expect(upsertYoutubeCaption).not.toHaveBeenCalled();
  });

  it('waits for a held caption budget and only then calls the provider', async () => {
    const budget = {
      reserve: vi.fn(async (): Promise<'reserved' | 'wait'> => 'reserved').mockResolvedValueOnce('wait'),
      settle: vi.fn(async () => undefined)
    };

    const outcome = await fetchAndCacheYoutubeCaptions({ ...video, billing: { budget } });

    expect(outcome).toMatchObject({ text: 'Open Settings.', providerCalls: 1 });
    expect(budget.reserve).toHaveBeenCalledTimes(2);
  });

  it('sends no request once the read aborts, and frees a reservation it already made without a charge', async () => {
    const stopped = new AbortController();
    stopped.abort(new Error('read stopped'));
    const untouched = { reserve: vi.fn(async () => 'reserved' as const), settle: vi.fn(async () => undefined) };

    await expect(
      fetchAndCacheYoutubeCaptions({ ...video, billing: { budget: untouched }, signal: stopped.signal })
    ).rejects.toThrow('read stopped');
    expect(untouched.reserve).not.toHaveBeenCalled();

    const stopping = new AbortController();
    const budget = {
      reserve: vi.fn(async () => {
        stopping.abort(new Error('read stopped'));
        return 'reserved' as const;
      }),
      settle: vi.fn(async () => undefined)
    };

    await expect(
      fetchAndCacheYoutubeCaptions({ ...video, billing: { budget }, signal: stopping.signal })
    ).rejects.toThrow('read stopped');
    expect(budget.settle).toHaveBeenCalledWith(0.01, 0);
    expect(supadata.fetchNativeCaptions).not.toHaveBeenCalled();
  });

  it("still gates and debits the organisation's own caption fetches", async () => {
    const billing = { organizationId: 'org-1', userId: 'user-1', courseId: null };
    vi.mocked(canOrgFetchYoutubeCaptions).mockResolvedValueOnce(false);

    expect(await fetchAndCacheYoutubeCaptions({ ...video, billing })).toMatchObject({ reason: 'plan_gated' });

    await fetchAndCacheYoutubeCaptions({ ...video, billing });
    expect(recordFlatCostUnits).toHaveBeenCalledWith(
      'org-1',
      'user-1',
      '00000000-0000-0000-0000-000000000000',
      6_000,
      'supadata-youtube-captions'
    );
  });
});
