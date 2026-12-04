import { describe, expect, it } from 'vitest';

import {
  courseBuilderBlockCatalogue,
  ENGLISH_PACKAGE_LABELS,
  toCourseImportDraft,
  toCourseImportDrafts,
  type LearningPackage,
  type QuizQuestion
} from '@cio/core/services/course-builder/export';
import {
  BLOCK_TYPES,
  COURSE_BUILDER_BLOCKS,
  getBlockAgentAuthoring,
  parseBlockData,
  type TBlockType
} from '@cio/utils/validation/block';
import { QUESTION_TYPE } from '@cio/utils/validation/constants';
import { ZCourseImportDraftPayload } from '@cio/utils/validation';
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

    expect(catalogue.map((entry) => [entry.type, entry.by, entry.by === 'writer' ? entry.check : entry.from])).toEqual([
      ['chart', 'writer', 'figures'],
      ['flashcards', 'quiz', 'pairs'],
      ['tabs', 'writer', 'claims'],
      ['multiple_choice', 'quiz', 'question'],
      ['process', 'writer', 'claims']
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

    expect(catalogue.map((entry) => entry.type).sort()).toEqual([...catalogued].sort());
    for (const type of catalogued) {
      const sample = CATALOGUE_SAMPLES[type];
      const entry = catalogue.find((candidate) => candidate.type === type)!;
      const agent = getBlockAgentAuthoring(type)!;

      expect(sample, `a sample input for ${type}`).toBeDefined();
      expect(entry.inputSchema).toMatchObject({ type: 'object' });
      expect(entry.validate(sample!), type).toEqual([]);
      expect(stored.find((block) => block.type === type)?.data, type).toEqual(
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
      ]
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
    expect(blocks[1].data).toMatchObject({
      question: 'Where do you add a chart?',
      correctOptionId: 'option-2',
      options: [
        { id: 'option-1', text: 'In settings' },
        { id: 'option-2', text: 'On a board' },
        { id: 'option-3', text: 'In the inbox' }
      ]
    });
    expect(blocks[2].data).toEqual({
      cards: [
        { id: 'card-1', question: 'Board', answer: 'A page of charts.' },
        { id: 'card-2', question: 'Widget', answer: 'One chart on a board.' }
      ]
    });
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
    const [process, tabs] = blocks.filter((block) => block.type !== 'note').map((block) => block.data);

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
