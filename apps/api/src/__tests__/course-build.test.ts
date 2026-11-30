import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

type Row = Record<string, any>;

const store = vi.hoisted(() => ({
  jobs: new Map<string, Row>(),
  sources: new Map<string, Row>(),
  pages: [] as Row[],
  courses: new Map<string, Row>(),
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
  addCourseBuildJobCost: vi.fn(async (jobId: string, _stage: string, spend: Row) => {
    store.jobs.get(jobId)!.costUsd += spend.costUsd;
  }),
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
  upsertCourseBuildResult: vi.fn(async () => null),
  getCourseBuildStarterMode: vi.fn(async () => null)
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

vi.mock('@cio/core/services/agent/usage', () => ({ recordTokenUsage: vi.fn(async () => undefined) }));

const deleted = vi.hoisted(() => ({ courseIds: [] as string[] }));

vi.mock('@cio/core/services/course/course', () => ({
  deleteCourse: vi.fn(async (courseId: string) => {
    deleted.courseIds.push(courseId);
  })
}));

const outline = vi.hoisted(() => ({ fail: false, drafts: [] as Array<Record<string, any>> }));

vi.mock('@cio/core/services/course-builder/publish', () => ({
  publishImportDraft: vi.fn(async (input: Record<string, any>) => {
    if (outline.fail) throw new Error('publish failed');

    outline.drafts.push(input.draft);
    await input.onCourseCreated?.('course-outline');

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
  affordablePlans: vi.fn(),
  cardSource: vi.fn(async (..._args: unknown[]) => ({ cards: new Map() }))
}));

const stages = vi.hoisted(() => ({
  gatePassed: true,
  assetsCostUsd: 1,
  refused: false,
  siteTitle: 'Acme',
  siteLocale: null as string | null,
  duringRead: null as null | ((input: Record<string, any>) => Promise<void>),
  duringPlan: null as null | (() => void),
  duringWrite: null as null | (() => void),
  duringPublish: null as null | (() => void)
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
    writeStage: vi.fn(async () => {
      stages.duringWrite?.();

      return { course: { key: 'c1' }, gaps: [], issues: [], stats: {} };
    }),
    finishStage: vi.fn(async () => ({ course: { key: 'c1', title: 'Work orders' }, gaps: [], removedItems: [] })),
    affordablePlans: builder.affordablePlans.mockImplementation(original.affordablePlans as never),
    courseCostEstimateUsd: vi.fn((plan: { title: string }) => (plan.title === 'Assets' ? stages.assetsCostUsd : 1)),
    cardSource: builder.cardSource,
    packageLabels: vi.fn(async () => original.ENGLISH_PACKAGE_LABELS),
    buildReport: vi.fn(() => ({ sources: [] })),
    coursePackage: vi.fn(() => ({ courses: [] }))
  };
});

vi.mock('@cio/core/services/course-builder/read-media', () => ({
  extractPdfText: vi.fn(),
  captionsProviderFor: vi.fn((_organizationId: string, _profileId: string, languages: unknown) => languages)
}));

import { addCourseBuildJobCost } from '@cio/db/queries/course-build';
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
  type CourseBuildHost
} from '@cio/core/services/course-builder/build';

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
  store.enqueued = [];
  store.emails = [];
  stages.gatePassed = true;
  stages.refused = false;
  stages.assetsCostUsd = 1;
  stages.siteTitle = 'Acme';
  stages.siteLocale = null;
  stages.duringRead = null;
  stages.duringPlan = null;
  stages.duringWrite = null;
  stages.duringPublish = null;
  deleted.courseIds = [];
  outline.fail = false;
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

  it('fails the build for its budget, not as an empty site, when no planned course is affordable', async () => {
    builder.affordablePlans.mockImplementationOnce((plans: unknown[]) => ({ kept: [], dropped: plans }));
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    await runCourseBuildUnderstand(job.id, host);
    await runCourseBuildPlan(job.id, host);

    expect(store.jobs.get(job.id)).toMatchObject({ status: 'FAILED', error: { code: 'BUDGET_EXHAUSTED' } });
    expect(store.courses.size).toBe(0);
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

  it('an export deletes the course it just created and leaves the row unready', async () => {
    const job = await plannedBuild();
    const [first] = [...store.courses.values()];
    await runCourseBuildWrite(job.id, first.id, host);
    await runCourseBuildFinish(job.id, first.id, host);
    stages.duringPublish = () => reap(job.id);

    await runCourseBuildExport(job.id, first.id, host);

    expect(store.courses.get(first.id)?.status).toBe('EXPORTING');
    expect(deleted.courseIds).toEqual(['course-1']);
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
const { discoverSources, planStage, understandStage }: Record<string, Mock> = await import(courseBuilderModule);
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

  it('ends a build whose discovery failed before claiming it', async () => {
    const job = await started();

    await failCourseBuild(job.id, new Error('ANTHROPIC_API_KEY is not set'));

    expect(store.jobs.get(job.id)).toMatchObject({ status: 'FAILED', stage: 'done' });
  });

  it('deletes the created course of every row that is not ready, and keeps the ready ones', async () => {
    const job = await plannedBuild();
    const [first, second] = [...store.courses.values()];
    await exported(job.id, first.id);
    Object.assign(store.courses.get(second.id)!, { status: 'EXPORTING', courseId: 'course-2' });

    await failCourseBuild(job.id, new Error('worker crashed'));

    expect(store.jobs.get(job.id)?.status).toBe('FAILED');
    expect(deleted.courseIds).toEqual(['course-2']);
  });

  it("keeps a stage's own error when its spend cannot be recorded", async () => {
    const job = await started();
    await runCourseBuildDiscover(job.id, host);
    vi.mocked(understandStage).mockRejectedValueOnce(new Error('budget exceeded'));
    vi.mocked(addCourseBuildJobCost).mockRejectedValueOnce(new Error('database down'));

    await expect(runCourseBuildUnderstand(job.id, host)).rejects.toThrow('budget exceeded');
  });
});
