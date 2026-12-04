import { describe, expect, it } from 'vitest';

import { courseBuildResultRow } from '@cio/core/services/course-builder/result';

type Row = Record<string, any>;

const scope = {
  websiteUrl: 'https://acme.com/pricing?ref=onboarding',
  locale: 'en',
  answers: {
    firstOutcome: 'Onboard customers faster',
    jobRole: 'Operations lead',
    companySize: '20-50',
    learningMethod: 'Short lessons'
  },
  courseCount: 3,
  maxPagesPerSource: 200,
  productSitePages: 20,
  budgetUsd: 5
};

const question = (support: string) => ({
  type: 'single',
  prompt: 'Where do pinned charts live?',
  points: 1,
  options: [
    { label: 'The dashboard', correct: true },
    { label: 'The settings page', correct: false },
    { label: 'The audit log', correct: false }
  ],
  supportBlockIds: [support],
  bloom: 'remember'
});

const citation = {
  pageUrl: 'https://help.acme.com/orders',
  blockIds: ['a1b2c3d4-2'],
  contentHash: 'a1b2c3d4',
  fetchedAt: '2026-11-27T09:50:00.000Z'
};

const course = {
  key: 'work-orders',
  title: 'Work orders',
  description: 'Create and assign work orders.',
  audience: 'Operations managers',
  outcomes: ['Create a work order', 'Assign it to a technician'],
  sections: [
    {
      key: 'create',
      title: 'Create work orders',
      lessons: [
        {
          key: 'create-1',
          title: 'Create a work order',
          sourceUrls: ['https://help.acme.com/orders'],
          blocks: [{ type: 'text', html: '<p>Open Work orders and pick New.</p>', citations: [citation] }]
        }
      ],
      check: [question('a1b2c3d4-2'), question('a1b2c3d4-2')]
    },
    {
      key: 'assign',
      title: 'Assign work orders',
      lessons: [
        {
          key: 'assign-1',
          title: 'Assign a technician',
          sourceUrls: ['https://help.acme.com/orders'],
          blocks: [{ type: 'text', html: '<p>Pick the technician.</p>', citations: [citation] }]
        }
      ],
      check: []
    }
  ],
  finalQuiz: [question('a1b2c3d4-2'), question('a1b2c3d4-2'), question('a1b2c3d4-2')],
  practiceTasks: [question('a1b2c3d4-2')]
};

const plan = {
  title: 'Work orders',
  description: 'Create and assign work orders.',
  outcomes: ['Create a work order', 'Assign it to a technician'],
  level: 'beginner',
  course: {
    key: 'work-orders',
    title: 'Work orders',
    area: 'Work orders',
    audience: 'Operations managers',
    why: 'Most of the support load is work orders.',
    kind: 'product',
    pageIds: ['https://help.acme.com/orders', 'https://help.acme.com/orders/assign', 'https://acme.com/']
  },
  sections: [
    {
      key: 'create',
      title: 'Create work orders',
      objectives: [{ text: 'Create a work order', bloom: 'apply' }],
      lessons: [{ key: 'create-1', title: 'Create a work order', sources: [{ pageId: 'p1' }] }]
    },
    {
      key: 'assign',
      title: 'Assign work orders',
      objectives: [{ text: 'Assign a technician', bloom: 'apply' }],
      lessons: [{ key: 'assign-1', title: 'Assign a technician', sources: [{ pageId: 'p1' }] }]
    }
  ],
  openQuestions: [],
  issues: [],
  basis: 'documentation',
  estimateUsd: 1.2345,
  sourceChars: 21_400
};

const written = {
  course,
  gaps: [{ topic: 'Bulk edits', detail: 'The pages stop before reassignment.' }],
  issues: [],
  stats: { uncitedParagraphs: 0, skippedMedia: 1, images: 2, videos: 0, droppedQuestions: 1 },
  conformance: {
    lessons: [
      { lessonKey: 'create-1', failures: [], stated: {}, statedIn: {}, words: 412 },
      {
        lessonKey: 'assign-1',
        failures: [{ kind: 'uncited-paragraph', detail: 'Block 2 has no citation' }],
        stated: {},
        statedIn: {},
        words: 288
      }
    ],
    rewritten: ['assign-1'],
    improved: []
  }
};

