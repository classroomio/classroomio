import { describe, expect, it } from 'vitest';

import {
  courseBuilderBlockCatalogue,
  ENGLISH_PACKAGE_LABELS,
  toCourseImportDraft,
  toCourseImportDrafts,
  type LearningPackage,
  type QuizQuestion
} from '@cio/core/services/course-builder/export';
import { PAGE_FIXTURES } from '@cio/core/services/course-builder/html-page-fixtures';
import {
  compileHtmlPage,
  DEFAULT_PAGE_THEME,
  fitHtmlPage,
  PAGE_KINDS,
  PAGE_MAX_BYTES,
  PAGE_THEME_MAX_BYTES,
  type TPageData
} from '@cio/core/services/course-builder/html-pages';
import {
  BLOCK_TYPES,
  COURSE_BUILDER_BLOCKS,
  getBlockAgentAuthoring,
  parseBlockData,
  type TBlockType
} from '@cio/utils/validation/block';
import { QUESTION_TYPE } from '@cio/utils/validation/constants';
import {
  ZCourseImportDraftPayload,
  ZCourseImportDraftPayloadWithBlocks,
  ZPublicApiCourseStructureResponse
} from '@cio/utils/validation';
import type { TCourseImportDraftBlock } from '@cio/utils/validation/course-import';
import { getQuestionOptionIssues } from '@cio/utils/validation/exercise';

const CITATION = {
  pageUrl: 'https://acme.com/docs/dashboards',
  blockIds: ['abcd1234-3-ef567890'],
  contentHash: 'abcd1234ef567890',
  fetchedAt: '2026-11-19T10:00:00Z'
};

/** A valid writer input for each block type the course builder catalogues; the contract test fails for a type without one. */
const CATALOGUE_SAMPLES: Partial<Record<TBlockType, Record<string, unknown>>> = {
  process: {
    steps: [
      { id: 'a', heading: 'Open', body: 'Open the board.' },
      { id: 'b', heading: 'Add', body: 'Choose New chart.' }
    ]
  },
  tabs: {
    align: 'left',
    tabs: [
      { id: 'web', name: 'Web', note: 'Open the board in the web app.' },
      { id: 'mobile', name: 'Mobile', note: 'Open the board in the mobile app.' }
    ]
  },
  chart: {
    title: 'Boards by team',
    type: 'bar',
    points: [
      { id: 'sales', label: 'Sales', value: 12 },
      { id: 'support', label: 'Support', value: 30 }
    ]
  },
  flashcards: {
    cards: [
      { id: 'card-1', question: 'Board', answer: 'A page of charts.' },
      { id: 'card-2', question: 'Widget', answer: 'One chart on a board.' }
    ]
  },
  multiple_choice: {
    question: 'Where do you add a chart?',
    options: [
      { id: 'option-1', text: 'On a board' },
      { id: 'option-2', text: 'In settings' }
    ],
    correctOptionId: 'option-1'
  }
};

/** The data a compiled page carries in its data element. */
function pageData(html: string): unknown {
  const json = /<script type="application\/json" id="page-data">(.*?)<\/script>/s.exec(html)?.[1];

  return JSON.parse(json ?? 'null');
}

/** A draft block's stored data; an HTML page draft carries its markup instead. */
function dataOf(block: TCourseImportDraftBlock | undefined) {
  return block && 'data' in block ? block.data : undefined;
}

function singleAnswerQuestion(prompt: string): QuizQuestion {
  return {
    type: 'single',
    prompt,
    points: 1,
    options: [
      { label: 'Right', correct: true },
      { label: 'Wrong one', correct: false },
      { label: 'Wrong two', correct: false }
    ],
    supportBlockIds: ['abcd1234-0-ef567890'],
    bloom: 'apply'
  };
}

function learningPackage(overrides: Partial<LearningPackage> = {}): LearningPackage {
  return {
    version: '1.0',
    labels: ENGLISH_PACKAGE_LABELS,
    locale: 'en',
    courses: [
      {
        key: 'dashboards',
        title: 'Read a dashboard',
        description: 'What a dashboard is and how to read one.',
        audience: 'Operations managers',
        outcomes: ['Read a dashboard at a glance', 'Find a pinned chart'],
        sections: [
          {
            key: 'understanding',
            title: 'Understanding dashboards',
            lessons: [
              {
                key: 'what',
                title: 'What a dashboard is',
                sourceUrls: ['https://acme.com/docs/dashboards'],
                blocks: [
                  {
                    type: 'text',
                    html: '<h2>One board</h2><p>Dashboards group the numbers.</p>',
                    citations: [CITATION]
                  },
                  {
                    type: 'image',
                    url: 'https://cdn.acme.com/dashboard.png',
                    sourceUrl: 'https://acme.com/docs/dashboards',
                    alt: 'Dashboard overview',
                    citation: CITATION
                  },
                  {
                    type: 'video',
                    provider: 'YouTube',
                    url: 'https://www.youtube.com/watch?v=abc123',
                    title: 'Dashboards in two minutes',
                    citation: CITATION
                  },
                  { type: 'callout', tone: 'tip', html: '<p>Pin the chart you use most.</p>', citations: [CITATION] }
                ]
              }
            ],
            check: [singleAnswerQuestion('What does a dashboard group?')]
          },
          {
            key: 'doing',
            title: 'Build a dashboard',
            lessons: [
              {
                key: 'build',
                title: 'Add your first chart',
                sourceUrls: ['https://acme.com/docs/charts'],
                blocks: [{ type: 'text', html: '<p>Choose New chart.</p>', citations: [CITATION] }]
              }
            ],
            check: []
          }
        ],
        finalQuiz: [singleAnswerQuestion('Where do pinned charts live?')],
        practiceTasks: [
          {
            type: 'link',
            prompt: 'Paste the link of a dashboard you built',
            points: 1,
            options: [],
            supportBlockIds: ['abcd1234-3-ef567890'],
            bloom: 'apply'
          }
        ]
      },
      {
        key: 'reports',
        title: 'Schedule a report',
        description: 'How scheduled reports work.',
        audience: 'Operations managers',
        outcomes: [],
        sections: [
          {
            key: 'scheduling',
            title: 'Scheduling',
            lessons: [
              {
                key: 'schedule',
                title: 'Schedule a report',
                sourceUrls: ['https://acme.com/docs/reports'],
                blocks: [{ type: 'text', html: '<p>Pick a cadence.</p>', citations: [CITATION] }]
              }
            ],
            check: []
          }
        ],
        finalQuiz: [],
        practiceTasks: []
      }
    ],
    report: {
      sources: [
        {
          url: 'https://acme.com/docs',
          kind: 'help-center',
          evidence: 'linked-from-site',
          access: 'open',
          status: 'read',
          completeness: { declared: 12, read: 12, ratio: 1, status: 'complete' }
        }
      ],
      held: [],
      skipped: [],
      excludedPages: [],
      contradictions: [],
      gaps: [],
      removedItems: [],
      gate: { passed: true, teachablePages: 12, words: 8400, reason: 'enough-material' },
      cost: { totalUsd: 6.4, byRole: { planner: 1.2 } },
      timings: { totalSeconds: 610, byStage: { read: 140 } }
    },
    ...overrides
  };
}

describe('course builder export', () => {
  it('produces a draft the importer accepts, with sections, lessons and lesson bodies', () => {
    const draft = toCourseImportDraft(learningPackage(), 'dashboards');

    expect(ZCourseImportDraftPayload.safeParse(draft).success).toBe(true);
    expect(draft.course).toMatchObject({
      title: 'Read a dashboard',
      type: 'SELF_PACED',
      locale: 'en'
    });
    expect(draft.course.description).toContain("You'll be able to:");
    expect(draft.course.description).toContain('- Read a dashboard at a glance');
    expect(draft.sections).toEqual([
      { externalId: 's1', title: 'Understanding dashboards', order: 1 },
      { externalId: 's2', title: 'Build a dashboard', order: 2 }
    ]);
    expect(draft.lessons).toEqual([
      {
        externalId: 's1l1',
        sectionExternalId: 's1',
        title: 'What a dashboard is',
        order: 1,
        videos: [{ type: 'youtube', link: 'https://www.youtube.com/watch?v=abc123' }],
        blocks: [
          { type: 'note', data: {}, content: '<h3>One board</h3><p>Dashboards group the numbers.</p>' },
          {
            type: 'image',
            data: { url: 'https://cdn.acme.com/dashboard.png', alt: 'Dashboard overview', fit: 'contain' }
          },
          { type: 'video', data: { type: 'youtube', link: 'https://www.youtube.com/watch?v=abc123' } },
          {
            type: 'note',
            data: {},
            content: '<blockquote><p><strong>Tip</strong></p><p>Pin the chart you use most.</p></blockquote>'
          },
          {
            type: 'note',
            data: {},
            content:
              '<p><strong>Source:</strong> <a href="https://acme.com/docs/dashboards">https://acme.com/docs/dashboards</a></p>'
          }
        ]
      },
      {
        externalId: 's2l1',
        sectionExternalId: 's2',
        title: 'Add your first chart',
        order: 1,
        blocks: [
          { type: 'note', data: {}, content: '<p>Choose New chart.</p>' },
          {
            type: 'note',
            data: {},
            content:
              '<p><strong>Source:</strong> <a href="https://acme.com/docs/charts">https://acme.com/docs/charts</a></p>'
          }
        ]
      }
    ]);
  });

  it('keeps an image in the block list in the order the text places it, and drops one with no web URL', () => {
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      { type: 'image', url: 'not a url', sourceUrl: 'https://acme.com/docs/charts', alt: 'Lost', citation: CITATION },
      {
        type: 'image',
        url: 'https://cdn.acme.com/chart.png',
        sourceUrl: 'https://acme.com/docs/charts',
        alt: '',
        citation: CITATION
      },
      { type: 'text', html: '<p>After.</p>', citations: [CITATION] }
    ];

    const blocks = toCourseImportDraft(pkg, 'dashboards').lessons[1].blocks ?? [];

    expect(blocks.map((block) => block.type)).toEqual(['note', 'image', 'note', 'note']);
    expect(blocks[1]).toEqual({ type: 'image', data: { url: 'https://cdn.acme.com/chart.png', fit: 'contain' } });
  });

  it('catalogues the allowed assistant-authored block types, each with its JSON Schema and who writes it', () => {
    const catalogue = courseBuilderBlockCatalogue();
    const process = catalogue.find((entry) => entry.type === 'process')!;

    expect(catalogue.map((entry) => [entry.type, entry.by, entry.by === 'quiz' ? entry.from : entry.check])).toEqual([
      ['chart', 'writer', 'figures'],
      ['flashcards', 'quiz', 'pairs'],
      ['tabs', 'writer', 'claims'],
      ['multiple_choice', 'quiz', 'question'],
      ['process', 'writer', 'claims'],
      ['html', 'page', 'figures']
    ]);
    expect(process.purpose).toContain('Numbered steps');
    expect(process.inputSchema).toMatchObject({ type: 'object', required: ['steps'] });
    expect(process.validate({ steps: [{ id: 'a', heading: 'Open', body: 'Open Settings.' }] })).toEqual([]);
    expect(process.validate({ steps: [] })).not.toEqual([]);
  });

  it('builds a valid chart from a column of numbers: a pie for shares of 100, a line for times in order, else a bar', () => {
    const chart = courseBuilderBlockCatalogue().find((entry) => entry.type === 'chart')!;
    const fromTable = chart.by === 'writer' ? chart.fromTable! : () => null;
    const table = (unit: string, rows: Array<[string, number]>, caption = 'Support') => ({
      caption,
      label: 'Channel',
      measure: 'Tickets',
      unit,
      rows: rows.map(([label, value]) => ({ label, value }))
    });
    const shape = (input: Record<string, unknown> | null) =>
      input && [input.title, input.type, (input.points as Array<{ label: string }>).map((point) => point.label)];

    expect(
      shape(
        fromTable(
          table('%', [
            ['Email', 45],
            ['Chat', 30],
            ['Phone', 25]
          ])
        )
      )
    ).toEqual(['Support: Tickets', 'pie', ['Email', 'Chat', 'Phone']]);
    expect(
      shape(
        fromTable(
          table('%', [
            ['Email', 45],
            ['Chat', 30]
          ])
        )
      )?.[1]
    ).toBe('bar');
    expect(
      shape(
        fromTable(
          table('', [
            ['Jan 2026', 4],
            ['Feb 2026', 9],
            ['Mar 2026', 7]
          ])
        )
      )?.[1]
    ).toBe('line');
    expect(
      shape(
        fromTable(
          table('', [
            ['Mar 2026', 4],
            ['Jan 2026', 9]
          ])
        )
      )?.[1]
    ).toBe('bar');
    expect(
      shape(
        fromTable(
          table(
            '',
            [
              ['Email', 4],
              ['Chat', 9]
            ],
            'A heading that is a whole sentence of the page. '.repeat(3)
          )
        )
      )?.[0]
    ).toBe('Tickets');
    expect(
      fromTable(
        table('', [
          ['E'.repeat(61), 4],
          ['Chat', 9]
        ])
      )
    ).toBeNull();
    expect(
      chart.validate(
        fromTable(
          table('', [
            ['Email', 4],
            ['Chat', 9]
          ])
        )!
      )
    ).toEqual([]);
  });

  it('imports a catalogued block through its assistant contract, renders its text in the lesson body, and drops an invalid one', () => {
    const pkg = learningPackage();
    const steps = [
      { id: 'a', heading: 'Open', body: 'Open the board.' },
      { id: 'b', heading: 'Add', body: 'Choose New chart.' }
    ];
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      { type: 'block', blockType: 'process', input: { steps }, citations: [CITATION] },
      { type: 'block', blockType: 'process', input: { steps: 'none' }, citations: [CITATION] },
      { type: 'block', blockType: 'chart', input: { kind: 'bar' }, citations: [CITATION] }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const blocks = draft.lessons[1].blocks ?? [];

    expect(blocks.map((block) => block.type)).toEqual(['note', 'process', 'note']);
    expect(blocks[1]).toEqual({ type: 'process', data: { steps } });
    expect(draft.lessonLanguages[1].content).toContain(
      '<p>Open</p><p>Open the board.</p><p>Add</p><p>Choose New chart.</p>'
    );
    expect(draft.lessonLanguages[1].content).not.toContain('<p>bar</p>');
    expect(draft.warnings.filter((warning) => warning.code === 'lesson-block-dropped')).toHaveLength(2);
  });

  it('keeps the block a warning names in the stored draft, and only the public warning fields in a public response', () => {
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      { type: 'block', blockType: 'process', input: { steps: 'none' }, citations: [CITATION] }
    ];

    const stored = ZCourseImportDraftPayloadWithBlocks.parse(toCourseImportDraft(pkg, 'dashboards'));
    const [warning] = stored.warnings;
    const response = ZPublicApiCourseStructureResponse.parse({
      courseId: '00000000-0000-4000-8000-000000000000',
      draft: stored
    });

    expect(warning).toMatchObject({ code: 'lesson-block-dropped', blockType: 'process' });
    expect(response.draft.warnings).toEqual([
      { code: warning.code, message: warning.message, severity: warning.severity }
    ]);
    expect(JSON.stringify(response)).not.toMatch(/blockType|entriesLeftOut/);
  });

  it('carries every type the policy catalogues from its JSON Schema through validation to the stored data', () => {
    const catalogued = BLOCK_TYPES.filter((type) => COURSE_BUILDER_BLOCKS[type].via === 'catalogue');
    const catalogue = courseBuilderBlockCatalogue();
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = catalogued.flatMap((blockType) => [
      { type: 'text' as const, html: `<p>About ${blockType}.</p>`, citations: [CITATION] },
      { type: 'block' as const, blockType, input: CATALOGUE_SAMPLES[blockType] ?? {}, citations: [CITATION] }
    ]);

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const stored = (draft.lessons[1].blocks ?? []).filter((block) => block.type !== 'note');

    expect(catalogue.map((entry) => entry.type).sort()).toEqual(
      BLOCK_TYPES.filter(
        (type) => COURSE_BUILDER_BLOCKS[type].via !== 'none' && COURSE_BUILDER_BLOCKS[type].via !== 'native'
      ).sort()
    );
    for (const type of catalogued) {
      const sample = CATALOGUE_SAMPLES[type];
      const entry = catalogue.find((candidate) => candidate.type === type)!;
      const agent = getBlockAgentAuthoring(type)!;

      expect(sample, `a sample input for ${type}`).toBeDefined();
      expect(entry.inputSchema).toMatchObject({ type: 'object' });
      expect(entry.validate(sample!), type).toEqual([]);
      expect(dataOf(stored.find((block) => block.type === type)), type).toEqual(
        parseBlockData(type, agent.fromInput(agent.inputSchema.parse(sample), null))
      );
    }
    expect(draft.warnings.filter((warning) => warning.code === 'lesson-block-dropped')).toEqual([]);
  });

  it('builds valid quiz-authored blocks from a verified question and term pairs, keyed to the right option', () => {
    const catalogue = courseBuilderBlockCatalogue();
    const question = catalogue.find((entry) => entry.type === 'multiple_choice')!;
    const cards = catalogue.find((entry) => entry.type === 'flashcards')!;
    if (question.by !== 'quiz' || question.from !== 'question' || cards.by !== 'quiz' || cards.from !== 'pairs')
      throw new Error('multiple_choice and flashcards are written by the quiz stage');

    const input = question.fromQuestion({
      prompt: 'Where do you add a chart?',
      options: [
        { label: 'In settings', correct: false },
        { label: 'On a board', correct: true },
        { label: 'In the inbox', correct: false }
      ],
      why: 'Charts are added on a board.'
    });
    const deck = cards.fromPairs([
      { term: 'Board', meaning: 'A page of charts.' },
      { term: 'Widget', meaning: 'One chart on a board.' }
    ]);

    expect(question.validate(input)).toEqual([]);
    expect(cards.validate(deck)).toEqual([]);
    expect(cards.validate(cards.fromPairs([]))).not.toEqual([]);

    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      { type: 'block', blockType: 'multiple_choice', input, citations: [CITATION] },
      { type: 'block', blockType: 'flashcards', input: deck, citations: [CITATION] }
    ];
    const blocks = toCourseImportDraft(pkg, 'dashboards').lessons[1].blocks ?? [];

    expect(blocks.map((block) => block.type)).toEqual(['note', 'multiple_choice', 'flashcards', 'note']);
    expect(dataOf(blocks[1])).toMatchObject({
      question: 'Where do you add a chart?',
      correctOptionId: 'option-2',
      options: [
        { id: 'option-1', text: 'In settings' },
        { id: 'option-2', text: 'On a board' },
        { id: 'option-3', text: 'In the inbox' }
      ],
      explanation: 'Charts are added on a board.'
    });
    expect(dataOf(blocks[2])).toEqual({
      cards: [
        { id: 'card-1', question: 'Board', answer: 'A page of charts.' },
        { id: 'card-2', question: 'Widget', answer: 'One chart on a board.' }
      ]
    });
  });

  it("compiles a course's matching game into an HTML page in the package language, and drops invalid rounds", () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.practice)
      throw new Error('html is a page entry that builds the matching game');

    const input = page.pages.practice([
      [
        { term: 'Board', meaning: 'A page of charts.' },
        { term: 'Widget', meaning: 'One chart on a page.' },
        { term: 'Filter', meaning: 'Narrows what every chart shows.' }
      ],
      [
        { term: 'Metric', meaning: 'A number that is tracked.' },
        { term: 'Share link', meaning: 'An address that opens a board.' },
        { term: 'Owner', meaning: 'Who may edit a board.' }
      ]
    ]);
    expect(page.validate(input)).toEqual([]);
    expect(page.validate(page.pages.practice([[{ term: 'Board', meaning: 'A page of charts.' }]]))).not.toEqual([]);

    const pkg = learningPackage({ locale: 'ar' });
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      { type: 'block', blockType: 'html', input, citations: [] },
      { type: 'block', blockType: 'html', input: { kind: 'practice', rounds: [] }, citations: [] }
    ];
    const draft = toCourseImportDraft(pkg, 'dashboards');
    const blocks = draft.lessons[1].blocks ?? [];
    const html = blocks.find((block) => 'page' in block);
    if (!html || !('page' in html)) throw new Error('the matching game is an HTML page draft');

    expect(blocks.map((block) => block.type)).toEqual(['note', 'html', 'note']);
    expect(html.page).toMatchObject({ name: 'Key terms game', height: expect.any(Number) });
    expect(pageData(html.page.html)).toMatchObject({
      kind: 'practice',
      lang: 'ar',
      dir: 'rtl',
      title: 'Key terms game',
      labels: ENGLISH_PACKAGE_LABELS.pages!.practice,
      rounds: [
        { pairs: [{ id: 'p1', term: 'Board', meaning: 'A page of charts.' }, { id: 'p2' }, { id: 'p3' }] },
        { pairs: [{ id: 'p4', term: 'Metric' }, { id: 'p5' }, { id: 'p6' }] }
      ]
    });
    expect(draft.lessonLanguages[1].content).not.toContain('Narrows what every chart shows.');
    expect(draft.warnings.filter((warning) => warning.code === 'lesson-block-dropped')).toEqual([]);
    expect(draft.warnings.filter((warning) => warning.code === 'page-dropped')).toMatchObject([
      { blockType: 'html:practice' }
    ]);
  });

  it("builds a course's recap, quick reference and map, titled by the course and named by their labels", () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.recap || !page.pages.reference || !page.pages.map)
      throw new Error('html builds every course page');

    const recap = page.pages.recap({
      title: 'Dashboards',
      sections: [
        { title: 'Boards', points: ['Build a board.'], terms: ['Board'] },
        { title: 'Widgets', points: ['Add a widget.'], terms: [] }
      ],
      outcomes: ['Share a board.']
    });
    const reference = page.pages.reference({
      terms: [{ term: 'Board', meaning: 'A page of charts.', lesson: 'Boards' }],
      procedures: [{ title: 'Add a widget', lesson: 'Widgets', steps: [{ heading: 'Open the board', body: '' }] }],
      tables: [
        {
          caption: 'Plans',
          label: 'Plan',
          columns: [
            { measure: 'Price', unit: '$' },
            { measure: 'Uptime', unit: '%' }
          ],
          rows: [{ label: 'Pro', values: [20, 99.9] }]
        }
      ]
    });
    const map = page.pages.map({
      title: 'Dashboards',
      sections: [
        { title: 'Boards', lessons: [{ title: 'Build a board', points: ['Build a board.'], terms: ['Board'] }] },
        { title: 'Widgets', lessons: [{ title: 'Add widgets', points: [], terms: [] }] }
      ]
    });
    for (const input of [recap, reference, map]) expect(page.validate(input)).toEqual([]);
    expect(reference).toMatchObject({
      procedures: [{ id: 'r1', title: 'Add a widget', lesson: 'Widgets' }],
      tables: [{ columns: ['Price', 'Uptime'], rows: [{ values: ['$20', '99.9%'] }] }]
    });
    expect(map).toMatchObject({ sections: [{ lessons: [{ id: 's1l1' }] }, { lessons: [{ id: 's2l1' }] }] });

    const pkg = learningPackage();
    pkg.courses[0].sections[0].lessons[0].blocks = [{ type: 'block', blockType: 'html', input: map, citations: [] }];
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'block', blockType: 'html', input: recap, citations: [] },
      { type: 'block', blockType: 'html', input: reference, citations: [] }
    ];
    const draft = toCourseImportDraft(pkg, 'dashboards');
    const pages = draft.lessons.flatMap((lesson) => lesson.blocks ?? []).filter((block) => 'page' in block);
    const labels = ENGLISH_PACKAGE_LABELS.pages!;

    expect(pages.map((block) => ('page' in block ? block.page.name : null))).toEqual([
      labels.map.title,
      labels.recap.title,
      labels.reference.title
    ]);
    for (const block of pages) {
      if (!('page' in block)) continue;
      expect(pageData(block.page.html)).toMatchObject({ title: pkg.courses[0].title, dir: 'ltr' });
      expect(block.page.height).toBeGreaterThanOrEqual(160);
    }
  });

  it('folds each long list of a quick reference taller than its frame behind its own "show all" button', () => {
    const procedures = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `r${index + 1}`,
        title: `Set up the ${index + 1}th integration of the account`,
        lesson: 'Connect your tools to the workspace',
        steps: [{ heading: 'Open Settings', body: '' }]
      }));
    const terms = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        term: `Workspace setting ${index + 1}`,
        meaning: 'A choice that applies to every member of the workspace and every board in it.',
        lesson: 'Configure the workspace'
      }));
    const reference = (termCount: number, count: number) =>
      ({ ...PAGE_FIXTURES.reference.small, terms: terms(termCount), procedures: procedures(count) }) as TPageData;
    type Fold = { terms?: number; procedures?: number };
    const foldOf = (html: string) => (pageData(html) as { fold?: Fold }).fold;

    const long = compileHtmlPage(reference(2, 40), DEFAULT_PAGE_THEME);
    const fold = foldOf(long.html);
    expect(fold).not.toHaveProperty('terms');
    expect(fold?.procedures).toBeGreaterThanOrEqual(3);
    expect(fold?.procedures).toBeLessThanOrEqual(38);
    expect(long.height).toBeLessThanOrEqual(2000);
    expect(compileHtmlPage({ ...reference(2, 40), fold } as TPageData, DEFAULT_PAGE_THEME).height).toBe(long.height);

    const both = compileHtmlPage(reference(40, 40), DEFAULT_PAGE_THEME);
    const shared = foldOf(both.html)!;
    expect(shared.terms).toBeGreaterThanOrEqual(3);
    expect(shared.procedures).toBeGreaterThanOrEqual(3);
    expect(Math.abs(shared.terms! - shared.procedures!)).toBeLessThanOrEqual(1);
    expect(both.height).toBeLessThanOrEqual(2000);

    for (const termCount of [4, 20, 30]) {
      const page = foldOf(compileHtmlPage(reference(termCount, 1), DEFAULT_PAGE_THEME).html);
      if (page?.terms !== undefined) expect(page.terms).toBeLessThanOrEqual(termCount - 2);
      expect(page?.procedures).toBeUndefined();
    }
    expect(() =>
      compileHtmlPage({ ...reference(2, 4), fold: { procedures: 3 } } as TPageData, DEFAULT_PAGE_THEME)
    ).toThrow();
    expect(pageData(compileHtmlPage(reference(2, 3), DEFAULT_PAGE_THEME).html)).not.toHaveProperty('fold');
    expect(pageData(compileHtmlPage(reference(2, 40), { css: '', heights: {} }).html)).not.toHaveProperty('fold');
  });

  it('makes a course map taller than its frame an accordion and sizes the frame for it', () => {
    const map = (count: number) =>
      ({
        ...PAGE_FIXTURES.map.small,
        sections: Array.from({ length: 6 }, (_, section) => ({
          title: `Part ${section + 1} of the course`,
          lessons: Array.from({ length: count }, (_, index) => ({
            id: `l${section}-${index}`,
            title: `Lesson ${index + 1} on the workspace and its boards`,
            points: ['Explain what the workspace holds.'],
            terms: ['Board']
          }))
        }))
      }) as TPageData;

    const tall = compileHtmlPage(map(5), DEFAULT_PAGE_THEME);
    expect(pageData(tall.html)).toMatchObject({ accordion: true });
    expect(tall.height).toBeLessThan(2000);
    expect(pageData(compileHtmlPage(map(1), DEFAULT_PAGE_THEME).html)).not.toHaveProperty('accordion');
    expect(pageData(compileHtmlPage(map(5), { css: '', heights: {} }).html)).not.toHaveProperty('accordion');
  });

  it('builds a dashboard of one or more tables sharing their measures, titled by a short caption, else its lesson', () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.dashboard) throw new Error('html builds dashboards');
    const columns = [
      { measure: 'Users', unit: '' },
      { measure: 'Price', unit: '€' }
    ];
    const plans = {
      caption: 'Plans',
      label: 'Plan',
      columns,
      rows: [
        { label: 'Basic', values: [1250, 5] },
        { label: 'Pro', values: [3400, 20] },
        { label: 'Team', values: [900, 12] }
      ]
    };
    const europe = { ...plans, caption: 'Plans in Europe', rows: plans.rows.slice(0, 2) };

    const one = page.pages.dashboard([plans]);
    expect(one).toEqual({
      kind: 'dashboard',
      title: 'Plans',
      groups: [
        {
          id: 'g1',
          rows: ['Basic', 'Pro', 'Team'],
          measures: [
            { id: 'm1', name: 'Users', values: [1250, 3400, 900], shown: ['1250', '3400', '900'] },
            { id: 'm2', name: 'Price', values: [5, 20, 12], shown: ['€5', '€20', '€12'] }
          ]
        }
      ]
    });
    expect(page.validate(one!)).toEqual([]);

    const merged = page.pages.dashboard([plans, europe]);
    expect(merged).toMatchObject({
      groups: [
        { id: 'g1', name: 'Plans' },
        { id: 'g2', name: 'Plans in Europe' }
      ]
    });
    expect(merged).not.toHaveProperty('title');
    expect(page.validate(merged!)).toEqual([]);
    expect(page.pages.dashboard([{ ...plans, caption: 'x'.repeat(61) }])).not.toHaveProperty('title');
    expect(
      page.pages.dashboard([
        { ...plans, columns: [columns[0]], rows: plans.rows.map((row) => ({ ...row, values: [row.values[0]] })) }
      ])
    ).toBeNull();
    expect(page.pages.dashboard([])).toBeNull();

    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'block', blockType: 'html', input: one!, citations: [CITATION] },
      { type: 'block', blockType: 'html', input: { kind: 'dashboard', groups: [] }, citations: [] },
      { type: 'block', blockType: 'html', input: merged!, citations: [CITATION] }
    ];
    const draft = toCourseImportDraft(pkg, 'dashboards');
    const pages = draft.lessons[1].blocks ?? [];
    expect(pages.flatMap((block) => ('page' in block ? [block.page.name] : []))).toEqual([
      'Plans',
      pkg.courses[0].sections[1].lessons[0].title
    ]);
    expect(draft.warnings.filter((warning) => warning.code === 'page-dropped')).toMatchObject([
      { blockType: 'html:dashboard' }
    ]);
  });

  it('shows a page with the English labels of its kind when the package labels lack them', () => {
    const { tryit, ...pages } = ENGLISH_PACKAGE_LABELS.pages!;
    const pkg = learningPackage({ labels: { ...ENGLISH_PACKAGE_LABELS, pages } });
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'block', blockType: 'html', input: PAGE_FIXTURES.tryit.small, citations: [] }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const html = (draft.lessons[1].blocks ?? []).find((block) => 'page' in block);
    if (!html || !('page' in html)) throw new Error('the try-it page is an HTML page draft');

    expect(pageData(html.page.html)).toMatchObject({ kind: 'tryit', labels: tryit });
    expect(draft.warnings.filter((warning) => warning.code === 'page-dropped')).toEqual([]);
  });

  it("compiles a page with the default theme when the organisation's theme would make it too large", () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.map) throw new Error('html builds course maps');
    const map = page.pages.map({
      title: 'Dashboards',
      sections: [
        { title: 'Boards', lessons: [{ title: 'Build a board', points: ['Build a board.'], terms: ['Board'] }] },
        { title: 'Widgets', lessons: [{ title: 'Add widgets', points: [], terms: [] }] }
      ]
    });
    const pkg = learningPackage();
    pkg.courses[0].sections[0].lessons[0].blocks = [{ type: 'block', blockType: 'html', input: map, citations: [] }];
    const htmlOf = (theme: { css: string; heights: Record<string, Record<string, number>> }) =>
      toCourseImportDraft(pkg, 'dashboards', theme)
        .lessons.flatMap((lesson) => lesson.blocks ?? [])
        .flatMap((block) => ('page' in block ? [block.page.html] : []));

    const [themed] = htmlOf({ css: '.cio-page{color:#123456}', heights: {} });
    const [tooLarge] = htmlOf({ css: `.cio-page{color:#123456}/*${'x'.repeat(47_000)}*/`, heights: {} });

    expect(themed).toContain('#123456');
    expect(tooLarge).not.toContain('#123456');
    expect(tooLarge).toBe(htmlOf(DEFAULT_PAGE_THEME)[0]);

    const codesOf = (css: string) =>
      toCourseImportDraft(pkg, 'dashboards', { css, heights: {} }).warnings.map((warning) => warning.code);
    expect(codesOf('.cio-page{color:#123456}')).not.toContain('page-default-theme');
    expect(codesOf(`.cio-page{color:#123456}/*${'x'.repeat(47_000)}*/`)).toContain('page-default-theme');
  });

  it('checks a stored theme every time it is inlined, and shows the page with the default theme when it fails', () => {
    const [data] = Object.values(PAGE_FIXTURES.practice) as TPageData[];
    const refused = { css: '.cio-meaning{clip-path:inset(50%)}', heights: DEFAULT_PAGE_THEME.heights };

    expect(() => compileHtmlPage(data, refused)).toThrow('the property "clip-path"');
    expect(compileHtmlPage(data, { css: '.cio-page {\n  color: #123456;\n}', heights: {} }).html).toContain(
      '<style>.cio-page{color:#123456}</style>'
    );

    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.practice) throw new Error('html builds the matching game');
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      {
        type: 'block',
        blockType: 'html',
        input: page.pages.practice([
          [
            { term: 'Board', meaning: 'A page of charts.' },
            { term: 'Widget', meaning: 'One chart on a page.' },
            { term: 'Filter', meaning: 'Narrows what every chart shows.' }
          ]
        ]),
        citations: []
      }
    ];
    const draft = toCourseImportDraft(pkg, 'dashboards', refused);
    const [html] = draft.lessons
      .flatMap((lesson) => lesson.blocks ?? [])
      .flatMap((block) => ('page' in block ? [block.page.html] : []));

    expect(html).not.toContain('clip-path');
    expect(draft.warnings.map((warning) => warning.code)).toContain('page-default-theme');
  });

  it('leaves whole entries out of a quick reference from the end of the course order until it fits, and says how many', () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.reference) throw new Error('html builds quick references');
    const pkg = learningPackage();
    const [first, last] = pkg.courses[0].sections.map((section) => section.lessons[0].title);
    const steps = Array.from({ length: 20 }, (_, index) => ({ heading: `Step ${index + 1}`, body: 'x'.repeat(700) }));
    const reference = page.pages.reference({
      terms: [{ term: 'Board', meaning: 'A page of charts.', lesson: last }],
      procedures: [last, last, first, first].map((lesson, index) => ({
        title: `Procedure ${index + 1}`,
        lesson,
        steps
      })),
      tables: []
    });
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'block', blockType: 'html', input: reference, citations: [] }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const [html] = draft.lessons
      .flatMap((lesson) => lesson.blocks ?? [])
      .flatMap((block) => ('page' in block ? [block.page.html] : []));

    expect(new TextEncoder().encode(html).length).toBeLessThanOrEqual(PAGE_MAX_BYTES);
    expect(pageData(html)).toMatchObject({
      terms: [{ term: 'Board' }],
      procedures: [{ title: 'Procedure 3' }, { title: 'Procedure 4' }]
    });
    expect(draft.warnings.filter((warning) => warning.code === 'page-entries-left-out')).toMatchObject([
      { blockType: 'html:reference', entriesLeftOut: 2 }
    ]);
    expect(draft.warnings.map((warning) => warning.code)).not.toContain('page-dropped');
  });

  it('compiles quick references the size of the two rakenapp.com ones it used to drop whole, even with the largest theme', () => {
    const [base] = Object.values(PAGE_FIXTURES.reference) as Array<Extract<TPageData, { kind: 'reference' }>>;
    const theme = {
      css: `.cio-page{color:#123456}/*${'x'.repeat(PAGE_THEME_MAX_BYTES - 40)}*/`,
      heights: DEFAULT_PAGE_THEME.heights
    };
    const bytes = (html: string) => new TextEncoder().encode(html).length;

    for (const size of [30_475, 35_128]) {
      const data = { ...base, terms: [], tables: [], procedures: [] as typeof base.procedures };
      do {
        const id = `r${data.procedures.length + 1}`;
        data.procedures.push({ id, title: id, lesson: 'Lesson', steps: [{ heading: 'Open', body: 'x'.repeat(700) }] });
      } while (bytes(compileHtmlPage(data, DEFAULT_PAGE_THEME).html) < size);
      const fitted = fitHtmlPage(data, theme);

      expect(fitted.left).toBe(0);
      expect(bytes(fitted.html)).toBeLessThanOrEqual(PAGE_MAX_BYTES);
    }
  });

  it('fits a course map and a recap the same way, keeping their first lessons and sections', () => {
    const [map] = Object.values(PAGE_FIXTURES.map) as Array<Extract<TPageData, { kind: 'map' }>>;
    const [recap] = Object.values(PAGE_FIXTURES.recap) as Array<Extract<TPageData, { kind: 'recap' }>>;
    const theme = {
      css: `.cio-page{color:#123456}/*${'x'.repeat(PAGE_THEME_MAX_BYTES - 40)}*/`,
      heights: DEFAULT_PAGE_THEME.heights
    };
    const points = Array.from({ length: 8 }, (_, index) => `${index} ${'x'.repeat(290)}`);
    const terms = Array.from({ length: 12 }, (_, index) => `${index} ${'x'.repeat(70)}`);
    const sections = Array.from({ length: 12 }, (_, section) => ({
      title: `Section ${section + 1}`,
      lessons: Array.from({ length: 8 }, (_, lesson) => ({
        id: `s${section + 1}l${lesson + 1}`,
        title: `Lesson ${lesson + 1}`,
        points: points.slice(0, 3),
        terms: terms.slice(0, 6)
      }))
    }));

    const fittedMap = fitHtmlPage({ ...map, sections }, theme);
    const fittedRecap = fitHtmlPage(
      { ...recap, sections: sections.map(({ title }) => ({ title, points, terms })), outcomes: points },
      theme
    );

    for (const fitted of [fittedMap, fittedRecap]) {
      expect(fitted.left).toBeGreaterThan(0);
      expect(new TextEncoder().encode(fitted.html).length).toBeLessThanOrEqual(PAGE_MAX_BYTES);
    }
    const mapShown = pageData(fittedMap.html) as Extract<TPageData, { kind: 'map' }>;
    const recapShown = pageData(fittedRecap.html) as Extract<TPageData, { kind: 'recap' }>;
    expect(fittedMap.total).toBe(96);
    expect(mapShown.sections.flatMap((section) => section.lessons).map((lesson) => lesson.id)).toEqual(
      sections.flatMap((section) => section.lessons.map((lesson) => lesson.id)).slice(0, 96 - fittedMap.left)
    );
    expect(fittedRecap.total).toBe(12);
    expect(recapShown.sections.map((section) => section.title)).toEqual(
      sections.slice(0, 12 - fittedRecap.left).map((section) => section.title)
    );
  });

  it('drops a page that cannot be compiled within the limit with its own warning', () => {
    const cell = (index: number) => `${'x'.repeat(76)}${String(index).padStart(4, '0')}`;
    const dashboard = {
      kind: 'dashboard',
      groups: Array.from({ length: 8 }, (_, group) => ({
        id: `g${group + 1}`,
        name: cell(group),
        rows: Array.from({ length: 20 }, (_, row) => cell(row)),
        measures: Array.from({ length: 6 }, (_, measure) => ({
          id: `m${measure + 1}`,
          name: cell(measure),
          values: Array.from({ length: 20 }, () => 123456.78),
          shown: Array.from({ length: 20 }, () => '$123456.78')
        }))
      }))
    };
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      { type: 'block', blockType: 'html', input: dashboard, citations: [] }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');

    expect((draft.lessons[1].blocks ?? []).map((block) => block.type)).toEqual(['note', 'note']);
    expect(draft.warnings).toMatchObject([{ code: 'page-dropped', blockType: 'html:dashboard', severity: 'warning' }]);
  });

  it("compiles every page kind with its data in one escaped element, the kind's script after it, within the size limit", () => {
    for (const kind of PAGE_KINDS) {
      for (const data of Object.values(PAGE_FIXTURES[kind]) as TPageData[]) {
        const compiled = compileHtmlPage(data, DEFAULT_PAGE_THEME);
        const at = compiled.html.indexOf('<script type="application/json" id="page-data">');

        expect(new TextEncoder().encode(compiled.html).length + PAGE_THEME_MAX_BYTES).toBeLessThanOrEqual(
          PAGE_MAX_BYTES
        );
        expect(compiled.html.match(/id="page-data"/g)).toHaveLength(1);
        expect(at).toBe(compiled.html.search(/<script\b/i));
        expect(pageData(compiled.html)).toEqual(data);
        expect(compiled.html.match(/<\/script>/gi)).toHaveLength(2);
        expect(compiled.height).toBeGreaterThanOrEqual(160);
      }
    }
    expect(() =>
      compileHtmlPage({ ...PAGE_FIXTURES.dashboard.small, groups: [] } as TPageData, DEFAULT_PAGE_THEME)
    ).toThrow();
  });

  it('allows a pie chart only for shares of one total and a line chart only for points in time', () => {
    const chart = courseBuilderBlockCatalogue().find((entry) => entry.type === 'chart')!;
    if (chart.by !== 'writer' || chart.check !== 'figures' || !chart.figures)
      throw new Error('chart is checked by its figures');
    const input = (type: string, ...points: Array<[string, number]>) => ({
      title: 'Tickets',
      type,
      points: points.map(([label, value], index) => ({ id: `p${index}`, label, value }))
    });

    expect(chart.figures(input('pie', ['Email', 45], ['Chat', 30], ['Phone', 25]), { unit: '%', text: '' })).toEqual(
      []
    );
    expect(chart.figures(input('pie', ['Email', 45], ['Chat', 30]), { unit: '%', text: '' })[0]).toMatch(
      /use a bar chart$/
    );
    expect(
      chart.figures(input('donut', ['Email', 450], ['Chat', 300]), { unit: '', text: 'Of the total of 750 tickets' })
    ).toEqual([]);
    expect(
      chart.figures(input('line', ['Q1 2025', 4], ['Q2 2025', 6], ['Q3 2025', 9]), { unit: '', text: '' })
    ).toEqual([]);
    expect(chart.figures(input('line', ['Q2 2025', 4], ['Q1 2025', 6]), { unit: '', text: '' })[0]).toMatch(
      /bar chart$/
    );
    expect(chart.figures(input('line', ['Email', 4], ['Chat', 6]), { unit: '', text: '' })[0]).toMatch(/bar chart$/);
    expect(chart.figures(input('bar', ['Email', 4]), { unit: '', text: '' })).toEqual([
      'a chart needs at least 2 values'
    ]);
  });

  it('stores the https screenshots shown on a step or a tab in the block, and leaves out one that is not https', () => {
    const catalogue = courseBuilderBlockCatalogue();
    const image = (item: number, url: string) => ({
      item,
      url,
      sourceUrl: CITATION.pageUrl,
      alt: 'Board',
      citation: CITATION
    });
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      {
        type: 'block',
        blockType: 'process',
        input: CATALOGUE_SAMPLES.process!,
        citations: [CITATION],
        images: [
          image(1, 'https://cdn.acme.com/new-chart.png'),
          image(0, 'http://cdn.acme.com/open.png'),
          image(5, 'https://cdn.acme.com/unused.png')
        ]
      },
      {
        type: 'block',
        blockType: 'tabs',
        input: CATALOGUE_SAMPLES.tabs!,
        citations: [CITATION],
        images: [image(0, 'https://cdn.acme.com/web.png')]
      }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const blocks = draft.lessons[1].blocks ?? [];
    const [process, tabs] = blocks.filter((block) => block.type !== 'note').map(dataOf);

    expect(
      catalogue.filter((entry) => entry.by === 'writer' && entry.withItemImage).map((entry) => entry.type)
    ).toEqual(['tabs', 'process']);
    expect(blocks.map((block) => block.type)).toEqual(['note', 'process', 'tabs', 'note']);
    expect(process).toMatchObject({
      steps: [{ id: 'a' }, { id: 'b', imageUrl: 'https://cdn.acme.com/new-chart.png' }]
    });
    expect(process).not.toHaveProperty('steps.0.imageUrl');
    expect(tabs).toMatchObject({
      tabs: [
        { id: 'web', media: { kind: 'image', data: { url: 'https://cdn.acme.com/web.png', alt: 'Board' } } },
        { id: 'mobile' }
      ]
    });
    expect(draft.lessonLanguages[1].content).toContain('<img src="https://cdn.acme.com/new-chart.png" alt="Board">');
    expect(draft.lessonLanguages[1].content).not.toContain('http://cdn.acme.com/open.png');
    expect(draft.lessonLanguages[1].content).not.toContain('https://cdn.acme.com/unused.png');
    expect(draft.warnings.filter((warning) => warning.code === 'lesson-block-dropped')).toEqual([]);
  });

  it('classifies every block type, with a reason for each the builder never makes', () => {
    for (const type of BLOCK_TYPES) {
      const policy = COURSE_BUILDER_BLOCKS[type];
      if (policy.via === 'none') expect(policy.reason, type).not.toBe('');
      if (policy.via === 'catalogue') expect(getBlockAgentAuthoring(type), type).not.toBeNull();
    }
    expect(BLOCK_TYPES.filter((type) => COURSE_BUILDER_BLOCKS[type].via === 'native').sort()).toEqual([
      'image',
      'note',
      'video'
    ]);
  });

  it('leaves out plain-http images, which an https dashboard would block as mixed content', () => {
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      {
        type: 'image',
        url: 'http://cdn.acme.com/chart.png',
        sourceUrl: 'https://acme.com/docs/charts',
        alt: 'Chart',
        citation: CITATION
      },
      {
        type: 'image',
        url: 'http://localhost:8333/media/chart.png',
        sourceUrl: 'https://acme.com/docs/charts',
        alt: '',
        citation: CITATION
      }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const blocks = draft.lessons[1].blocks ?? [];

    expect(blocks.map((block) => block.type)).toEqual(['note', 'image', 'note']);
    expect(blocks[1]).toMatchObject({ data: { url: 'http://localhost:8333/media/chart.png' } });
    expect(draft.lessonLanguages[1].content).not.toContain('http://cdn.acme.com');
    expect(draft.warnings.filter((warning) => warning.code === 'lesson-image-dropped')).toEqual([
      expect.objectContaining({ message: expect.stringContaining('http://cdn.acme.com/chart.png') })
    ]);
  });

  it('drops a catalogued block whose input is not valid before applying its screenshots, with a warning', () => {
    const pkg = learningPackage();
    pkg.courses[0].sections[1].lessons[0].blocks = [
      { type: 'text', html: '<p>Before.</p>', citations: [CITATION] },
      {
        type: 'block',
        blockType: 'process',
        input: {},
        citations: [CITATION],
        images: [
          {
            item: 0,
            url: 'https://cdn.acme.com/open.png',
            sourceUrl: CITATION.pageUrl,
            alt: 'Board',
            citation: CITATION
          }
        ]
      }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');

    expect((draft.lessons[1].blocks ?? []).map((block) => block.type)).toEqual(['note', 'note']);
    expect(draft.warnings.filter((warning) => warning.code === 'lesson-block-dropped')).toHaveLength(1);
  });

  it('turns blocks into one lesson body, starting headings at h3 and ending with the source link', () => {
    const body = toCourseImportDraft(learningPackage(), 'dashboards').lessonLanguages[0].content;

    expect(body).toContain('<h3>One board</h3>');
    expect(body).not.toMatch(/<h[12]\b/);
    expect(body).toContain('<img src="https://cdn.acme.com/dashboard.png" alt="Dashboard overview">');
    expect(body).toContain('<figcaption>Dashboard overview</figcaption>');
    expect(body).toMatch(/<blockquote><p><strong>Tip<\/strong><\/p>/);
    expect(body).not.toContain('youtube');
    expect(body.trimEnd().endsWith('</p>')).toBe(true);
    expect(body).toContain('<strong>Source:</strong> <a href="https://acme.com/docs/dashboards">');
  });

  it('attaches section checks to their section and places the final quiz and practice task at the top level', () => {
    const draft = toCourseImportDraft(learningPackage(), 'dashboards');
    const exercises = draft.exercises ?? [];

    expect(
      exercises.map((exercise) => [exercise.externalId, exercise.sectionExternalId ?? null, exercise.order])
    ).toEqual([
      ['s1-check', 's1', 1],
      ['final-quiz', null, 3],
      ['practice', null, 4]
    ]);
    expect(exercises[0].title).toBe('Check: Understanding dashboards');
    expect(exercises[0].questions?.[0]).toMatchObject({
      questionTypeId: QUESTION_TYPE.RADIO,
      points: 1,
      order: 1
    });
    expect(exercises[2].questions?.[0].questionTypeId).toBe(QUESTION_TYPE.LINK);
  });

  it('cites every page a course draws on, once', () => {
    const draft = toCourseImportDraft(learningPackage(), 'dashboards');

    expect(draft.sourceReferences).toEqual([
      { type: 'website', label: 'https://acme.com/docs/dashboards' },
      { type: 'website', label: 'https://acme.com/docs/charts' }
    ]);
  });

  it('maps every supported question type to its ClassroomIO id', () => {
    const pkg = learningPackage();
    pkg.courses[0].finalQuiz = [
      {
        type: 'multiple',
        prompt: 'Which two are pinned?',
        points: 2,
        options: [
          { label: 'Revenue', correct: true },
          { label: 'Headcount', correct: true },
          { label: 'Billing', correct: false }
        ],
        supportBlockIds: ['abcd1234-0-ef567890'],
        bloom: 'analyse'
      },
      {
        type: 'true-false',
        prompt: 'A dashboard refreshes every minute.',
        points: 1,
        answer: true,
        options: [
          { label: 'True', correct: true },
          { label: 'False', correct: false }
        ],
        supportBlockIds: ['abcd1234-1-ef567890'],
        bloom: 'understand'
      },
      {
        type: 'ordering',
        prompt: 'Put the steps in order',
        points: 1,
        options: [],
        orderedSteps: ['Open the board', 'Choose New chart'],
        supportBlockIds: ['abcd1234-2-ef567890'],
        bloom: 'apply'
      },
      {
        type: 'text',
        prompt: 'Describe your first chart',
        points: 1,
        options: [],
        supportBlockIds: ['abcd1234-3-ef567890'],
        bloom: 'apply'
      },
      {
        type: 'matching',
        prompt: 'Match each term',
        points: 1,
        options: [],
        pairs: [
          { term: 'Board', definition: 'A group of charts' },
          { term: 'Chart', definition: 'One metric' }
        ],
        supportBlockIds: ['abcd1234-4-ef567890'],
        bloom: 'understand'
      }
    ];

    const draft = toCourseImportDraft(pkg, 'dashboards');
    const quiz = (draft.exercises ?? []).find((exercise) => exercise.externalId === 'final-quiz');

    expect(quiz?.questions?.map((question) => question.questionTypeId)).toEqual([
      QUESTION_TYPE.CHECKBOX,
      QUESTION_TYPE.TRUE_FALSE,
      QUESTION_TYPE.ORDERING,
      QUESTION_TYPE.TEXTAREA
    ]);
    expect(quiz?.questions?.[1].settings).toEqual({ correctValue: true });
    expect(quiz?.questions?.[2].settings).toEqual({ items: ['Open the board', 'Choose New chart'] });
    expect(draft.warnings.map((warning) => warning.code)).toContain('matching-question-dropped');
  });

  it('keys a true/false question by its answer, whatever language its labels are in', () => {
    const pkg = learningPackage({ locale: 'fr' });
    const statement = (answer: boolean): QuizQuestion => ({
      type: 'true-false',
      prompt: 'Un tableau de bord se met à jour chaque minute.',
      points: 1,
      answer,
      options: [
        { label: 'Vrai', correct: answer },
        { label: 'Faux', correct: !answer }
      ],
      supportBlockIds: ['abcd1234-1-ef567890'],
      bloom: 'understand'
    });
    pkg.courses[0].finalQuiz = [statement(true), statement(false)];

    const quiz = (toCourseImportDraft(pkg, 'dashboards').exercises ?? []).find(
      (exercise) => exercise.externalId === 'final-quiz'
    );

    expect(quiz?.questions?.map((question) => question.settings)).toEqual([
      { correctValue: true },
      { correctValue: false }
    ]);
    expect(quiz?.questions?.[0].options?.map((option) => option.isCorrect)).toEqual([true, false]);
    expect(quiz?.questions?.flatMap((question) => question.options?.map((option) => option.label))).toEqual([
      'Vrai',
      'Faux',
      'Vrai',
      'Faux'
    ]);
  });

  it('answers the exercise rules the product applies when it saves a question', () => {
    const quiz = (toCourseImportDraft(learningPackage(), 'dashboards').exercises ?? []).find(
      (exercise) => exercise.externalId === 'final-quiz'
    );

    expect(quiz?.questions).toHaveLength(1);
    for (const question of quiz?.questions ?? []) {
      expect(getQuestionOptionIssues(question)).toEqual([]);
    }
  });

  it('imports a package in a locale ClassroomIO does not speak as English, and says so', () => {
    const draft = toCourseImportDraft(learningPackage({ locale: 'zh' }), 'dashboards');

    expect(draft.course.locale).toBe('en');
    expect(draft.warnings.map((warning) => warning.code)).toContain('locale-not-supported');
  });

  it('throws for a course the package does not carry', () => {
    expect(() => toCourseImportDraft(learningPackage(), 'missing')).toThrow(/no course "missing"/);
  });

  it('converts every course, one draft each', () => {
    const drafts = toCourseImportDrafts(learningPackage());

    expect(drafts.map((draft) => draft.course.title)).toEqual(['Read a dashboard', 'Schedule a report']);
  });

  it('keeps each course with a repeated key, and refuses to pick one by key', () => {
    const pkg = learningPackage();
    const repeated = { ...pkg.courses[0], title: 'Read a dashboard again' };
    const keyed = { ...pkg, courses: [pkg.courses[0], repeated] };

    expect(toCourseImportDrafts(keyed).map((draft) => draft.course.title)).toEqual([
      'Read a dashboard',
      'Read a dashboard again'
    ]);
    expect(() => toCourseImportDraft(keyed, repeated.key)).toThrow(/more than one course/);
  });
  it('writes every fixed label in the course language the package carries', () => {
    const labels = {
      source: 'Source',
      note: 'Remarque',
      tip: 'Astuce',
      warning: 'Attention',
      sectionCheck: 'Vérification : {section}',
      finalQuiz: '{course} : quiz final',
      practice: '{course} : à pratiquer dans votre compte',
      outcomes: 'Vous saurez :'
    };
    const draft = toCourseImportDraft(learningPackage({ locale: 'fr', labels }), 'dashboards');
    const titles = (draft.exercises ?? []).map((exercise) => exercise.title);

    expect(titles).toEqual([
      'Vérification : Understanding dashboards',
      'Read a dashboard : quiz final',
      'Read a dashboard : à pratiquer dans votre compte'
    ]);
    expect(draft.course.description).toContain('Vous saurez :');
    expect(draft.lessonLanguages[0].content).toContain('<strong>Astuce</strong>');
    expect(JSON.stringify(draft)).not.toMatch(/You'll be able to|final quiz|Check: /);
  });
});