const finished = {
  course: { ...course, finalQuiz: course.finalQuiz.slice(0, 2) },
  valid: true,
  check: { claims: 38, issuesByKind: { 'unknown-link': 2, 'uncited-claim': 1 }, unchecked: 1 },
  repair: { repaired: ['lesson:assign-1'], removed: [], correctedCitations: 3, reported: [], failures: [] },
  merges: [],
  removedItems: [
    { kind: 'question', target: 'finalQuiz#3', reason: 'retested the same fact' },
    { kind: 'lesson', target: 'assign-1', reason: 'paragraphs removed: unsupported' }
  ],
  gaps: [{ topic: 'Bulk edits', detail: 'The pages stop before reassignment.' }]
};

const job: Row = {
  id: '2f1c5b3e-0000-4000-8000-000000000001',
  organizationId: '6d1e0c4a-0000-4000-8000-000000000001',
  profileId: '9a4f7d21-0000-4000-8000-000000000001',
  status: 'COMPLETED',
  stage: 'done',
  scope,
  sourceMap: {
    inputUrl: 'https://acme.com/',
    siteUrl: 'https://acme.com/',
    brandDomain: 'acme.com',
    siteTitle: 'Acme',
    needsConfirmation: [{ kind: 'docs', url: 'https://docs.acme.io/', foundVia: 'probe', access: 'open' }],
    skipped: [{ url: 'https://blog.other.test/', foundVia: 'probe', reason: 'off-brand' }]
  },
  gate: { passed: true, teachablePages: 14, words: 8_200, reason: 'enough-material', lastResort: null },
  understanding: { glossary: [], aliasConflicts: [], cardFailures: [] },
  courseList: {
    courses: [],
    coverage: {
      used: ['p1', 'p2', 'p3', 'p4'],
      excluded: [{ pageId: 'p5', reason: 'pricing' }],
      unplaced: ['p6']
    },
    issues: [],
    droppedForBudget: ['Assets'],
    setAside: [{ title: 'Assets', sections: 1, estimateUsd: 0.42 }],
    plannedCount: 3
  },
  costUsd: 1.83,
  costByRole: {
    'plan:planner': 0.31,
    'write:1:writer': 0.52,
    'write:1:quiz': 0.08,
    'finish:1:checker': 0.27,
    'finish:1:repair': 0.12,
    'export:1:quiz': 0.04,
    'write:2:writer': 0.49
  },
  secondsByStage: {
    discover: 12,
    'read:1': 90,
    plan: 21,
    'write:1': 240,
    'finish:1': 130,
    'export:1': 8,
    'write:2': 60
  },
  usageByRole: {
    'plan:planner': {
      requests: 2,
      inputTokens: 18_000,
      cacheReadTokens: 6_000,
      cacheWriteTokens: 4_000,
      outputTokens: 5_200
    },
    'write:1:writer': {
      requests: 9,
      inputTokens: 52_000,
      cacheReadTokens: 30_000,
      cacheWriteTokens: 8_000,
      outputTokens: 41_000
    }
  },
  error: null,
  startedAt: '2026-11-27T10:00:00.000Z',
  finishedAt: '2026-11-27T10:09:30.000Z',
  createdAt: '2026-11-27T09:59:58.000Z',
  updatedAt: '2026-11-27T10:09:30.000Z'
};

const sources: Row[] = [
  {
    id: 'source-1',
    jobId: job.id,
    position: 0,
    kind: 'product-site',
    url: 'https://acme.com/',
    source: { kind: 'product-site', url: 'https://acme.com/', access: 'open' },
    status: 'READ',
    outcome: 'partial',
    completeness: { declared: 12, declaredBy: 'sitemap', read: 9, ratio: 0.75, status: 'partial' },
    pagesRead: 9,
    readAt: '2026-11-27T10:01:40.000Z',
    error: null
  },
  {
    id: 'source-2',
    jobId: job.id,
    position: 1,
    kind: 'help-center',
    url: 'https://help.acme.com/',
    source: { kind: 'help-center', url: 'https://help.acme.com/', access: 'open' },
    status: 'READ',
    outcome: 'read',
    completeness: { declared: 40, declaredBy: 'sitemap', read: 40, ratio: 1, status: 'complete' },
    pagesRead: 40,
    readAt: '2026-11-27T10:02:10.000Z',
    error: null
  },
  {
    id: 'source-3',
    jobId: job.id,
    position: 2,
    kind: 'docs',
    url: 'https://docs.acme.io/',
    source: { kind: 'docs', url: 'https://docs.acme.io/', access: 'login' },
    status: 'FAILED',
    outcome: 'needs-login',
    completeness: null,
    pagesRead: 0,
    readAt: null,
    error: { code: 'READ_FAILED', message: 'The site requires a login' }
  }
];