function packageWith(courseTitle: string, provider: string): LearningPackage {
  return {
    version: '1.0',
    labels: ENGLISH_PACKAGE_LABELS,
    locale: 'en',
    courses: [
      {
        key: 'course',
        title: courseTitle,
        description: 'What the course covers.',
        audience: 'Operations managers',
        outcomes: [],
        sections: [
          {
            key: 'section',
            title: 'Section',
            lessons: [
              {
                key: 'lesson',
                title: 'Lesson',
                sourceUrls: ['https://acme.com/docs/dashboards'],
                blocks: [
                  {
                    type: 'text',
                    html: '<H2>Overview</H2><p>Dashboards group the numbers.</p>',
                    citations: [CITATION]
                  },
                  {
                    type: 'video',
                    provider,
                    url: 'https://videos.acme.com/intro.mp4',
                    title: 'Intro',
                    citation: CITATION
                  }
                ]
              }
            ],
            check: []
          }
        ],
        finalQuiz: [
          {
            type: 'single',
            prompt: 'What does a dashboard group?',
            points: 1,
            options: [
              { label: 'Numbers', correct: true },
              { label: 'Users', correct: false },
              { label: 'Invoices', correct: false }
            ],
            supportBlockIds: ['abcd1234-0-ef567890'],
            bloom: 'apply'
          }
        ],
        practiceTasks: []
      }
    ],
    report: { sources: [] }
  } as unknown as LearningPackage;
}

describe('course builder export text handling', () => {
  it('demotes headings whatever their case', () => {
    const draft = toCourseImportDraft(packageWith('Dashboards', 'YouTube'), 'course');

    expect(draft.lessonLanguages[0].content).toContain('<h3>Overview</h3>');
    expect(draft.lessonLanguages[0].content).not.toMatch(/<h2/i);
  });

  it('keeps a course title with replacement patterns as written', () => {
    const draft = toCourseImportDraft(packageWith('R$&D', 'YouTube'), 'course');

    expect(draft.exercises?.[0].title).toContain('R$&D');
  });

  it('treats a provider named like an object property as generic', () => {
    const draft = toCourseImportDraft(packageWith('Dashboards', 'Constructor'), 'course');

    expect(draft.lessons[0].videos).toEqual([{ type: 'generic', link: 'https://videos.acme.com/intro.mp4' }]);
  });
});