const courses: Row[] = [
  {
    id: 'course-row-1',
    jobId: job.id,
    position: 0,
    title: 'Work orders',
    status: 'READY',
    plan,
    sectionsTotal: 2,
    sectionsWritten: 2,
    written,
    finished,
    courseImportDraftId: 'draft-1',
    courseId: 'created-course-1',
    error: null,
    createdAt: '2026-11-27T10:03:00.000Z',
    updatedAt: '2026-11-27T10:08:50.000Z'
  },
  {
    id: 'course-row-2',
    jobId: job.id,
    position: 1,
    title: 'Assets',
    status: 'FAILED',
    plan: {
      ...plan,
      basis: 'product',
      estimateUsd: 0.91,
      sourceChars: 12_800,
      sections: [
        {
          key: 'assets',
          title: 'Add assets',
          objectives: [],
          lessons: [{ key: 'assets-1', title: 'Add an asset', sources: [{ pageId: 'p4' }] }]
        }
      ]
    },
    sectionsTotal: 1,
    sectionsWritten: 0,
    written: null,
    finished: null,
    courseImportDraftId: null,
    courseId: null,
    error: { code: 'WORKER_EXHAUSTED_RETRIES', message: 'The writer kept failing' },
    createdAt: '2026-11-27T10:03:00.000Z',
    updatedAt: '2026-11-27T10:08:58.000Z'
  }
];

const ordersText =
  'Open Work orders and pick New. Enter the customer, the site and the work to be done, then save the order. ' +
  'The order starts in the draft state until a dispatcher assigns it to a technician. Technicians see assigned ' +
  'work orders in their own queue and mark them complete when the job is done.';

const storedPage = (id: string, url: string, title: string, format: 'html' | 'markdown', text: string) => ({
  id,
  url,
  title,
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
  content: { format, text }
});

const pageRows: Row[] = [
  {
    id: 'page-row-1',
    jobId: job.id,
    sourceId: 'source-1',
    url: 'https://acme.com/pricing?plan=pro',
    position: 0,
    page: storedPage('acme-pricing', 'https://acme.com/pricing?plan=pro', 'Pricing', 'html', 'Choose a plan.'),
    media: null,
    card: null
  },
  {
    id: 'page-row-2',
    jobId: job.id,
    sourceId: 'source-2',
    url: 'https://help.acme.com/orders',
    position: 0,
    page: storedPage('help-orders', 'https://help.acme.com/orders', 'Work orders', 'markdown', ordersText),
    media: null,
    card: null
  },
  {
    id: 'page-row-3',
    jobId: job.id,
    sourceId: 'source-2',
    url: 'https://help.acme.com/assignments/coming-soon',
    position: 1,
    page: storedPage(
      'help-assignments',
      'https://help.acme.com/assignments/coming-soon',
      'Assignments',
      'markdown',
      'Soon.'
    ),
    media: null,
    card: null
  }
];

function row(input: Row = {}) {
  return courseBuildResultRow({
    job,
    sources,
    courses,
    pages: pageRows,
    endedStage: 'done',
    startedVia: 'onboarding',
    ...input
  } as never);
}

describe('courseBuildResultRow', () => {
  it('summarises the build, its reading, its planning and its money', () => {
    const result = row();

    expect(result).toMatchObject({
      organizationId: job.organizationId,
      jobId: job.id,
      status: 'COMPLETED',
      endedStage: 'done',
      gatePassed: true,
      gateReason: 'enough-material',
      errorCode: null,
      startedVia: 'onboarding',
      siteHost: 'acme.com',
      locale: 'en',
      coursesAsked: 3,
      budgetUsd: 5,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      durationSeconds: 570,
      sourcesFound: 3,
      sourcesRead: 2,
      sourcesFailed: 1,
      sourcesHeld: 1,
      pagesRead: 49,
      teachablePages: 14,
      teachableWords: 8_200,
      coursesPlanned: 3,
      coursesSetAside: 1,
      planPagesUsed: 4,
      planPagesExcluded: 1,
      planPagesUnplaced: 1,
      coursesReady: 1,
      coursesFailed: 1,
      sections: 2,
      lessons: 2,
      exercises: 3,
      questions: 5,
      costUsd: 1.83,
      costByRole: job.costByRole,
      secondsByStage: job.secondsByStage,
      usageByRole: job.usageByRole,
      learningPackageVersion: '1.0'
    });
  });

  it('keeps one entry per source, by host, with what was declared and how complete it was', () => {
    expect(row().sources).toEqual([
      {
        kind: 'product-site',
        host: 'acme.com',
        outcome: 'partial',
        pagesRead: 9,
        pagesDeclared: 12,
        completeness: 'partial'
      },
      {
        kind: 'help-center',
        host: 'help.acme.com',
        outcome: 'read',
        pagesRead: 40,
        pagesDeclared: 40,
        completeness: 'complete'
      },
      {
        kind: 'docs',
        host: 'docs.acme.io',
        outcome: 'needs-login',
        pagesRead: 0,
        pagesDeclared: null,
        completeness: null
      }
    ]);
    expect(row().setAside).toEqual([{ title: 'Assets', sections: 1, estimateUsd: 0.42 }]);
  });

  it('lists the pages read, in read order, with the corpus rules that decided about each', () => {
    const pages = row().pages!;

    expect(pages).toHaveLength(3);
    expect(pages[0]).toMatchObject({
      kind: 'product-site',
      host: 'acme.com',
      path: '/pricing?plan=pro',
      title: 'Pricing',
      representation: 'html',
      rung: 2,
      teachable: false,
      referenceOnly: true,
      excluded: 'pricing'
    });
    expect(pages[1]).toMatchObject({
      kind: 'help-center',
      host: 'help.acme.com',
      path: '/orders',
      title: 'Work orders',
      representation: 'markdown',
      teachable: true,
      referenceOnly: false,
      excluded: null,
      rung: 1
    });
    expect(pages[1].words).toBeGreaterThan(40);
    expect(pages[1].blocks).toBeGreaterThan(0);
    expect(pages[2]).toMatchObject({ path: '/assignments/coming-soon', teachable: false, excluded: 'too-short' });
    expect(row().pagesTruncated).toBe(0);
  });

  it('keeps the first 300 pages of a larger build and counts the rest', () => {
    const many: Row[] = Array.from({ length: 305 }, (_unused, index) => ({
      id: `page-row-${index}`,
      jobId: job.id,
      sourceId: 'source-2',
      url: `https://help.acme.com/page-${index}`,
      position: index,
      page: storedPage(`help-${index}`, `https://help.acme.com/page-${index}`, `Page ${index}`, 'markdown', ordersText),
      media: null,
      card: null
    }));

    const summarised = row({ pages: many });

    expect(summarised.pages).toHaveLength(300);
    expect(summarised.pagesTruncated).toBe(5);
    expect(summarised.pages![0].path).toBe('/page-0');
    expect(summarised.pages![299].path).toBe('/page-299');
    expect(summarised.pagesRead).toBe(49);
  });

  it('prices each course at its own stages and carries its quality signals', () => {
    const [workOrders, assets] = row().courses!;

    expect(workOrders).toMatchObject({
      position: 0,
      title: 'Work orders',
      status: 'READY',
      basis: 'documentation',
      valid: true,
      sections: 2,
      lessons: 2,
      exercises: 3,
      questions: 5,
      sourcePages: 3,
      sourceCharacters: 21_400,
      estimateUsd: 1.2345,
      costUsd: 1.03,
      secondsByStage: { write: 240, finish: 130, export: 8 },
      conformance: { rewritten: 1, offSpec: 1 },
      claims: { total: 38, unchecked: 1, flaggedByKind: { 'unknown-link': 2, 'uncited-claim': 1 } },
      removedItems: 2,
      gaps: 1,
      errorCode: null
    });
    expect(assets).toMatchObject({
      position: 1,
      status: 'FAILED',
      basis: 'product',
      valid: null,
      sections: 1,
      lessons: 1,
      exercises: 0,
      questions: 0,
      estimateUsd: 0.91,
      costUsd: 0.49,
      secondsByStage: { write: 60 },
      conformance: null,
      claims: null,
      removedItems: 0,
      errorCode: 'WORKER_EXHAUSTED_RETRIES'
    });
    expect(workOrders).not.toHaveProperty('id');
    expect(workOrders).not.toHaveProperty('courseId');
  });

  it("counts each course's blocks by type and page kind, its reinforcement, its removals and its export warnings", () => {
    const lesson = course.sections[0].lessons[0];
    const withPages = {
      ...course,
      sections: [
        {
          ...course.sections[0],
          lessons: [
            {
              ...lesson,
              blocks: [
                { type: 'block', blockType: 'html', input: { kind: 'map' }, citations: [] },
                ...lesson.blocks,
                { type: 'block', blockType: 'flashcards', input: {}, citations: [] },
                { type: 'block', blockType: 'html', input: { kind: 'practice' }, citations: [] }
              ]
            }
          ]
        },
        course.sections[1]
      ]
    };
    const placed = { questions: 3, decks: 1, pages: 1, map: 1, recap: 0, reference: 0 };
    const [workOrders, assets] = row({
      courses: [
        {
          ...courses[0],
          written: {
            ...written,
            reinforcement: { questions: [{}, {}, {}, {}], terms: [{}, {}, {}], problems: [] }
          },
          finished: {
            ...finished,
            course: withPages,
            reinforcement: placed,
            removedItems: [
              ...finished.removedItems,
              { kind: 'section', target: 'section:assign', reason: 'in-lesson questions and key terms not written' }
            ]
          }
        },
        courses[1]
      ],
      draftWarnings: {
        'draft-1': [
          { code: 'lesson-block-dropped', message: 'x', severity: 'warning' },
          { code: 'page-default-theme', message: 'y', severity: 'warning' },
          { code: 'lesson-block-dropped', message: 'z', severity: 'warning' }
        ]
      }
    }).courses!;

    expect(workOrders).toMatchObject({
      blocksByType: { 'html:map': 1, text: 2, flashcards: 1, 'html:practice': 1 },
      reinforcement: { written: { questions: 4, terms: 3 }, placed },
      removedItems: 3,
      removedByKind: { question: 1, lesson: 1, section: 1 },
      exportWarnings: { 'lesson-block-dropped': 2, 'page-default-theme': 1 }
    });
    expect(assets).toMatchObject({ blocksByType: null, reinforcement: null, removedByKind: {}, exportWarnings: null });
  });

  it('counts only the blocks and pages the export kept, and the entries each fitted page left out', () => {
    const lesson = course.sections[0].lessons[0];
    const withPages = {
      ...course,
      sections: [
        {
          ...course.sections[0],
          lessons: [
            {
              ...lesson,
              blocks: [
                { type: 'block', blockType: 'html', input: { kind: 'map' }, citations: [] },
                ...lesson.blocks,
                { type: 'block', blockType: 'flashcards', input: {}, citations: [] },
                { type: 'block', blockType: 'html', input: { kind: 'reference' }, citations: [] },
                { type: 'block', blockType: 'html', input: { kind: 'recap' }, citations: [] }
              ]
            }
          ]
        },
        course.sections[1]
      ]
    };
    const [workOrders] = row({
      courses: [{ ...courses[0], finished: { ...finished, course: withPages } }, courses[1]],
      draftWarnings: {
        'draft-1': [
          { code: 'page-dropped', message: 'x', severity: 'warning', blockType: 'html:recap' },
          { code: 'lesson-block-dropped', message: 'y', severity: 'warning', blockType: 'flashcards' },
          { code: 'lesson-block-dropped', message: 'z', severity: 'warning', blockType: 'note' },
          {
            code: 'page-entries-left-out',
            message: 'w',
            severity: 'info',
            blockType: 'html:reference',
            entriesLeftOut: 4
          }
        ]
      }
    }).courses!;

    expect(workOrders.blocksByType).toEqual({ 'html:map': 1, text: 2, 'html:reference': 1 });
    expect(workOrders.pageEntriesLeftOut).toEqual([{ blockType: 'html:reference', left: 4 }]);
    expect(workOrders.exportWarnings).toEqual({
      'page-dropped': 1,
      'lesson-block-dropped': 2,
      'page-entries-left-out': 1
    });
  });

  it("records where the build's page theme came from, never its CSS, and the language its material was read as", () => {
    const theme = {
      contractVersion: 4,
      tokensHash: 'abc',
      css: '.cio-page{color:#111}',
      heights: {},
      model: 'm',
      attempts: 2,
      direction: 3
    };

    expect(row({ job: { ...job, pageTheme: { state: 'ready', theme } } }).pageTheme).toEqual({
      source: 'generated',
      reason: null,
      attempts: 2,
      contractVersion: 4,
      cssBytes: 21,
      model: 'm',
      direction: 3
    });
    expect(row({ job: { ...job, pageTheme: { state: 'ready', theme, reusedFrom: 'job-0' } } }).pageTheme).toMatchObject(
      {
        source: 'reused',
        attempts: null
      }
    );
    expect(row({ job: { ...job, pageTheme: { state: 'default', reason: 'failed', attempts: 3 } } }).pageTheme).toEqual({
      source: 'default',
      reason: 'failed',
      attempts: 3,
      contractVersion: null,
      cssBytes: null,
      model: null,
      direction: null
    });
    expect(row({ job: { ...job, pageTheme: { state: 'designing', since: job.startedAt } } }).pageTheme).toBeNull();
    expect(row().pageTheme).toBeNull();
    expect(row().corpusLocale).toBe('en');
    expect(row({ pages: [] }).corpusLocale).toBeNull();
  });

  it('records the model and effort each role ran on', () => {
    const models = row().models!;

    expect(Object.keys(models)).toEqual([
      'card',
      'planner',
      'sectionPlanner',
      'writer',
      'quiz',
      'conformance',
      'checker',
      'repair',
      'pageTheme'
    ]);
    expect(models.planner).toEqual({ model: 'claude-sonnet-5-5', effort: 'high' });
  });

  it('records a build that ended before planning, with nothing to count', () => {
    const early = row({
      job: {
        ...job,
        status: 'NOTHING_TO_BUILD',
        gate: { passed: false, reason: 'too-few-pages', teachablePages: 1, words: 120, lastResort: 'empty' },
        courseList: null,
        error: null,
        finishedAt: null
      },
      sources: [sources[0]],
      courses: [],
      endedStage: 'understand',
      startedVia: null
    });

    expect(early).toMatchObject({
      status: 'NOTHING_TO_BUILD',
      endedStage: 'understand',
      gatePassed: false,
      gateReason: 'too-few-pages',
      startedVia: null,
      teachablePages: 1,
      teachableWords: 120,
      coursesPlanned: 0,
      coursesSetAside: 0,
      coursesReady: 0,
      coursesFailed: 0,
      sections: 0,
      lessons: 0,
      exercises: 0,
      questions: 0,
      durationSeconds: null,
      planPagesUsed: null,
      sourcesHeld: 1
    });
    expect(early.courses).toEqual([]);
  });

  it('records why a failed build failed, and the titles of courses the budget set aside when only one is known', () => {
    const failed = row({
      job: {
        ...job,
        status: 'FAILED',
        error: { code: 'BUDGET_EXHAUSTED', message: 'The build budget could not cover any planned course' },
        courseList: { ...job.courseList, setAside: undefined, coverage: null }
      },
      courses: [],
      endedStage: 'plan'
    });

    expect(failed).toMatchObject({
      status: 'FAILED',
      endedStage: 'plan',
      errorCode: 'BUDGET_EXHAUSTED',
      coursesSetAside: 1,
      planPagesUsed: null
    });
    expect(failed.setAside).toEqual([{ title: 'Assets', sections: 0, estimateUsd: null }]);
  });

  it('stores an unknown site url as no host instead of failing', () => {
    const broken = row({ job: { ...job, scope: { ...scope, websiteUrl: 'not a url' } } });

    expect(broken.siteHost).toBeNull();
    expect(broken.locale).toBe('en');
  });

  it('counts a ready outline from the sections and lessons it was created with', () => {
    const outlined = row({
      courses: [
        {
          id: 'course-row-outline',
          jobId: job.id,
          position: 0,
          title: 'Acme',
          status: 'READY',
          plan: { basis: 'outline', reason: 'empty', sectionsTotal: 3, lessonsTotal: 7 },
          sectionsTotal: 3,
          sectionsWritten: 3,
          written: null,
          finished: null,
          courseImportDraftId: 'draft-outline',
          courseId: 'created-course-outline',
          error: null
        }
      ]
    });

    expect(outlined.courses).toEqual([
      expect.objectContaining({ status: 'READY', basis: 'outline', sections: 3, lessons: 7 })
    ]);
    expect(outlined).toMatchObject({ coursesReady: 1, sections: 3, lessons: 7 });
  });
});
