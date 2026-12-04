import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import type { CorpusBlock } from '../corpus/types';
import type { FetchResponse } from '../fetch/types';
import {
  BudgetExceededError,
  ModelTruncatedError,
  type CitedTextPart,
  type LlmRequest,
  type SourceSpan
} from '../llm/types';
import { oembedInfo, withLessonMedia } from '../media/lesson-media';
import { ENGLISH_PACKAGE_LABELS, type LessonBlock, type QuizQuestion } from '../package/schema';
import { lessonSources, type SectionBrief } from '../plan/briefs';
import type { TaughtItem } from '../plan/lesson-spec';
import type { CoursePlan } from '../plan/sections';
import { RoutedClient } from '../llm/router';
import { conformSection } from './conform-section';
import {
  packageLabels,
  withoutUntaughtItems,
  withoutUntaughtQuestions,
  writeCourse,
  type WriteCourseInput
} from './course-writer';
import {
  briefBlocks,
  checkQuestions,
  courseQuizOf,
  finalQuestionShares,
  quizMaterial,
  reinforcementFrom,
  rewriteQuestion,
  SECTION_QUIZ_SYSTEM,
  sectionQuiz,
  lessonItemsSystem,
  withoutRetested,
  ZSectionQuizDraft,
  type QuestionDraft
} from './quizzes';
import { reinforcementAsk } from './reinforcement';
import { VISUALS_SYSTEM } from './visuals';
import {
  MARKER_WRITER_SYSTEM,
  sourceResults,
  toWrittenSection,
  writerSourceChars,
  writerSystem,
  writeSection,
  type CatalogueBlock
} from './section-writer';

const URL_A = 'https://acme.com/docs/meters';

function block(id: string, kind: CorpusBlock['kind'], text: string, extra: Partial<CorpusBlock> = {}): CorpusBlock {
  return { id, kind, text, headingPath: [], ...extra };
}

const METER_BLOCKS: CorpusBlock[] = [
  block('m-0', 'paragraph', 'A meter reports a reading every 15 minutes.'),
  block('m-1', 'step', 'Open Settings.', { stepNumber: 1 }),
  block('m-2', 'image', 'Settings menu', { imageUrl: 'https://acme.com/img/settings.png' }),
  block('m-3', 'step', 'Choose Add meter.', { stepNumber: 2 }),
  block('m-4', 'step', 'Save the meter.', { stepNumber: 3 }),
  block('m-5', 'image', 'Acme logo', { imageUrl: 'https://acme.com/img/brand.png' }),
  block('m-6', 'video', 'https://videos.example/embed/42')
];

function brief(key = 'add', lessons = ['what', 'how']): SectionBrief {
  return {
    courseKey: 'meters',
    courseTitle: 'Meters',
    section: { key, title: `Section ${key}`, objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
    lessons: lessons.map((lessonKey) => ({
      key: lessonKey,
      title: `Lesson ${lessonKey}`,
      sources: [{ pageId: 'meters', url: URL_A, title: 'Add a meter', contentHash: 'hash-a', blocks: METER_BLOCKS }]
    })),
    siblingTitles: ['Reports'],
    glossary: []
  };
}

function cite(start: number, end: number, index = 0): SourceSpan {
  return { sourceIndex: index, startBlockIndex: start, endBlockIndex: end };
}

function part(text: string, citations: SourceSpan[] = []): CitedTextPart {
  return { text, citations };
}

const WRITTEN: CitedTextPart[] = [
  part('## Lesson: what\n\nIn this lesson you learn about meters.\n\n'),
  part('A meter reports every 15 minutes.', [cite(0, 1)]),
  part('\n\n> Tip: Save before you leave. <script>x</script>', [cite(3, 4)]),
  part('\n\n[NOT IN SOURCES] Billing is not described.\n\n## Lesson: how\n\n### Add one\n\n'),
  part('1. Open Settings.\n2. Choose Add meter.', [cite(1, 3)])
];

describe('writing rules for product pages', () => {
  it('attributes vendor claims, bans superlatives and prices, and follows the source language', () => {
    expect(MARKER_WRITER_SYSTEM).toContain('quality, benefits or results is attributed to the organisation');
    expect(MARKER_WRITER_SYSTEM).toContain('Leave out superlatives, discounts, customer counts');
    expect(MARKER_WRITER_SYSTEM).toContain('in the language the sources are written in');
    expect(SECTION_QUIZ_SYSTEM).toContain('which button to click or what a screen looks like');
  });
});

const PROCESS_BLOCK: CatalogueBlock = {
  type: 'process',
  purpose: 'Numbered steps students go through one at a time.',
  inputSchema: { type: 'object', properties: { steps: { type: 'array' } }, required: ['steps'] },
  validate: (input) => (Array.isArray(input.steps) && input.steps.length ? [] : ['steps: at least one step']),
  by: 'writer',
  check: 'claims'
};

const QUESTION_BLOCK: CatalogueBlock = {
  type: 'multiple_choice',
  purpose: 'One question students check inside the lesson.',
  inputSchema: { type: 'object', properties: { question: { type: 'string' } } },
  validate: () => [],
  by: 'quiz',
  from: 'question',
  fromQuestion: (question) => ({ question: question.prompt })
};

describe('block catalogue', () => {
  it('leaves the writer prompt as it is without a catalogue, and lists each block with its schema otherwise', () => {
    expect(writerSystem([])).toBe(MARKER_WRITER_SYSTEM);

    const system = writerSystem([PROCESS_BLOCK]);
    expect(system.startsWith(MARKER_WRITER_SYSTEM)).toBe(true);
    expect(system).toContain('- block:process: Numbered steps students go through one at a time.');
    expect(system).toContain('"required":["steps"]');
  });

  it('never offers the writer a block type the quiz stage writes, and keeps a fenced one as text', () => {
    expect(writerSystem([PROCESS_BLOCK, QUESTION_BLOCK])).toBe(writerSystem([PROCESS_BLOCK]));
    expect(writerSystem([QUESTION_BLOCK])).toBe(MARKER_WRITER_SYSTEM);

    const parts = [
      part('## Lesson: what\n\n'),
      part('```block:multiple_choice\n{"question":"How often?"}\n```\nA meter reports every 15 minutes.', [cite(0, 1)])
    ];
    const [what] = toWrittenSection(parts, brief('add', ['what']), sourceResults(brief('add', ['what'])), 'now', [
      PROCESS_BLOCK,
      QUESTION_BLOCK
    ]).lessons;

    expect(what.blocks.map((block) => block.type)).toEqual(['text']);
  });

  it('sends the catalogue in the writer request only when the course context has one', async () => {
    const systems: string[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        systems.push(request.system);

        return [part('## Lesson: what\n\n'), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      }
    };
    const context = { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' };

    await writeSection(caller, context, brief('add', ['what']));
    await writeSection(caller, { ...context, blockCatalogue: [PROCESS_BLOCK] }, brief('add', ['what']));

    expect(systems[0]).toBe(MARKER_WRITER_SYSTEM);
    expect(systems[1]).toContain('block:process');
  });

  it('offers ready-made blocks built from a source table and turns a named one into its input', async () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'figures',
      fromTable: (table) => ({ title: table.measure, points: table.rows })
    };
    const plans = block(
      't-1',
      'table',
      '<table><tr><th>Plan</th><th>Users</th></tr><tr><td>Basic</td><td>1,250</td></tr><tr><td>Pro</td><td>3,400</td></tr></table>',
      { headingPath: ['Plans'] }
    );
    const withTable = (blocks: CorpusBlock[]): SectionBrief => ({
      ...brief('add', ['what']),
      lessons: [{ ...brief('add', ['what']).lessons[0], sources: [{ ...brief().lessons[0].sources[0], blocks }] }]
    });
    const outlines: string[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        outlines.push(request.content[2].type === 'text' ? request.content[2].text : '');

        return [
          part('## Lesson: what\n\n'),
          part('Pro has the most users.', [cite(1, 2)]),
          part('\n\n```block:chart\n{"candidate":"c1","title":"Users by plan"}\n```\n\n'),
          part('```block:chart\n{"candidate":"c9"}\n```')
        ];
      }
    };
    const context = { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' };
    const tabled = withTable([METER_BLOCKS[0], plans]);

    const section = await writeSection(caller, { ...context, blockCatalogue: [CHART] }, tabled);
    await writeSection(caller, context, tabled);
    await writeSection(caller, { ...context, blockCatalogue: [{ ...CHART, fromTable: undefined }] }, tabled);
    await writeSection(caller, { ...context, blockCatalogue: [CHART] }, withTable([METER_BLOCKS[0]]));
    await writeSection(caller, context, withTable([METER_BLOCKS[0]]));

    expect(outlines[0]).toContain(
      '\n\nBlocks built from the numbers of these source blocks, ready to show:\n- c1: block:chart from [1.2], "Plans — Users": Basic 1250; Pro 3400\n'
    );
    expect(outlines[0]).toContain('then {"candidate": "<id>"}, then ```.');
    expect(outlines[2]).toBe(outlines[1]);
    expect(outlines[3]).toBe(outlines[4]);
    expect(outlines[1]).not.toContain('ready to show');

    const charts = section.lessons[0].blocks.filter((entry) => entry.type === 'block');
    expect(charts).toEqual([
      {
        type: 'block',
        blockType: 'chart',
        input: {
          title: 'Users by plan',
          points: [
            { label: 'Basic', value: 1250 },
            { label: 'Pro', value: 3400 }
          ]
        },
        citations: [{ pageUrl: URL_A, blockIds: ['t-1'], contentHash: 'hash-a', fetchedAt: 'now' }]
      }
    ]);
    expect(section.issues).toContain(
      'Lesson what: The chart block names a candidate that is not offered for its type.'
    );
  });

  it("offers one page-entry dashboard for a page's tables sharing their measures, in place of their chart candidates", async () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'figures',
      fromTable: (table) => ({ title: table.measure, points: table.rows })
    };
    const PAGE: CatalogueBlock = {
      type: 'html',
      purpose: 'A page.',
      inputSchema: {},
      validate: () => [],
      by: 'page',
      check: 'figures',
      pages: { dashboard: (groups) => ({ groups }) }
    };
    const plans = block(
      't-1',
      'table',
      '<table><tr><th>Plan</th><th>Users</th><th>Seats</th><th>Price</th></tr><tr><td>Basic</td><td>1,250</td><td>5</td><td>$10</td></tr><tr><td>Pro</td><td>3,400</td><td>20</td><td>$30</td></tr><tr><td>Team</td><td>900</td><td>10</td><td>$20</td></tr></table>',
      { headingPath: ['Plans'] }
    );
    const europe = block(
      't-2',
      'table',
      '<table><tr><th>Plan</th><th>Users</th><th>Seats</th></tr><tr><td>Basic</td><td>1,100</td><td>4</td></tr><tr><td>Pro</td><td>3,000</td><td>18</td></tr></table>',
      { headingPath: ['Plans in Europe'] }
    );
    const withBlocks = (blocks: (typeof plans)[]): SectionBrief => ({
      ...brief('add', ['what']),
      lessons: [
        {
          ...brief('add', ['what']).lessons[0],
          sources: [{ ...brief().lessons[0].sources[0], blocks: [METER_BLOCKS[0], ...blocks] }]
        }
      ]
    });
    const tabled = withBlocks([plans, europe]);
    const outlines: string[] = [];
    const systems: string[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        systems.push(request.system);
        outlines.push(request.content[2].type === 'text' ? request.content[2].text : '');

        return [
          part('## Lesson: what\n\n'),
          part('Pro has the most users.', [cite(1, 2)]),
          part('\n\n```block:html\n{"candidate":"c1","title":"Plans at a glance"}\n```\n\n'),
          part('```block:html\n{"html":"<p>Free</p>"}\n```', [cite(1, 2)])
        ];
      }
    };
    const context = { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' };

    const section = await writeSection(caller, { ...context, blockCatalogue: [CHART, PAGE] }, tabled);
    await writeSection(
      caller,
      { ...context, blockCatalogue: [CHART, { ...PAGE, pages: { dashboard: () => null } }] },
      tabled
    );
    await writeSection(caller, { ...context, blockCatalogue: [CHART, PAGE] }, withBlocks([europe]));

    expect(systems[0]).toBe(writerSystem([CHART]));
    expect(outlines[0]).toContain(
      '\n- c1: block:html from [1.2], measures Users, Seats: "Plans" Basic 1250, 5; Pro 3400, 20; Team 900, 10 | "Plans in Europe" Basic 1100, 4; Pro 3000, 18\n- c2: block:chart from [1.2], "Plans — Price": Basic $10; Pro $30; Team $20\n'
    );
    expect(outlines[0]).not.toContain('"Plans — Users"');
    expect(outlines[0]).not.toContain('"Plans in Europe — Users"');
    expect(outlines[1]).toContain('- c1: block:chart from [1.2], "Plans — Users"');
    expect(outlines[1]).toContain('- c4: block:chart from [1.3], "Plans in Europe — Users"');
    expect(outlines[2]).not.toContain('block:html');
    expect(outlines[2]).toContain('- c1: block:chart from [1.2], "Plans in Europe — Users"');
    expect(section.lessons[0].blocks.filter((entry) => entry.type === 'block')).toEqual([
      {
        type: 'block',
        blockType: 'html',
        input: {
          groups: [
            {
              caption: 'Plans',
              label: 'Plan',
              columns: [
                { measure: 'Users', unit: '' },
                { measure: 'Seats', unit: '' }
              ],
              rows: [
                { label: 'Basic', values: [1250, 5] },
                { label: 'Pro', values: [3400, 20] },
                { label: 'Team', values: [900, 10] }
              ]
            },
            {
              caption: 'Plans in Europe',
              label: 'Plan',
              columns: [
                { measure: 'Users', unit: '' },
                { measure: 'Seats', unit: '' }
              ],
              rows: [
                { label: 'Basic', values: [1100, 4] },
                { label: 'Pro', values: [3000, 18] }
              ]
            }
          ]
        },
        citations: [{ pageUrl: URL_A, blockIds: ['t-1', 't-2'], contentHash: 'hash-a', fetchedAt: 'now' }]
      }
    ]);
    expect(section.issues).toEqual([
      'Lesson what: The html block names no offered candidate: show it only by naming an offered one.'
    ]);
  });

  it('never makes an uncited heading before a ready-made chart a text block of its own', () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'figures',
      fromTable: (table) => ({ title: table.measure, points: table.rows })
    };
    const plans = block(
      't-1',
      'table',
      '<table><tr><th>Plan</th><th>Users</th></tr><tr><td>Basic</td><td>1,250</td></tr><tr><td>Pro</td><td>3,400</td></tr></table>',
      { headingPath: ['Plans'] }
    );
    const tabled: SectionBrief = {
      ...brief('add', ['what']),
      lessons: [
        {
          ...brief('add', ['what']).lessons[0],
          sources: [{ ...brief().lessons[0].sources[0], blocks: [METER_BLOCKS[0], plans] }]
        }
      ]
    };
    const section = toWrittenSection(
      [
        part('## Lesson: what\n\n'),
        part('A meter reports every 15 minutes.', [cite(0, 1)]),
        part('\n\n### Users by plan\n\n```block:chart\n{"candidate":"c1"}\n```')
      ],
      tabled,
      sourceResults(tabled),
      'now',
      [CHART]
    );
    const blocks = section.lessons[0].blocks;

    expect(blocks.map((entry) => entry.type)).toEqual(['text', 'block']);
    expect(blocks[0]).toMatchObject({ html: expect.stringContaining('Users by plan') });
    expect(blocks.every((entry) => entry.type !== 'text' || entry.citations.length)).toBe(true);
  });

  it('turns a fenced block of a catalogued type into that block, citing the blocks its text cites', () => {
    const parts = [
      part('## Lesson: what\n\n'),
      part('A meter reports every 15 minutes.', [cite(0, 1)]),
      part('\n\n```block:process\n{"steps":[{"id":"a","heading":"Open","body":"Open Settings.', [cite(1, 2)]),
      part('"},{"id":"b","heading":"Add","body":"Choose Add meter.', [cite(2, 3)]),
      part('"}]}\n```\n\n## Lesson: how\n\n'),
      part('```block:process\n{"steps": [oops]}\n```\n\n'),
      part('Save the meter.', [cite(3, 4)])
    ];

    const section = toWrittenSection(parts, brief(), sourceResults(brief()), 'now', [PROCESS_BLOCK]);
    const [what, how] = section.lessons;

    expect(what.blocks[1]).toEqual({
      type: 'block',
      blockType: 'process',
      input: {
        steps: [
          { id: 'a', heading: 'Open', body: 'Open Settings.' },
          { id: 'b', heading: 'Add', body: 'Choose Add meter.' }
        ]
      },
      citations: [{ pageUrl: URL_A, blockIds: ['m-1', 'm-3'], contentHash: 'hash-a', fetchedAt: 'now' }],
      itemCitations: [
        [{ pageUrl: URL_A, blockIds: ['m-1'], contentHash: 'hash-a', fetchedAt: 'now' }],
        [{ pageUrl: URL_A, blockIds: ['m-3'], contentHash: 'hash-a', fetchedAt: 'now' }]
      ]
    });
    expect(how.blocks.map((block) => block.type)).toEqual(['text']);
    expect(section.issues).toEqual(['Lesson how: The process block is not one JSON object.']);
  });

  it('does not let a fenced block inherit the citations of the prose around it', () => {
    const parts = [
      part('## Lesson: what\n\n'),
      part('A meter reports every 15 minutes.', [cite(0, 1)]),
      part('\n```block:process\n{"steps": []}\n```')
    ];

    const section = toWrittenSection(parts, brief('add', ['what']), sourceResults(brief('add', ['what'])), 'now', [
      PROCESS_BLOCK
    ]);
    const [what] = section.lessons;

    expect(what.blocks.map((block) => block.type)).toEqual(['text']);
    expect(section.issues).toContain(
      'Lesson what: The process block cites nothing: end each sentence in it with the ids of the blocks that state it.'
    );
  });

  it('does not give the prose after an accepted block the citations of the block body', () => {
    const parts = [
      part('## Lesson: what\n\n'),
      part('```block:process\n{"steps":[{"id":"a","heading":"Open","body":"Open Settings.', [cite(0, 1)]),
      part('"}]}\n```\n'),
      part('An aside about meters.')
    ];

    const section = toWrittenSection(parts, brief('add', ['what']), sourceResults(brief('add', ['what'])), 'now', [
      PROCESS_BLOCK
    ]);
    const [what] = section.lessons;

    expect(what.blocks.map((block) => block.type)).toEqual(['block', 'text']);
    expect(what.blocks[1]).toMatchObject({ html: expect.stringContaining('An aside about meters.'), citations: [] });
  });

  it('does not let a list that cites the sources give a fenced block its citations', () => {
    const parts = [
      part('## Lesson: what\n\n'),
      part('1. A meter reports every 15 minutes.\n\n2. Open Settings.', [cite(0, 1)]),
      part('\n```block:process\n{"steps": []}\n```')
    ];

    const section = toWrittenSection(parts, brief('add', ['what']), sourceResults(brief('add', ['what'])), 'now', [
      PROCESS_BLOCK
    ]);

    expect(section.lessons[0].blocks.map((block) => block.type)).toEqual(['text']);
    expect(section.issues).toContain(
      'Lesson what: The process block cites nothing: end each sentence in it with the ids of the blocks that state it.'
    );
  });

  it('keeps a fenced block of a type outside the catalogue as text, as without one', () => {
    const parts = [
      part('## Lesson: what\n\n'),
      part('```block:process\n{"steps":[]}\n```\nOpen Settings.', [cite(1, 2)])
    ];

    const [what] = toWrittenSection(
      parts,
      brief('add', ['what']),
      sourceResults(brief('add', ['what'])),
      'now'
    ).lessons;

    expect(what.blocks.map((block) => block.type)).toEqual(['text']);
  });
});

describe('section writer', () => {
  it('counts the source characters of each lesson request, a source two lessons share twice', () => {
    const textChars = METER_BLOCKS.filter((entry) => entry.kind !== 'image' && entry.kind !== 'video').reduce(
      (sum, entry) => sum + entry.text.length,
      0
    );

    expect(writerSourceChars(brief('add', ['what']))).toBe(textChars);
    expect(writerSourceChars(brief('add', ['what', 'how']))).toBe(2 * textChars);
  });

  it('takes a not-in-sources marker out of the lesson, whatever language the lesson is in', () => {
    const french: CitedTextPart[] = [
      part('## Lesson: what\n\n'),
      part('Un compteur envoie ses relevés toutes les 15 minutes.', [cite(0, 1)]),
      part(' [NOT IN SOURCES] La facturation.\n\n## Lesson: how\n\n'),
      part('1. Ouvrez les paramètres.', [cite(1, 3)])
    ];

    const section = toWrittenSection(french, brief(), sourceResults(brief()), '2026-11-20T00:00:00Z');
    const html = section.lessons.flatMap((lesson) => lesson.blocks.map((block) => ('html' in block ? block.html : '')));

    expect(MARKER_WRITER_SYSTEM).toContain('[NOT IN SOURCES]');
    expect(MARKER_WRITER_SYSTEM).not.toContain('not covered in the documentation');
    expect(section.gaps).toEqual([{ topic: 'Lesson what', detail: 'La facturation.' }]);
    expect(html[0]).toBe('<p>Un compteur envoie ses relevés toutes les 15 minutes.</p>');
    expect(html.join('')).not.toContain('NOT IN SOURCES');
  });

  it('turns cited prose into lessons whose blocks cite the source block ids', () => {
    const section = toWrittenSection(WRITTEN, brief(), sourceResults(brief()), '2026-11-20T00:00:00Z');

    expect(section.issues).toEqual([]);
    expect(section.gaps).toEqual([{ topic: 'Lesson what', detail: 'Billing is not described.' }]);
    const [what, how] = section.lessons;
    expect(what.blocks).toEqual([
      {
        type: 'text',
        html: '<p>In this lesson you learn about meters.</p>\n<p>A meter reports every 15 minutes.</p>',
        citations: [{ pageUrl: URL_A, blockIds: ['m-0'], contentHash: 'hash-a', fetchedAt: '2026-11-20T00:00:00Z' }]
      },
      {
        type: 'callout',
        tone: 'tip',
        html: '<p>Save before you leave. &lt;script&gt;x&lt;/script&gt;</p>',
        citations: [{ pageUrl: URL_A, blockIds: ['m-4'], contentHash: 'hash-a', fetchedAt: '2026-11-20T00:00:00Z' }]
      }
    ]);
    expect(what.uncitedParagraphs).toBe(1);
    expect(how.blocks[0]).toMatchObject({ type: 'text', citations: [{ blockIds: ['m-1', 'm-3'] }] });
    expect(how.blocks[0].type === 'text' && how.blocks[0].html).toContain('<h3>Add one</h3>');
  });

  it('drops a leading heading that repeats the lesson title, keeping the citations in place', () => {
    const section = toWrittenSection(
      [
        { text: '## Lesson: what\n\n### Lesson what\n\n', citations: [] },
        { text: 'A meter reports every 15 minutes.', citations: [cite(0, 1)] }
      ],
      brief(),
      sourceResults(brief()),
      'now'
    );

    expect(section.lessons[0].blocks).toEqual([
      {
        type: 'text',
        html: '<p>A meter reports every 15 minutes.</p>',
        citations: [{ pageUrl: URL_A, blockIds: ['m-0'], contentHash: 'hash-a', fetchedAt: 'now' }]
      }
    ]);
  });

  it('reports a lesson the writer skipped', () => {
    const section = toWrittenSection(
      [part('## Lesson: what\n\nText.', [cite(0, 1)])],
      brief(),
      sourceResults(brief()),
      'now'
    );

    expect(section.issues).toEqual(['Lesson how was not written.']);
  });

  it('keeps a list in one block when blank lines separate its items, and splits it at a note', () => {
    const section = toWrittenSection(
      [
        part('## Lesson: how\n\n'),
        part('1. Open Settings.\n\n2. Choose Add meter.', [cite(1, 3)]),
        part('\n\n3. Save the meter.', [cite(3, 4)]),
        part('\n\n> Note: Saving takes a minute.', [cite(3, 4)]),
        part('\n\n4. Check the reading.', [cite(0, 1)])
      ],
      brief('add', ['how']),
      sourceResults(brief('add', ['how'])),
      'now'
    );

    const [steps, note, last] = section.lessons[0].blocks;
    expect(steps.type === 'text' && steps.html.match(/<li>/g)).toHaveLength(3);
    expect(steps.type === 'text' && steps.citations[0].blockIds).toEqual(['m-1', 'm-3', 'm-4']);
    expect(note.type).toBe('callout');
    expect(last.type === 'text' && last.html).toContain('<ol start="4">');
    expect(section.lessons[0].blocks).toHaveLength(3);
  });

  it('sends a cached course prefix, one source per page without media, then the outline', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        requests.push(request);

        return WRITTEN;
      }
    };

    await writeSection(
      caller,
      { courseTitle: 'Meters', audience: 'Admins', outcomes: ['Add meters'], glossary: [], fetchedAt: 'now' },
      brief()
    );

    const [prefix, sources, outline] = requests[0].content;
    expect(requests[0].system).toBe(MARKER_WRITER_SYSTEM);
    expect(prefix).toMatchObject({ type: 'text', cache: true });
    expect(sources.type === 'sources' && sources.sources).toHaveLength(1);
    expect(sources.type === 'sources' && sources.sources[0].url).toBe(URL_A);
    expect(sources.type === 'sources' && sources.sources[0].blocks).toEqual([
      'A meter reports a reading every 15 minutes.',
      'Open Settings.',
      'Choose Add meter.',
      'Save the meter.'
    ]);
    expect(requests[0].content).toHaveLength(3);
    expect(outline.type === 'text' && outline.text).toContain('- how: Lesson how');
  });

  it('writes only the lessons it is asked for, from their own sources, and names the lessons left to other requests', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        requests.push(request);

        return [part('## Lesson: how\n\n'), part('1. Open Settings.\n2. Choose Add meter.', [cite(1, 3)])];
      }
    };
    const twoPages = brief();
    twoPages.lessons[0].sources = [
      {
        pageId: 'alerts',
        url: 'https://acme.com/docs/alerts',
        title: 'Alerts',
        contentHash: 'hash-b',
        blocks: [block('a-0', 'paragraph', 'Alerts fire on thresholds.')]
      }
    ];

    const section = await writeSection(
      caller,
      { courseTitle: 'Meters', audience: 'Admins', outcomes: ['Add meters'], glossary: [], fetchedAt: 'now' },
      twoPages,
      { only: ['how'] }
    );

    const [, sources, outline] = requests[0].content;
    expect(sources.type === 'sources' && sources.sources.map((source) => source.url)).toEqual([URL_A]);
    expect(outline.type === 'text' && outline.text).toContain('Write one lesson of the section "Section add".');
    expect(outline.type === 'text' && outline.text).not.toContain('- what:');
    expect(outline.type === 'text' && outline.text).toContain(
      'Other lessons of this section, written separately and not to be taught here: Lesson what'
    );
    expect(section.lessons.map((lesson) => lesson.key)).toEqual(['how']);
    expect(section.issues).toEqual([]);
  });

  it('gives the writer each taught item with the ids of the blocks that state it', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        requests.push(request);

        return WRITTEN;
      }
    };
    const withSpec = brief();
    withSpec.lessons[1].spec = {
      teaches: [
        {
          id: 'meters#s1',
          kind: 'procedure',
          pageId: 'meters',
          text: 'Add a meter',
          blockIds: ['m-1', 'm-3'],
          stepCount: 2
        },
        {
          id: 'meters#f1',
          kind: 'fact',
          pageId: 'meters',
          text: 'A meter reports every 15 minutes.',
          blockIds: ['m-0']
        }
      ],
      objectives: [1],
      terms: ['Add meter'],
      words: { min: 120, max: 300 },
      mustNotCite: []
    };

    await writeSection(
      caller,
      { courseTitle: 'Meters', audience: 'Admins', outcomes: ['Add meters'], glossary: [], fetchedAt: 'now' },
      withSpec
    );

    const outline = requests[0].content[2];
    expect(requests[0].system).toBe(MARKER_WRITER_SYSTEM);
    expect(outline.type === 'text' && outline.text).toContain(
      [
        '- how: Lesson how (sources: Add a meter)',
        '  Teach what its sources say about this, every part a new user needs. At the least:',
        '    1. Add a meter (a procedure: all 2 steps, in order) [1.2][1.3]',
        '    2. A meter reports every 15 minutes. [1.1]',
        '  Use these names: Add meter'
      ].join('\n')
    );
  });
});

describe('empty callouts', () => {
  it('drops a callout with nothing after its label', () => {
    const section = toWrittenSection(
      [part('## Lesson: what\n\n'), part('A meter reports every 15 minutes.', [cite(0, 1)]), part('\n\n> Note:\n\n')],
      brief('add', ['what']),
      sourceResults(brief('add', ['what'])),
      'now'
    );

    expect(section.lessons[0].blocks.filter((block) => block.type === 'callout')).toEqual([]);
  });
});

describe('claim checker sources', () => {
  it('gives each lesson only its own pages, without media blocks or repeats', () => {
    const twoPages = brief();
    const alerts = {
      pageId: 'alerts',
      url: 'https://acme.com/alerts',
      title: 'Alerts',
      contentHash: 'hash-b',
      blocks: [block('a-0', 'paragraph', 'Alerts fire on thresholds.')]
    };
    twoPages.lessons[1].sources = [alerts, alerts];

    const sources = lessonSources([twoPages]);

    expect(sources.get('what')!.map((source) => source.url)).toEqual([URL_A]);
    expect(sources.get('what')![0].blocks.map((entry) => entry.id)).toEqual(['m-0', 'm-1', 'm-3', 'm-4']);
    expect(sources.get('how')).toEqual([
      {
        url: 'https://acme.com/alerts',
        title: 'Alerts',
        contentHash: 'hash-b',
        blocks: [{ id: 'a-0', text: 'Alerts fire on thresholds.' }]
      }
    ]);
  });
});

describe('conformance after writing', () => {
  const FACT: TaughtItem = {
    id: 'meters#f1',
    kind: 'fact',
    pageId: 'meters',
    text: 'A meter reports every 15 minutes.',
    blockIds: ['m-0']
  };
  const STEPS: TaughtItem = {
    id: 'meters#s1',
    kind: 'procedure',
    pageId: 'meters',
    text: 'Add a meter',
    blockIds: ['m-1', 'm-3', 'm-4'],
    stepCount: 3
  };
  const context = {
    courseTitle: 'Meters',
    audience: 'Admins',
    outcomes: ['Add meters'],
    glossary: [],
    fetchedAt: 'now'
  };

  function specBrief(): SectionBrief {
    const withSpecs = brief();
    const spec = (teaches: TaughtItem[]) => ({
      teaches,
      objectives: [1],
      terms: [],
      words: { min: 1, max: 999 },
      mustNotCite: []
    });
    withSpecs.lessons[0].spec = spec([FACT]);
    withSpecs.lessons[1].spec = spec([STEPS]);

    return withSpecs;
  }

  function caller(howStated: (attempt: number) => 'yes' | 'no') {
    const rewrites: LlmRequest[] = [];
    let howChecks = 0;

    return {
      rewrites,
      async cited(request: LlmRequest) {
        rewrites.push(request);

        return [
          part('## Lesson: how\n\n'),
          part('1. Open Settings.\n2. Choose Add meter.\n3. Save the meter.', [cite(1, 4)])
        ];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        const prompt = request.content[0].type === 'text' ? request.content[0].text : '';
        const stated = prompt.includes('title="Lesson how"') ? howStated(howChecks++) : 'yes';

        return request.schema.parse({ items: [{ ref: 'i1', stated, paragraph: 1 }] }) as z.infer<Schema>;
      }
    };
  }

  async function written() {
    return writeSection({ cited: async () => WRITTEN }, context, specBrief());
  }

  it('rewrites only the failing lesson with what it missed, and keeps the rewrite when it fails fewer checks', async () => {
    const fake = caller((attempt) => (attempt === 0 ? 'no' : 'yes'));

    const conformed = await conformSection(fake, context, specBrief(), await written());

    expect(conformed.rewritten).toEqual(['how']);
    expect(conformed.improved).toEqual(['how']);
    const outline = fake.rewrites[0].content[2];
    expect(outline.type === 'text' && outline.text).toContain(
      'Lesson how: State the procedure "Add a meter"; the lesson does not.'
    );
    expect(outline.type === 'text' && outline.text).not.toContain('- what:');
    expect(conformed.section.lessons.map((lesson) => lesson.key)).toEqual(['what', 'how']);
    expect(
      conformed.section.lessons[1].blocks.some(
        (block) => block.type === 'text' && block.html.includes('Save the meter')
      )
    ).toBe(true);
    expect(conformed.conformance.every((entry) => entry.failures.length === 0)).toBe(true);
  });

  it('keeps the lesson as written when the rewrite is no better, and reports the missing item as a gap', async () => {
    const fake = caller(() => 'no');
    const before = await written();

    const conformed = await conformSection(fake, context, specBrief(), before);

    expect(conformed.improved).toEqual([]);
    expect(conformed.section.lessons[1]).toEqual(before.lessons[1]);
    expect(conformed.section.gaps).toContainEqual({
      topic: 'Lesson how',
      detail: 'Not taught as planned: Add a meter'
    });
  });

  it('rewrites a failing lesson in a request of its own', async () => {
    const fake = caller((attempt) => (attempt === 0 ? 'no' : 'yes'));

    const conformed = await conformSection(fake, context, specBrief(), await written());

    expect(fake.rewrites).toHaveLength(1);
    const outline = fake.rewrites[0].content[2];
    expect(outline.type === 'text' && outline.text).toContain('Write one lesson of the section "Section add".');
    expect(outline.type === 'text' && outline.text).toContain(
      'Lesson how: State the procedure "Add a meter"; the lesson does not.'
    );
    expect(outline.type === 'text' && outline.text).toContain('not to be taught here: Lesson what');
    expect(conformed.improved).toEqual(['how']);
    expect(conformed.section.lessons.map((lesson) => lesson.key)).toEqual(['what', 'how']);
  });

  it('cites the plan’s blocks on the paragraph that states an item, instead of rewriting the lesson', async () => {
    const fake = caller(() => 'yes');
    const section = toWrittenSection(
      [
        part('## Lesson: what\n\n'),
        part('A meter reports every 15 minutes.', [cite(3, 4)]),
        part('\n\n## Lesson: how\n\n'),
        part('1. Open Settings.\n2. Choose Add meter.\n3. Save the meter.', [cite(1, 4)])
      ],
      specBrief(),
      sourceResults(specBrief()),
      'now'
    );

    const conformed = await conformSection(fake, context, specBrief(), section);

    expect(fake.rewrites).toEqual([]);
    expect(conformed.rewritten).toEqual([]);
    const stated = conformed.section.lessons[0].blocks[0];
    expect(stated.type === 'text' && stated.citations).toEqual([
      { pageUrl: URL_A, blockIds: ['m-4', 'm-0'], contentHash: 'hash-a', fetchedAt: 'now' }
    ]);
    expect(conformed.conformance.flatMap((entry) => entry.failures)).toEqual([]);
    expect(conformed.section.gaps).toEqual([]);
  });
});

describe('lesson media', () => {
  const text = (blockIds: string[]): LessonBlock => ({
    type: 'text',
    html: '<p>x</p>',
    citations: [{ pageUrl: URL_A, blockIds, contentHash: 'hash-a', fetchedAt: 'now' }]
  });

  it('places each screenshot after the text citing the step before it, and skips logos and unconfirmed videos', async () => {
    const lesson = brief().lessons[0];
    const result = await withLessonMedia([text(['m-0']), text(['m-1']), text(['m-3', 'm-4'])], lesson, {
      fetchedAt: 'now'
    });

    expect(result.blocks.map((entry) => entry.type)).toEqual(['text', 'text', 'image', 'text']);
    expect(result.blocks[2]).toMatchObject({
      url: 'https://acme.com/img/settings.png',
      sourceUrl: URL_A,
      citation: { blockIds: ['m-2'] }
    });
    expect(result.skipped).toBe(2);
  });

  it('places a screenshot after a catalogued block the writer wrote, never after a quiz-authored one', async () => {
    const lesson = brief().lessons[0];
    const catalogued = (blockType: string): LessonBlock => ({
      type: 'block',
      blockType,
      input: {},
      citations: [{ pageUrl: URL_A, blockIds: ['m-1'], contentHash: 'hash-a', fetchedAt: 'now' }]
    });
    const blocks = [text(['m-0']), catalogued('process'), catalogued('multiple_choice')];

    const placed = await withLessonMedia(blocks, lesson, {
      fetchedAt: 'now',
      blockCatalogue: [PROCESS_BLOCK, QUESTION_BLOCK]
    });
    const unknown = await withLessonMedia(blocks, lesson, { fetchedAt: 'now' });

    expect(placed.blocks.map((entry) => (entry.type === 'block' ? entry.blockType : entry.type))).toEqual([
      'text',
      'process',
      'image',
      'multiple_choice'
    ]);
    expect(unknown.blocks.map((entry) => entry.type)).toEqual(['text', 'block', 'block', 'image']);
  });

  describe('screenshots on a block’s items', () => {
    const shot = (id: string, name: string) =>
      block(id, 'image', name, { imageUrl: `https://acme.com/img/${name}.png` });
    const lesson = {
      ...brief().lessons[0],
      sources: [
        {
          pageId: 'meters',
          url: URL_A,
          title: 'Add a meter',
          contentHash: 'hash-a',
          blocks: [
            block('m-1', 'step', 'Open Settings.', { stepNumber: 1 }),
            shot('i-1', 'settings'),
            block('m-3', 'step', 'Choose Add meter.', { stepNumber: 2 }),
            block('m-4', 'step', 'Save the meter.', { stepNumber: 3 }),
            shot('i-2', 'saved'),
            shot('i-3', 'saved-again')
          ]
        }
      ]
    };
    const cited = (...blockIds: string[]) => [{ pageUrl: URL_A, blockIds, contentHash: 'hash-a', fetchedAt: 'now' }];
    const steps: LessonBlock = {
      type: 'block',
      blockType: 'process',
      input: { steps: ['Open', 'Add', 'Save'].map((heading, index) => ({ id: `s${index}`, heading, body: heading })) },
      citations: cited('m-1', 'm-3', 'm-4'),
      itemCitations: [cited('m-1'), cited('m-3'), cited('m-4')]
    };
    const IMAGED: CatalogueBlock = {
      ...PROCESS_BLOCK,
      by: 'writer',
      check: 'claims',
      validate: (input) =>
        (input.steps as Array<{ imageUrl?: string }>).every(
          (step) => !step.imageUrl || step.imageUrl.startsWith('https:')
        )
          ? []
          : ['steps: an image must be https'],
      withItemImage: (input, index, image) => ({
        steps: (input.steps as object[]).map((step, position) =>
          position === index ? { ...step, imageUrl: image.url } : step
        )
      })
    };
    const kinds = (blocks: LessonBlock[]) =>
      blocks.map((entry) => (entry.type === 'block' ? entry.blockType : entry.type));

    it('shows each screenshot on the first step citing the text before it, one a step, the rest as image blocks', async () => {
      const result = await withLessonMedia([text(['m-0']), steps], lesson, {
        fetchedAt: 'now',
        blockCatalogue: [IMAGED]
      });

      expect(kinds(result.blocks)).toEqual(['text', 'process', 'image']);
      expect(result.blocks[1]).toMatchObject({
        images: [
          { item: 0, url: 'https://acme.com/img/settings.png', sourceUrl: URL_A, citation: { blockIds: ['i-1'] } },
          { item: 2, url: 'https://acme.com/img/saved.png', citation: { blockIds: ['i-2'] } }
        ]
      });
      expect(result.blocks[1]).toMatchObject({ input: steps.type === 'block' ? steps.input : {} });
      expect(result.blocks[2]).toMatchObject({ url: 'https://acme.com/img/saved-again.png' });
    });

    it('keeps a screenshot the entry rejects, or one for an entry without an adapter, as an image block', async () => {
      const insecure = await withLessonMedia([text(['m-0']), steps], lesson, {
        fetchedAt: 'now',
        blockCatalogue: [IMAGED],
        storedImageUrl: (url) => url.replace('https://', 'http://')
      });
      const plain = await withLessonMedia([text(['m-0']), steps], lesson, {
        fetchedAt: 'now',
        blockCatalogue: [PROCESS_BLOCK]
      });
      const recall = await withLessonMedia([text(['m-0']), { ...steps, blockType: 'flashcards' }], lesson, {
        fetchedAt: 'now',
        blockCatalogue: [{ ...QUESTION_BLOCK, type: 'flashcards' }]
      });

      expect(kinds(insecure.blocks)).toEqual(['text', 'process', 'image', 'image', 'image']);
      expect(insecure.blocks[1]).not.toHaveProperty('images');
      expect(kinds(plain.blocks)).toEqual(['text', 'process', 'image', 'image', 'image']);
      expect(kinds(recall.blocks)).toEqual(['text', 'flashcards', 'image', 'image', 'image']);
      expect(recall.blocks[1]).not.toHaveProperty('images');
    });
  });

  it('adds an embedded video its oEmbed answer confirms, and an image from the host’s copy', async () => {
    const lesson = brief().lessons[0];
    const result = await withLessonMedia([text(['m-1'])], lesson, {
      fetchedAt: 'now',
      storedImageUrl: (url) => url.replace('https://acme.com/img/', 'https://cdn.host/'),
      videoInfo: async () => ({ title: 'Add a meter in 2 minutes', provider: 'ExampleVideo' })
    });

    expect(result.blocks.map((entry) => entry.type)).toEqual(['text', 'image', 'video']);
    expect(result.blocks[1]).toMatchObject({ url: 'https://cdn.host/settings.png' });
    expect(result.blocks[2]).toMatchObject({
      url: 'https://videos.example/embed/42',
      title: 'Add a meter in 2 minutes'
    });
  });

  it('reads a video’s title from the oEmbed link its player page advertises', async () => {
    const responses: Record<string, string> = {
      'https://videos.example/embed/42':
        '<html><head><link rel="alternate" type="application/json+oembed" href="/oembed?id=42"></head></html>',
      'https://videos.example/oembed?id=42': JSON.stringify({
        type: 'video',
        title: 'Add a meter',
        provider_name: 'ExampleVideo'
      })
    };
    const fetcher = {
      async get(url: string): Promise<FetchResponse> {
        const body = responses[url];

        return { url, status: body ? 200 : 404, body: body ?? '', headers: {}, redirects: [], truncated: false };
      }
    };

    expect(await oembedInfo(fetcher, 'https://videos.example/embed/42')).toEqual({
      title: 'Add a meter',
      provider: 'ExampleVideo'
    });
    expect(await oembedInfo(fetcher, 'https://videos.example/embed/7')).toBeNull();
  });
});

function question(overrides: Partial<QuestionDraft>): QuestionDraft {
  return {
    type: 'single',
    prompt: 'How often does a meter report?',
    options: [
      { label: 'Every 15 minutes', correct: true },
      { label: 'Every hour', correct: false },
      { label: 'Once a day', correct: false }
    ],
    orderedSteps: [],
    supportBlockIds: ['m-0'],
    factRef: '',
    answer: false,
    bloom: 'remember',
    ...overrides
  };
}

/** A question as the model answers a quiz prompt: citing the first block by the number the prompt shows. */
function numbered(overrides: Partial<QuestionDraft>): QuestionDraft {
  return question({ supportBlockIds: ['1'], ...overrides });
}

describe('quizzes', () => {
  const blocks = briefBlocks([brief()]);
  const checkTypes = new Set<QuestionDraft['type']>(['single', 'multiple', 'true-false', 'ordering']);

  it('drops a single-choice question whose correct option gives itself away by its length', () => {
    const giveaway = question({
      prompt: 'Why does a meter miss a reading?',
      options: [
        { label: 'Its gateway lost power, so the reading waits until the gateway is back online', correct: true },
        { label: 'The meter was renamed', correct: false },
        { label: 'The reading was exported', correct: false }
      ]
    });
    const shortNames = question({
      prompt: 'Which tool connects to meters?',
      options: [
        { label: 'Red Cliff Labs', correct: true },
        { label: 'Podio', correct: false },
        { label: 'monday.com', correct: false }
      ]
    });

    const checked = checkQuestions([giveaway, shortNames], blocks, checkTypes);

    expect(checked.questions.map((kept) => kept.prompt)).toEqual(['Which tool connects to meters?']);
    expect(checked.problems).toEqual([
      'Question 1 ("Why does a meter miss a reading?"): its correct option is far longer than the wrong ones, which gives it away; write options of equal length.'
    ]);
  });

  it('drops a question whose two options share a label', () => {
    const dupe = question({
      prompt: 'How long is data kept?',
      options: [
        { label: 'An hour', correct: true },
        { label: 'An  hour', correct: false },
        { label: 'A day', correct: false }
      ]
    });

    const checked = checkQuestions([dupe], blocks, checkTypes);

    expect(checked.questions).toEqual([]);
    expect(checked.problems).toEqual([
      'Question 1 ("How long is data kept?"): two options share a label; give every option its own label.'
    ]);
  });

  it('rejects a named fact the cited blocks do not state, and keeps source-checked questions without a named item when facts are optional', () => {
    const labels = new Map([
      ['t1', { id: 'meters#f1', kind: 'fact', pageId: 'meters', text: 'Fact 1', blockIds: ['m-0'] } as TaughtItem],
      ['t2', { id: 'meters#f2', kind: 'fact', pageId: 'meters', text: 'Fact 2', blockIds: ['m-1'] } as TaughtItem]
    ]);
    const named = question({ factRef: 'T1', prompt: 'How often does a meter report?' });
    const mismatched = question({ factRef: 'T2', prompt: 'How often really?' });
    const unnamed = question({ factRef: '', prompt: 'What does a meter do?' });

    const strict = checkQuestions([named, mismatched, unnamed], blocks, checkTypes, labels);
    expect(strict.questions.map((kept) => kept.prompt)).toEqual(['How often does a meter report?']);
    expect(strict.problems).toEqual([
      'Question 2 ("How often really?"): tests T2, but the blocks it cites do not state that item; cite the item\'s blocks.',
      'Question 3 ("What does a meter do?"): names no taught item, not one of the taught items listed.'
    ]);

    const lenient = checkQuestions([named, mismatched, unnamed], blocks, checkTypes, labels, {
      factsOptional: true
    });
    expect(lenient.questions.map((kept) => kept.prompt)).toEqual([
      'How often does a meter report?',
      'What does a meter do?'
    ]);
    expect(lenient.factIds).toEqual(['meters#f1', null]);
  });

  it('drops final questions that test items the written lessons no longer teach', () => {
    const made = (prompt: string): QuizQuestion => ({
      type: 'single',
      prompt,
      points: 1,
      options: [
        { label: 'Yes', correct: true },
        { label: 'No', correct: false },
        { label: 'Maybe', correct: false }
      ],
      supportBlockIds: ['m-0'],
      bloom: 'remember'
    });
    const checked = {
      questions: [made('What is taught?'), made('What was cut?'), made('What needs no item?')],
      factIds: ['meters#f1', 'meters#f9', null],
      problems: []
    };

    const filtered = withoutUntaughtItems(checked, new Set(['meters#f9']));

    expect(filtered.questions.map((question) => question.prompt)).toEqual(['What is taught?', 'What needs no item?']);
    expect(filtered.factIds).toEqual(['meters#f1', null]);
    expect(filtered.problems).toEqual([
      'Question "What was cut?" tests an item the section no longer teaches; left out.'
    ]);
    expect(withoutUntaughtItems(checked, new Set())).toBe(checked);
  });

  it('drops an in-lesson question that tests an item the written lessons no longer teach', () => {
    const made = (lessonKey: string, prompt: string, factId: string | null) => ({
      lessonKey,
      question: question(prompt),
      factId
    });
    const reinforcement = {
      questions: [made('what', 'What is taught?', 'meters#f1'), made('what', 'What was cut?', 'meters#f9')],
      terms: [],
      problems: []
    };

    const filtered = withoutUntaughtQuestions(reinforcement, new Set(['meters#f9']));

    expect(filtered.questions.map((entry) => entry.factId)).toEqual(['meters#f1']);
    expect(filtered.problems).toEqual(['In-lesson question of what dropped: the lesson no longer teaches its item.']);
    expect(withoutUntaughtQuestions(reinforcement, new Set())).toBe(reinforcement);
  });

  it('drops a second question on one taught item, one naming no listed item, and a final question a section check asks while 10 are left', () => {
    const item = (number: number): TaughtItem => ({
      id: `meters#f${number}`,
      kind: 'fact',
      pageId: 'meters',
      text: `Fact ${number}`,
      blockIds: ['m-0']
    });
    const labels = new Map([['t1', item(1)]]);
    const checked = checkQuestions(
      [
        question({ factRef: 't1' }),
        question({ factRef: 'T1 ', prompt: 'Again?' }),
        question({ factRef: 't9', prompt: 'Unknown?' }),
        question({ factRef: '', prompt: 'None?' })
      ],
      blocks,
      checkTypes,
      labels
    );

    expect(checked.factIds).toEqual(['meters#f1']);
    expect(checked.problems).toEqual([
      'Question 2 ("Again?"): tests T1, which an earlier question already tests.',
      'Question 3 ("Unknown?"): names "t9", not one of the taught items listed.',
      'Question 4 ("None?"): names no taught item, not one of the taught items listed.'
    ]);
    expect(checkQuestions([question({ factRef: '' })], blocks, checkTypes).factIds).toEqual([null]);

    const twelve = Array.from({ length: 12 }, (_, index) => item(index + 1));
    const final = withoutRetested(
      {
        questions: twelve.map((fact) => ({
          ...checkQuestions([question({})], blocks, checkTypes).questions[0],
          prompt: fact.text
        })),
        factIds: twelve.map((fact) => fact.id),
        problems: []
      },
      new Set(['meters#f1', 'meters#f2', 'meters#f11']),
      10
    );

    expect(final.questions.map((question) => question.prompt)).toEqual([
      'Fact 1',
      'Fact 3',
      'Fact 4',
      'Fact 5',
      'Fact 6',
      'Fact 7',
      'Fact 8',
      'Fact 9',
      'Fact 10',
      'Fact 12'
    ]);
    expect(final.factIds).toHaveLength(10);
    expect(final.problems).toEqual([
      'Question "Fact 11" tests an item a section check tests.',
      'Question "Fact 2" tests an item a section check tests.'
    ]);
  });

  it('keeps questions that meet the item rules and says why each other one was dropped', () => {
    const trueFalse = question({
      type: 'true-false',
      answer: true,
      options: [
        { label: 'True', correct: true },
        { label: 'False', correct: false }
      ]
    });
    const checked = checkQuestions(
      [
        question({}),
        question({ supportBlockIds: ['zz-1'] }),
        question({
          options: [
            { label: 'Every 15 minutes', correct: true },
            { label: 'All of the above', correct: false },
            { label: 'Hourly', correct: false }
          ]
        }),
        question({
          type: 'ordering',
          options: [],
          orderedSteps: ['Open Settings.', 'Choose Add meter.'],
          supportBlockIds: ['m-1', 'm-3']
        }),
        question({
          type: 'ordering',
          options: [],
          orderedSteps: ['Choose Add meter.', 'Open Settings.'],
          supportBlockIds: ['m-1', 'm-3']
        }),
        trueFalse,
        trueFalse,
        question({ type: 'link', options: [] })
      ],
      blocks,
      checkTypes
    );

    expect(checked.questions.map((entry) => entry.type)).toEqual(['single', 'ordering', 'true-false']);
    expect(checked.problems).toEqual([
      'Question 2 ("How often does a meter report?"): cites no block of the sources.',
      'Question 3 ("How often does a meter report?"): Options cannot be "all of the above".',
      'Question 5 ("How often does a meter report?"): the order given differs from the numbered source steps.',
      'Question 7 ("How often does a meter report?"): only one true/false question is allowed.',
      'Question 8 ("How often does a meter report?"): type link is not allowed here.'
    ]);
  });

  it('writes a section check and its share of the final quiz in one request, asking again when too few survive', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        requests.push(request);
        const trueFalse = numbered({
          type: 'true-false',
          answer: true,
          options: [
            { label: 'True', correct: true },
            { label: 'False', correct: false }
          ]
        });

        return request.schema.parse({
          check: [numbered({}), numbered({}), numbered({})],
          final: requests.length === 1 ? [trueFalse] : Array.from({ length: 5 }, () => numbered({})),
          practiceTasks: [numbered({ type: 'link', options: [] }), numbered({ type: 'text', options: [] })]
        }) as z.infer<Schema>;
      }
    };

    const quiz = await sectionQuiz(caller, brief(), 4);

    expect(requests.map((request) => [request.role, request.system === SECTION_QUIZ_SYSTEM])).toEqual([
      ['quiz', true],
      ['quiz', true]
    ]);
    const [first, retry] = requests.map((request) =>
      request.content[0].type === 'text' ? request.content[0].text : ''
    );
    expect(first).toContain('Questions to write for the final quiz: 4.');
    expect(retry).toContain('type true-false is not allowed here');
    expect(quiz.check.questions).toHaveLength(3);
    expect(quiz.final.questions).toHaveLength(4);
    expect(quiz.practiceTasks).toHaveLength(1);
  });

  it('writes in-lesson questions and key terms in a request of their own, after a quiz request that never changes', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        requests.push(request);

        return request.schema.parse(
          request.system === SECTION_QUIZ_SYSTEM
            ? {
                check: [numbered({}), numbered({}), numbered({})],
                final: Array.from({ length: 4 }, () => numbered({})),
                practiceTasks: []
              }
            : {
                lessonQuestions: [
                  {
                    ...numbered({
                      prompt: 'Where is a meter added?',
                      options: [
                        { label: 'In Settings', correct: true },
                        { label: 'In Reports', correct: false },
                        { label: 'In Billing', correct: false }
                      ]
                    }),
                    lesson: 'how',
                    why: 'A meter is added in Settings.'
                  }
                ],
                keyTerms: [
                  { lesson: 'what', term: 'Meter', meaning: 'A device that reports a reading.', supportBlockIds: ['1'] }
                ]
              }
        ) as z.infer<Schema>;
      }
    };
    const textOf = (request: LlmRequest) => (request.content[0].type === 'text' ? request.content[0].text : '');

    const plain = await sectionQuiz(caller, brief(), 4);
    const unasked = await sectionQuiz(caller, brief(), 4, undefined, { questions: false, terms: false });
    const asked = await sectionQuiz(caller, brief(), 4, undefined, { questions: true, terms: true });
    const [first, second, third, fourth] = requests;

    expect(requests).toHaveLength(4);
    expect([first.system, first.schema]).toEqual([SECTION_QUIZ_SYSTEM, ZSectionQuizDraft]);
    for (const request of [second, third])
      expect([request.system, textOf(request), request.schema]).toEqual([first.system, textOf(first), first.schema]);
    expect(plain).not.toHaveProperty('reinforcement');
    expect(unasked).not.toHaveProperty('reinforcement');

    const [section] = textOf(first).split('\n\nQuestions to write for the final quiz');
    const exercise = '- How often does a meter report? Answer: Every 15 minutes';
    expect(fourth.system).toBe(lessonItemsSystem({ questions: true, terms: true }));
    expect(fourth.system).toContain('- lessonQuestions: for each lesson listed, at most one single-choice question');
    expect(fourth.system).toContain('- keyTerms: the named terms or concepts the lessons introduce');
    expect(fourth.system).toContain('How to write a question:');
    expect(fourth.system).not.toContain('- check: 3 to 5 questions');
    expect(fourth.system.endsWith(SECTION_QUIZ_SYSTEM.split('\n').at(-1)!)).toBe(true);
    expect(textOf(fourth)).toBe(
      `${section}\n\nLessons:\n- what: Lesson what\n- how: Lesson how\n\nAlready asked by the section check and the final quiz:\n${Array(7).fill(exercise).join('\n')}`
    );
    expect(lessonItemsSystem({ questions: true, terms: false })).not.toContain('keyTerms');
    expect(asked.check.questions).toHaveLength(3);
    expect(asked.reinforcement).toMatchObject({
      questions: [
        {
          lessonKey: 'how',
          question: { prompt: 'Where is a meter added?', supportBlockIds: ['m-0'] },
          why: 'A meter is added in Settings.'
        }
      ],
      terms: [
        { lessonKey: 'what', term: 'Meter', meaning: 'A device that reports a reading.', supportBlockIds: ['m-0'] }
      ],
      problems: []
    });
  });

  it('keeps the section quiz when the request for its lessons fails or reaches its output limit, and lists the section', async () => {
    const requests: LlmRequest[] = [];
    const answering = (failure: Error) => ({
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        requests.push(request);
        if (request.system !== SECTION_QUIZ_SYSTEM) throw failure;

        return request.schema.parse({
          check: [numbered({}), numbered({}), numbered({})],
          final: Array.from({ length: 4 }, () => numbered({})),
          practiceTasks: []
        }) as z.infer<Schema>;
      }
    });
    const asked = { questions: true, terms: true };
    const skipped = (reason: string) => ({
      questions: [],
      terms: [],
      problems: [],
      skippedSections: [{ sectionKey: brief().section.key, reason }]
    });

    const quiz = await sectionQuiz(answering(new ModelTruncatedError('quiz')), brief(), 4, undefined, asked);

    expect(requests.map((request) => request.system === SECTION_QUIZ_SYSTEM)).toEqual([true, false]);
    expect(quiz.check.questions).toHaveLength(3);
    expect(quiz.final.questions).toHaveLength(4);
    expect(quiz.reinforcement).toEqual(skipped('their answer reached its output limit'));

    const down = await sectionQuiz(answering(new Error('down')), brief(), 4, undefined, asked);
    expect(down.final.questions).toHaveLength(4);
    expect(down.reinforcement).toEqual(skipped('the request for them failed: down'));

    await expect(
      sectionQuiz(answering(new BudgetExceededError('quiz', 1)), brief(), 4, undefined, asked)
    ).rejects.toBeInstanceOf(BudgetExceededError);
  });

  it('keeps one single-answer question a lesson that says why, on an item an exercise may test too but never as a copy', () => {
    const item = (number: number): TaughtItem => ({
      id: `meters#f${number}`,
      kind: 'fact',
      pageId: 'meters',
      text: `Fact ${number}`,
      blockIds: ['m-0']
    });
    const spec = (...items: TaughtItem[]) => ({
      teaches: items,
      objectives: [1],
      terms: [],
      words: { min: 1, max: 900 },
      mustNotCite: []
    });
    const taught = brief();
    taught.lessons[0].spec = spec(item(1), item(2));
    taught.lessons[1].spec = spec(item(3));
    const material = quizMaterial([taught]);
    const asked = (lesson: string, overrides: Partial<QuestionDraft>, why = 'The sources say so.') => ({
      ...numbered(overrides),
      lesson,
      why
    });
    const exercise = {
      type: 'single' as const,
      prompt: 'Asked by the check?',
      points: 1,
      options: question({}).options,
      supportBlockIds: ['m-0'],
      bloom: 'remember' as const
    };
    const otherAnswer = [
      { label: 'Another right answer', correct: true },
      { label: 'A wrong answer here', correct: false },
      { label: 'A second wrong one', correct: false }
    ];

    const kept = reinforcementFrom(
      {
        lessonQuestions: [
          asked('what', { factRef: 't1', prompt: 'The check, in other words?' }),
          asked('what', { factRef: 't1', prompt: 'Another situation?', options: otherAnswer }),
          asked('what', { factRef: 't2', prompt: 'A second one?', options: otherAnswer }),
          asked('how', { factRef: 't3', type: 'multiple', prompt: 'Several?' }),
          asked('how', { factRef: 't1', prompt: 'Same item again?', options: otherAnswer }),
          asked('how', { factRef: 't3', prompt: 'No reason?', options: otherAnswer }, ' '),
          asked('elsewhere', { factRef: 't3', prompt: 'Which lesson?' })
        ],
        keyTerms: [
          { lesson: 'what', term: 'Meter', meaning: 'A device that reports a reading.', supportBlockIds: ['1'] },
          { lesson: 'what', term: 'meter ', meaning: 'Again.', supportBlockIds: ['1'] },
          { lesson: 'how', term: 'Gateway', meaning: 'Not in these sources.', supportBlockIds: ['99'] }
        ]
      },
      material,
      taught,
      [exercise]
    );

    expect(kept.questions.map((entry) => [entry.lessonKey, entry.question.prompt, entry.factId, entry.why])).toEqual([
      ['what', 'Another situation?', 'meters#f1', 'The sources say so.']
    ]);
    expect(kept.terms.map((entry) => entry.term)).toEqual(['Meter']);
    expect(kept.problems).toEqual([
      'Lesson question 1 ("The check, in other words?"): copies a check or final question; ask about its item in another situation.',
      'Lesson question 3 ("A second one?"): lesson what already has a question.',
      'Lesson question 4 ("Several?"): type multiple is not allowed here.',
      'Lesson question 5 ("Same item again?"): names "t1", not one of the taught items listed.',
      'Lesson question 6 ("No reason?"): needs a reason of at most 300 characters in why.',
      'Lesson question 7 ("Which lesson?"): names no lesson of the section.',
      'Key term 2 ("meter"): repeats a term already listed.',
      'Key term 3 ("Gateway"): cites no block of its own lesson.'
    ]);
    expect(lessonItemsSystem({ questions: false, terms: true })).toContain('never names its own term');
    expect(lessonItemsSystem({ questions: false, terms: true })).not.toContain('lessonQuestions');
  });

  it('checks an in-lesson question against the taught items and sources of its own lesson', () => {
    const item = (id: string, blockIds: string[]): TaughtItem => ({
      id,
      kind: 'fact',
      pageId: 'meters',
      text: id,
      blockIds
    });
    const spec = (taught: TaughtItem) => ({
      teaches: [taught],
      objectives: [1],
      terms: [],
      words: { min: 1, max: 900 },
      mustNotCite: []
    });
    const source = (pageId: string, blocks: CorpusBlock[]) => ({
      pageId,
      url: `https://acme.com/docs/${pageId}`,
      title: pageId,
      contentHash: pageId,
      blocks
    });
    const split = brief('add', ['what', 'how']);
    split.lessons[0] = {
      ...split.lessons[0],
      sources: [source('a', [block('a-0', 'paragraph', 'A meter reports every 15 minutes.')])],
      spec: spec(item('a#f1', ['a-0']))
    };
    split.lessons[1] = {
      ...split.lessons[1],
      sources: [source('b', [block('b-0', 'paragraph', 'Readings are kept for two years.')])],
      spec: spec(item('b#f1', ['b-0']))
    };
    const material = quizMaterial([split]);
    const asked = (lesson: string, overrides: Partial<QuestionDraft>) => ({
      ...question(overrides),
      lesson,
      why: 'The sources say so.'
    });

    const kept = reinforcementFrom(
      {
        lessonQuestions: [
          asked('what', { factRef: 't2', supportBlockIds: ['1'], prompt: 'Other lesson item?' }),
          asked('what', { factRef: 't1', supportBlockIds: ['2'], prompt: 'Other lesson source?' }),
          asked('what', { factRef: 't1', supportBlockIds: ['1'], prompt: 'Own lesson?' })
        ]
      },
      material,
      split,
      []
    );

    expect(kept.questions.map((entry) => entry.question.prompt)).toEqual(['Own lesson?']);
    expect(kept.problems).toEqual([
      'Lesson question 1 ("Other lesson item?"): names "t2", not one of the taught items listed.',
      'Lesson question 2 ("Other lesson source?"): cites no block of the sources.'
    ]);
  });

  it('rejects a term that cites a block of another lesson’s sources', () => {
    const source = (pageId: string, id: string, text: string) => ({
      pageId,
      url: `https://acme.com/docs/${pageId}`,
      title: pageId,
      contentHash: pageId,
      blocks: [block(id, 'paragraph', text)]
    });
    const split = brief('add', ['what', 'how']);
    split.lessons[0] = { ...split.lessons[0], sources: [source('a', 'a-0', 'A meter reports every 15 minutes.')] };
    split.lessons[1] = { ...split.lessons[1], sources: [source('b', 'b-0', 'Readings are kept for two years.')] };
    const material = quizMaterial([split]);

    const kept = reinforcementFrom(
      {
        keyTerms: [
          { lesson: 'what', term: 'Reading', meaning: 'A value a meter reports.', supportBlockIds: ['2'] },
          { lesson: 'what', term: 'Interval', meaning: 'Fifteen minutes.', supportBlockIds: ['1'] }
        ]
      },
      material,
      split,
      new Set()
    );

    expect(kept.terms.map((entry) => entry.term)).toEqual(['Interval']);
    expect(kept.problems).toEqual(['Key term 1 ("Reading"): cites no block of its own lesson.']);
  });

  it('reads one block number from a reference, never joining two numbers into another block', () => {
    const many = Array.from({ length: 12 }, (_, index) => block(`p-${index}`, 'paragraph', `Fact number ${index}.`));
    const paged: SectionBrief = {
      ...brief('add', ['what']),
      lessons: [{ ...brief('add', ['what']).lessons[0], sources: [{ ...brief().lessons[0].sources[0], blocks: many }] }]
    };
    const term = (supportBlockIds: string[]) => ({
      lesson: 'what',
      term: supportBlockIds[0],
      meaning: 'A fact.',
      supportBlockIds
    });

    const kept = reinforcementFrom(
      { keyTerms: [term(['1–2']), term(['[12]']), term([' 3 '])] },
      quizMaterial([paged]),
      paged,
      []
    );

    expect(kept.terms.map((entry) => entry.supportBlockIds)).toEqual([['p-11'], ['p-2']]);
    expect(kept.problems).toEqual(['Key term 1 ("1–2"): cites no block of its own lesson.']);
  });

  it('shows a source in full when a lesson without a spec is written from it', () => {
    const taught: TaughtItem = { id: 'a#f1', kind: 'fact', pageId: 'a', text: 'A', blockIds: ['a-2'] };
    const blocksOf = (page: string) =>
      Array.from({ length: 5 }, (_, index) => block(`${page}-${index}`, 'paragraph', `${page} fact ${index}.`));
    const mixed = brief('add', ['what', 'how']);
    mixed.lessons[0] = {
      ...mixed.lessons[0],
      sources: [{ pageId: 'a', url: 'https://acme.com/a', title: 'A', contentHash: 'a', blocks: blocksOf('a') }],
      spec: { teaches: [taught], objectives: [1], terms: [], words: { min: 1, max: 900 }, mustNotCite: [] }
    };
    mixed.lessons[1] = {
      ...mixed.lessons[1],
      sources: [{ pageId: 'b', url: 'https://acme.com/b', title: 'B', contentHash: 'b', blocks: blocksOf('b') }]
    };

    const material = quizMaterial([mixed]);

    expect(material.text).not.toContain('a fact 0.');
    expect(material.text).toContain('a fact 2.');
    for (let index = 0; index < 5; index += 1) expect(material.text).toContain(`b fact ${index}.`);
  });

  it('keeps the first quiz answer when the retry fails, unless the budget is spent', async () => {
    const answering = (retryFailure: Error) => {
      let calls = 0;

      return {
        async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
          calls += 1;
          if (calls > 1) throw retryFailure;

          return request.schema.parse({
            check: [numbered({})],
            final: [numbered({ prompt: 'Final?' })],
            practiceTasks: []
          }) as z.infer<Schema>;
        }
      };
    };

    const quiz = await sectionQuiz(answering(new Error('overloaded')), brief(), 4);

    expect(quiz.check.questions).toHaveLength(1);
    expect(quiz.final.questions.map((entry) => entry.prompt)).toEqual(['Final?']);
    await expect(sectionQuiz(answering(new BudgetExceededError('quiz', 1)), brief(), 4)).rejects.toBeInstanceOf(
      BudgetExceededError
    );
  });

  it('builds the final quiz evenly from the sections, up to 20 questions and 2 tasks with distinct prompts', () => {
    const checked = (prompts: string[]) => ({
      questions: prompts.map((prompt) => ({
        ...checkQuestions([question({})], blocks, checkTypes).questions[0],
        prompt
      })),
      factIds: prompts.map(() => null),
      problems: []
    });
    const task = (prompt: string) => ({
      ...checkQuestions([question({ type: 'link', options: [] })], blocks, new Set<QuestionDraft['type']>(['link']))
        .questions[0],
      prompt
    });
    const section = (name: string, finals: number, taskPrompt: string) => ({
      check: checked([]),
      final: checked(Array.from({ length: finals }, (_, index) => `${name}${index + 1}`)),
      practiceTasks: [task(taskPrompt)]
    });

    const quiz = courseQuizOf([
      section('a', 12, 'Add a meter.'),
      null,
      section('b', 3, 'Add a meter.'),
      section('c', 12, 'Read a meter.')
    ]);

    expect(quiz?.finalQuiz.map((entry) => entry.prompt[0]).join('')).toBe('aaaaaaaaabbbcccccccc');
    expect(quiz?.finalQuiz[8].prompt).toBe('a9');
    expect(quiz?.finalFactIds).toHaveLength(20);
    expect(quiz?.practiceTasks.map((entry) => entry.prompt)).toEqual(['Add a meter.', 'Read a meter.']);
    expect(courseQuizOf([null])).toBeNull();
  });

  it('keeps a repaired final-quiz question to the types the final quiz allows', async () => {
    const trueFalse = question({
      type: 'true-false',
      answer: true,
      options: [
        { label: 'True', correct: true },
        { label: 'False', correct: false }
      ]
    });
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse({ question: trueFalse }) as z.infer<Schema>;
      }
    };
    const flagged = checkQuestions([question({})], blocks, checkTypes).questions[0];

    expect(await rewriteQuestion(caller, flagged, [brief()], ['wrong key'], { finalQuiz: true })).toBeNull();
    expect((await rewriteQuestion(caller, flagged, [brief()], ['wrong key']))?.type).toBe('true-false');
  });

  it('shares about 14 final questions by how much each section teaches, capped at its taught items', () => {
    const teaching = (key: string, lessons: string[], items: number) => {
      const section = brief(key, lessons);
      section.lessons[0].spec = {
        teaches: Array.from({ length: items }, (_, index) => ({
          id: `${key}#f${index}`,
          kind: 'fact' as const,
          pageId: 'meters',
          text: `Fact ${index}`,
          blockIds: ['m-0']
        })),
        objectives: [1],
        terms: [],
        words: { min: 1, max: 999 },
        mustNotCite: []
      };

      return section;
    };

    expect(
      finalQuestionShares([teaching('one', ['what'], 20), teaching('two', ['what'], 6), teaching('three', ['what'], 2)])
    ).toEqual([10, 3, 1]);
    expect(finalQuestionShares([teaching('one', ['what'], 3), teaching('two', ['what'], 2)])).toEqual([3, 2]);
    expect(finalQuestionShares([brief('one', ['what', 'how']), brief('two', ['what'])])).toEqual([9, 5]);
  });

  it('shows every block under a short number when the lessons have no spec', () => {
    const material = quizMaterial([brief()]);

    expect(material.text).toContain('[1] A meter reports a reading every 15 minutes.');
    expect(material.text).toContain('[2] (step 1) Open Settings.');
    expect(material.text).not.toContain('m-0');
    expect(material.text).not.toContain('Settings menu');
    expect(material.blockIdOf.get('3')).toBe('m-3');
  });

  it('shows only the blocks the taught items cite, the block on each side and the heading above', () => {
    const blocks = [
      block('g-0', 'heading', 'Groups'),
      block('g-1', 'paragraph', 'A group holds meters.'),
      block('g-2', 'paragraph', 'Groups can be nested.'),
      block('g-3', 'paragraph', 'A nested group inherits its parent tariff.'),
      block('g-4', 'paragraph', 'Archived groups stay in reports.'),
      block('g-5', 'heading', 'Tariffs'),
      block('g-6', 'paragraph', 'A tariff sets the price per unit.')
    ];
    const taught: TaughtItem = {
      id: 'groups#f1',
      kind: 'fact',
      pageId: 'groups',
      text: 'A nested group inherits its parent tariff',
      blockIds: ['g-3']
    };
    const withSpec: SectionBrief = {
      ...brief('groups', ['nesting']),
      lessons: [
        {
          key: 'nesting',
          title: 'Nesting groups',
          sources: [{ pageId: 'groups', url: URL_A, title: 'Groups', contentHash: 'hash-g', blocks }],
          spec: { teaches: [taught], objectives: [1], terms: [], words: { min: 120, max: 300 }, mustNotCite: [] }
        }
      ]
    };

    const material = quizMaterial([withSpec]);

    expect(material.text).toContain('[1] (heading) Groups');
    expect(material.text).toContain('[2] Groups can be nested.');
    expect(material.text).toContain('[3] A nested group inherits its parent tariff.');
    expect(material.text).toContain('[4] Archived groups stay in reports.');
    expect(material.text).not.toContain('A group holds meters.');
    expect(material.text).not.toContain('Tariffs');
    expect(material.numberOf.get('g-3')).toBe('3');
  });
});

describe('course writer', () => {
  const plan: CoursePlan = {
    course: {
      key: 'meters',
      title: 'Meters',
      area: 'Meters',
      audience: 'Admins',
      why: 'Start here.',
      pageIds: ['meters']
    },
    title: 'Meters',
    description: 'All about meters.',
    outcomes: ['Explain meters', 'Add a meter', 'Read a meter'],
    level: 'beginner',
    sections: [],
    openQuestions: [],
    issues: []
  };

  it('writes every section and assembles a valid course', async () => {
    const events: string[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        const outline = request.content[request.content.length - 1];
        const key = outline.type === 'text' ? outline.text.match(/section "Section (\w+)"/)![1] : '';
        events.push(`start ${key}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        events.push(`answer ${key}`);

        return [part('## Lesson: what\n\n'), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse({
          check: [numbered({}), numbered({}), numbered({})],
          final: Array.from({ length: 10 }, () => numbered({})),
          practiceTasks: [
            numbered({ type: 'link', options: [], prompt: 'Add a meter in your account and paste its link.' })
          ]
        }) as z.infer<Schema>;
      }
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one', ['what']), brief('two', ['what']), brief('three', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(events.filter((event) => event.startsWith('start'))).toEqual(['start one', 'start two', 'start three']);
    expect(written.issues).toEqual([]);
    expect(written.course.sections.map((section) => section.check.length)).toEqual([3, 3, 3]);
    expect(written.course.finalQuiz).toHaveLength(15);
    expect(written.course.practiceTasks).toHaveLength(1);
    expect(written.stats.images).toBe(3);
  });

  it('keeps writing when the final quiz and the checks fail before the sections are written', async () => {
    const caller = {
      async cited() {
        await new Promise((resolve) => setTimeout(resolve, 20));

        return [part('## Lesson: what\n\n'), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      async structured(): Promise<never> {
        throw new Error('the quiz hit its output limit');
      }
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(written.course.sections).toHaveLength(1);
    expect(written.issues).toEqual([
      'Section "Section one": its check could not be written.',
      'The final quiz could not be written.'
    ]);
  });

  async function quizzes<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
    return request.schema.parse({
      check: [numbered({}), numbered({}), numbered({})],
      final: Array.from({ length: 10 }, () => numbered({})),
      practiceTasks: [
        numbered({ type: 'link', options: [], prompt: 'Add a meter in your account and paste its link.' })
      ]
    }) as z.infer<Schema>;
  }

  function askedLesson(request: LlmRequest): { section: string; lesson: string } {
    const outline = request.content[request.content.length - 1];
    const text = outline.type === 'text' ? outline.text : '';

    return { section: text.match(/section "Section (\w+)"/)![1], lesson: text.match(/^- (\w+): Lesson/m)![1] };
  }

  const VISUAL_PAGE: CatalogueBlock = {
    type: 'html',
    purpose: 'A page.',
    inputSchema: {},
    validate: () => [],
    by: 'page',
    check: 'figures',
    pages: { visual: () => ({}) }
  };
  const textOf = (request: LlmRequest) => (request.content[0].type === 'text' ? request.content[0].text : '');

  async function writtenWithVisuals(
    blockCatalogue: CatalogueBlock[],
    answer: (request: LlmRequest) => unknown,
    holdVisuals?: WriteCourseInput['holdVisuals']
  ) {
    const requests: LlmRequest[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        const { lesson } = askedLesson(request);

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        requests.push(request);
        if (request.system !== VISUALS_SYSTEM) return quizzes(request);

        return request.schema.parse(answer(request)) as z.infer<Schema>;
      }
    };
    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one'), brief('two', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0,
      blockCatalogue,
      holdVisuals
    });

    return { requests, written };
  }

  it("asks for each section's visuals once its lessons are final, leaving the quiz and lesson-items requests as they were", async () => {
    const others = (requests: LlmRequest[]) =>
      requests
        .filter((request) => request.system !== VISUALS_SYSTEM)
        .map(({ role, system, content, maxTokens }) => ({ role, system, content, maxTokens }))
        .sort((left, right) =>
          JSON.stringify([left.system, left.content]).localeCompare(JSON.stringify([right.system, right.content]))
        );
    const none = () => ({ visuals: [] });

    const without = await writtenWithVisuals([QUESTION_BLOCK], none);
    const asked = await writtenWithVisuals([QUESTION_BLOCK, VISUAL_PAGE], none);
    const visuals = asked.requests.filter((request) => request.system === VISUALS_SYSTEM);

    expect(others(without.requests).map((request) => request.system)).toEqual(
      expect.arrayContaining([SECTION_QUIZ_SYSTEM, lessonItemsSystem(reinforcementAsk([QUESTION_BLOCK]))])
    );
    expect(others(asked.requests)).toEqual(others(without.requests));
    expect(without.requests.some((request) => request.system === VISUALS_SYSTEM)).toBe(false);
    expect(without.written).not.toHaveProperty('visuals');
    expect(visuals.map((request) => request.role)).toEqual(['quiz', 'quiz']);
    expect(visuals.map(textOf).sort()).toEqual([
      expect.stringMatching(
        /^<section title="Section one">\n<lesson key="what" title="Lesson what">\n[^<]*A meter reports every 15 minutes\.[^<]*\n<\/lesson>\n<lesson key="how" title="Lesson how">\n[^<]*\n<\/lesson>\n<\/section>$/
      ),
      expect.stringMatching(
        /^<section title="Section two">\n<lesson key="what" title="Lesson what">\n[^<]*\n<\/lesson>\n<\/section>$/
      )
    ]);
    expect(asked.written.visuals).toEqual({ visuals: [], dropped: [], skippedSections: [] });
    expect(asked.written.course).toEqual(without.written.course);
  });

  it('keeps the lessons and lists the section when its visuals request fails or is cut off', async () => {
    const { written } = await writtenWithVisuals([VISUAL_PAGE], (request) => {
      if (textOf(request).startsWith('<section title="Section one">')) throw new Error('overloaded');
      throw new ModelTruncatedError('quiz');
    });

    expect(written.issues).toEqual([]);
    expect(written.course.sections.map((section) => section.lessons.map((lesson) => lesson.key))).toEqual([
      ['what', 'how'],
      ['what']
    ]);
    expect(written.visuals?.visuals).toEqual([]);
    expect(written.visuals?.skippedSections).toHaveLength(2);
    expect(written.visuals?.skippedSections).toEqual(
      expect.arrayContaining([
        { sectionKey: 'one', reason: 'the request for them failed: overloaded' },
        { sectionKey: 'two', reason: 'their answer reached its output limit' }
      ])
    );
  });

  it('sends no visuals request when the build cannot pay for one, and still writes the course', async () => {
    const costs: number[] = [];
    const { requests, written } = await writtenWithVisuals(
      [VISUAL_PAGE],
      () => ({ visuals: [] }),
      async (costUsd) => {
        costs.push(costUsd);
        return null;
      }
    );

    expect(requests.some((request) => request.system === VISUALS_SYSTEM)).toBe(false);
    expect(costs).toHaveLength(2);
    expect(written.issues).toEqual([]);
    expect(written.course.sections).toHaveLength(2);
    expect(written.visuals?.skippedSections.map((entry) => entry.sectionKey).sort()).toEqual(['one', 'two']);
    expect(written.visuals?.skippedSections[0].reason).toMatch(/^the build's budget has too little left over/);
  });

  it('writes one request a lesson, without waiting for the first', async () => {
    const events: string[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        const { section, lesson } = askedLesson(request);
        events.push(`start ${section}/${lesson}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
        events.push(`answer ${section}/${lesson}`);

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      structured: quizzes
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one'), brief('two', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(events.slice(0, 3).sort()).toEqual(['start one/how', 'start one/what', 'start two/what']);
    expect(written.issues).toEqual([]);
    expect(written.course.sections.map((section) => section.lessons.map((lesson) => lesson.key))).toEqual([
      ['what', 'how'],
      ['what']
    ]);
  });

  it('writes the lessons of a section together when the writer works a lesson at a time', async () => {
    const lessons = ['a', 'b', 'c', 'd', 'e', 'f'];
    let inFlight = 0;
    let most = 0;
    const caller = {
      async cited(request: LlmRequest) {
        const { lesson } = askedLesson(request);
        inFlight += 1;
        most = Math.max(most, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlight -= 1;

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      structured: quizzes
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one', lessons)],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(most).toBe(lessons.length);
    expect(written.course.sections[0].lessons.map((lesson) => lesson.key)).toEqual(lessons);
  });

  it('checks each lesson as soon as it is written when the writer works a lesson at a time', async () => {
    const events: string[] = [];
    const withSpecs = brief('one');
    for (const lesson of withSpecs.lessons) {
      lesson.spec = {
        teaches: [
          {
            id: `meters#${lesson.key}`,
            kind: 'fact',
            pageId: 'meters',
            text: 'A meter reports every 15 minutes.',
            blockIds: ['m-0']
          }
        ],
        objectives: [1],
        terms: [],
        words: { min: 1, max: 999 },
        mustNotCite: []
      };
    }
    const caller = {
      async cited(request: LlmRequest) {
        const { lesson } = askedLesson(request);
        await new Promise((resolve) => setTimeout(resolve, lesson === 'how' ? 40 : 5));
        events.push(`written ${lesson}`);

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        if (request.role !== 'conformance') return quizzes(request);

        const prompt = request.content[0];
        events.push(`checked ${prompt.type === 'text' && prompt.text.match(/title="Lesson (\w+)"/)![1]}`);

        return request.schema.parse({ items: [{ ref: 'i1', stated: 'yes', paragraph: 1 }] }) as z.infer<Schema>;
      }
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [withSpecs],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(events).toEqual(['written what', 'checked what', 'written how', 'checked how']);
    expect(written.conformance?.lessons.map((entry) => entry.lessonKey)).toEqual(['what', 'how']);
    expect(written.issues).toEqual([]);
  });

  it('takes the final quiz from the sections', async () => {
    const systems: string[] = [];
    const caller = {
      async cited() {
        return [part('## Lesson: what\n\n'), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        systems.push(request.system);
        const text = request.content[0].type === 'text' ? request.content[0].text : '';
        const wanted = Number(text.match(/final quiz: (\d+)/)![1]);

        return request.schema.parse({
          check: [numbered({}), numbered({}), numbered({})],
          final: Array.from({ length: wanted }, () => numbered({})),
          practiceTasks: [
            numbered({ type: 'link', options: [], prompt: 'Add a meter in your account and paste its link.' })
          ]
        }) as z.infer<Schema>;
      }
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one', ['what']), brief('two', ['what']), brief('three', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(systems).toEqual([SECTION_QUIZ_SYSTEM, SECTION_QUIZ_SYSTEM, SECTION_QUIZ_SYSTEM]);
    expect(written.course.sections.map((section) => section.check.length)).toEqual([3, 3, 3]);
    expect(written.course.finalQuiz).toHaveLength(15);
    expect(written.course.practiceTasks).toHaveLength(1);
    expect(written.issues).toEqual([]);
  });

  it('leaves out a lesson that could not be written, and reports it', async () => {
    const caller = {
      async cited(request: LlmRequest) {
        const { lesson } = askedLesson(request);
        if (lesson === 'how') throw new Error('the writer hit its output limit');

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      structured: quizzes
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one')],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(written.course.sections[0].lessons.map((lesson) => lesson.key)).toEqual(['what']);
    expect(written.issues).toEqual(['Section one: Lesson how was not written: the writer hit its output limit']);
  });

  it('writes the quiz of a section that lost a lesson again from the lessons it kept', async () => {
    let quizRequests = 0;
    const caller = {
      async cited(request: LlmRequest) {
        const { lesson } = askedLesson(request);
        if (lesson === 'how') throw new Error('the writer hit its output limit');

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        quizRequests += 1;
        const prompt = `Quiz ${quizRequests}?`;

        return request.schema.parse({
          check: [numbered({ prompt }), numbered({ prompt }), numbered({ prompt })],
          final: Array.from({ length: 10 }, () => numbered({ prompt })),
          practiceTasks: []
        }) as z.infer<Schema>;
      }
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one')],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(quizRequests).toBe(2);
    expect(written.course.sections[0].check.map((entry) => entry.prompt)).toEqual(['Quiz 2?', 'Quiz 2?', 'Quiz 2?']);
  });

  it('starts every section at least the stagger after the one before, whichever worker starts it', async () => {
    const starts: number[] = [];
    const caller = {
      async cited(request: LlmRequest) {
        const { lesson } = askedLesson(request);
        starts.push(Date.now());

        return [part(`## Lesson: ${lesson}\n\n`), part('A meter reports every 15 minutes.', [cite(0, 1)])];
      },
      structured: quizzes
    };

    await writeCourse(caller, {
      plan,
      briefs: [brief('one', ['what']), brief('two', ['what']), brief('three', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      concurrency: 2,
      staggerMs: 40
    });

    const gaps = starts
      .sort((left, right) => left - right)
      .slice(1)
      .map((start, index) => start - starts[index]);
    expect(gaps.every((gap) => gap >= 35)).toBe(true);
  });

  it('keeps the first attempt at a lesson when the retry writes as many lessons with more problems', async () => {
    let attempt = 0;
    const badBlock = '\n\n```block:process\nnot json\n```';
    const caller = {
      async cited() {
        attempt += 1;

        return [
          part('## Lesson: what\n\n'),
          part('A meter reports every 15 minutes.', [cite(0, 1)]),
          part(attempt === 1 ? badBlock : `${badBlock}${badBlock}`)
        ];
      },
      structured: quizzes
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0,
      blockCatalogue: [PROCESS_BLOCK]
    });

    expect(attempt).toBe(2);
    expect(written.issues.filter((issue) => issue.includes('not one JSON object'))).toHaveLength(1);
  });

  it('counts the screenshots shown on catalogued blocks with the image blocks', async () => {
    const caller = {
      async cited() {
        return [
          part('## Lesson: what\n\n```block:process\n{"steps":["'),
          part('Open Settings.', [cite(1, 2)]),
          part('","'),
          part('Choose Add meter.', [cite(3, 4)]),
          part('"]}\n```')
        ];
      },
      structured: quizzes
    };

    const written = await writeCourse(caller, {
      plan,
      briefs: [brief('one', ['what'])],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0,
      blockCatalogue: [{ ...PROCESS_BLOCK, withItemImage: (input) => input }]
    });
    const blocks = written.course.sections[0].lessons[0].blocks;
    const shown = blocks.reduce(
      (total, entry) => total + (entry.type === 'image' ? 1 : entry.type === 'block' ? (entry.images?.length ?? 0) : 0),
      0
    );

    expect(blocks.some((entry) => entry.type === 'block' && entry.images?.length)).toBe(true);
    expect(written.stats.images).toBe(shown);
  });

  it('uses the English labels as written and translates them once for another language', async () => {
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse({
          ...ENGLISH_PACKAGE_LABELS,
          source: 'Quelle',
          sectionCheck: 'Test: {section}'
        }) as z.infer<Schema>;
      }
    };

    expect(await packageLabels(caller, 'en-GB')).toBe(ENGLISH_PACKAGE_LABELS);
    expect(await packageLabels(caller, 'de')).toMatchObject({ source: 'Quelle', sectionCheck: 'Test: {section}' });
  });

  it('keeps every translated part and falls back to English only for the part that fails', async () => {
    const english = ENGLISH_PACKAGE_LABELS.pages!;
    const french = {
      source: 'Source',
      note: 'Remarque',
      tip: 'Astuce',
      warning: 'Attention',
      sectionCheck: 'Contrôle : {section}',
      finalQuiz: '{course} : quiz final',
      practice: '{course} : pratique',
      outcomes: 'Vous saurez :',
      pages: {
        ...english,
        practice: { ...english.practice, check: 'Vérifier', round: 'Manche {n}' },
        recap: { ...english.recap, title: 'Récapitulatif' }
      }
    };
    const answering = (answer: object) => ({
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse(answer) as z.infer<Schema>;
      }
    });

    const labels = await packageLabels(answering(french), 'fr');
    expect(labels).toMatchObject({ note: 'Remarque', pages: { recap: { title: 'Récapitulatif' } } });
    expect(labels.pages!.practice).toEqual(english.practice);

    const badCore = await packageLabels(answering({ ...french, finalQuiz: 'Quiz final' }), 'fr');
    expect(badCore).toMatchObject({
      note: 'Note',
      finalQuiz: '{course}: final quiz',
      pages: { recap: { title: 'Récapitulatif' } }
    });
  });
});

const BLOCKS: CorpusBlock[] = [
  { id: 'm-0', kind: 'paragraph', text: 'A meter reports a reading every 15 minutes.', headingPath: [] },
  { id: 'm-1', kind: 'step', text: 'Open Settings.', stepNumber: 1, headingPath: [] },
  { id: 'm-2', kind: 'step', text: 'Choose Add meter.', stepNumber: 2, headingPath: [] },
  { id: 'm-3', kind: 'step', text: 'Save the meter.', stepNumber: 3, headingPath: [] }
];
const CONFORM_STEPS: TaughtItem = {
  id: 'meters#s1',
  kind: 'procedure',
  pageId: 'meters',
  text: 'Add a meter',
  blockIds: ['m-1', 'm-2', 'm-3'],
  stepCount: 3
};
const conformContext = {
  courseTitle: 'Meters',
  audience: 'Admins',
  outcomes: ['Add meters'],
  glossary: [],
  fetchedAt: 'now'
};

function conformBrief(): SectionBrief {
  return {
    courseKey: 'meters',
    courseTitle: 'Meters',
    section: { key: 'add', title: 'Section add', objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
    lessons: [
      {
        key: 'how',
        title: 'Lesson how',
        sources: [{ pageId: 'meters', url: URL_A, title: 'Add a meter', contentHash: 'hash-a', blocks: BLOCKS }],
        spec: { teaches: [CONFORM_STEPS], objectives: [1], terms: [], words: { min: 1, max: 999 }, mustNotCite: [] }
      }
    ],
    siblingTitles: [],
    glossary: []
  };
}

describe('conformance citations', () => {
  it('runs the code checks again after citing the plan’s blocks, so a complete list is not sent back', async () => {
    const rewrites: LlmRequest[] = [];
    const fake = {
      async cited(request: LlmRequest): Promise<CitedTextPart[]> {
        rewrites.push(request);

        return [];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse({ items: [{ ref: 'i1', stated: 'yes', paragraph: 1 }] }) as z.infer<Schema>;
      }
    };
    const section = toWrittenSection(
      [
        { text: '## Lesson: how\n\n', citations: [] },
        {
          text: '1. Open Settings.\n2. Choose Add meter.\n3. Save the meter.',
          citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }]
        }
      ],
      conformBrief(),
      sourceResults(conformBrief()),
      'now'
    );

    const conformed = await conformSection(fake, conformContext, conformBrief(), section);
    const [verdict] = conformed.conformance;
    const [procedure] = conformed.section.lessons[0].blocks;

    expect(rewrites).toEqual([]);
    expect(conformed.conformance.map((entry) => entry.lessonKey)).toEqual(['how']);
    expect(procedure.type === 'text' && procedure.citations.flatMap((citation) => citation.blockIds)).toEqual(
      expect.arrayContaining(['m-1', 'm-2', 'm-3'])
    );
    expect(verdict.failures).toEqual([]);
    expect(conformed.unchecked).toEqual([]);
  });

  it('keeps a lesson whose conformance check failed and lists it as unchecked', async () => {
    const failing = {
      async cited(): Promise<CitedTextPart[]> {
        return [];
      },
      async structured(): Promise<never> {
        throw new Error('overloaded');
      }
    };
    const section = toWrittenSection(
      [
        { text: '## Lesson: how\n\n', citations: [] },
        { text: 'Open Settings.', citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }] }
      ],
      conformBrief(),
      sourceResults(conformBrief()),
      'now'
    );

    const conformed = await conformSection(failing, conformContext, conformBrief(), section);

    expect(conformed.section.lessons.map((lesson) => lesson.key)).toEqual(['how']);
    expect(conformed.conformance).toEqual([]);
    expect(conformed.unchecked).toEqual([{ lessonKey: 'how', reason: 'overloaded' }]);
  });
});

const QUIZ_BLOCKS: CorpusBlock[] = [
  { id: 'm-0', kind: 'paragraph', text: 'A meter reports a reading every 15 minutes.', headingPath: [] },
  { id: 'm-1', kind: 'step', text: 'Open Settings.', stepNumber: 1, headingPath: [] }
];

function quizBrief(key: string): SectionBrief {
  return {
    courseKey: 'meters',
    courseTitle: 'Meters',
    section: { key, title: `Section ${key}`, objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
    lessons: [
      {
        key: `${key}-what`,
        title: `Lesson ${key}`,
        sources: [{ pageId: 'meters', url: URL_A, title: 'Add a meter', contentHash: 'hash-a', blocks: QUIZ_BLOCKS }]
      }
    ],
    siblingTitles: [],
    glossary: []
  };
}

function quizQuestion(overrides: Partial<QuestionDraft>): QuestionDraft {
  return {
    type: 'single',
    prompt: 'How often does a meter report?',
    options: [
      { label: 'Every 15 minutes', correct: true },
      { label: 'Every hour', correct: false },
      { label: 'Once a day', correct: false }
    ],
    orderedSteps: [],
    supportBlockIds: ['1'],
    factRef: '',
    answer: false,
    bloom: 'remember',
    ...overrides
  };
}

const quizPlan: CoursePlan = {
  course: {
    key: 'meters',
    title: 'Meters',
    area: 'Meters',
    audience: 'Admins',
    why: 'Start here.',
    pageIds: ['meters']
  },
  title: 'Meters',
  description: 'All about meters.',
  outcomes: ['Explain meters', 'Add a meter', 'Read a meter'],
  level: 'beginner',
  sections: [],
  openQuestions: [],
  issues: []
};

describe('quiz assembly', () => {
  it('keeps the section check of the first answer when the retry only fixes the final questions', async () => {
    let calls = 0;
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        calls += 1;
        const trueFalse = quizQuestion({
          type: 'true-false',
          answer: true,
          options: [
            { label: 'True', correct: true },
            { label: 'False', correct: false }
          ]
        });

        return request.schema.parse({
          check: calls === 1 ? [quizQuestion({}), quizQuestion({}), quizQuestion({})] : [],
          final: calls === 1 ? [trueFalse] : Array.from({ length: 5 }, () => quizQuestion({})),
          practiceTasks: []
        }) as z.infer<Schema>;
      }
    };

    const quiz = await sectionQuiz(caller, quizBrief('one'), 4);

    expect(calls).toBe(2);
    expect(quiz.check.questions).toHaveLength(3);
    expect(quiz.final.questions).toHaveLength(4);
  });

  it('builds the final quiz and practice tasks only from sections that were written', async () => {
    const caller = {
      async cited(request: LlmRequest): Promise<CitedTextPart[]> {
        const outline = request.content[request.content.length - 1];
        if (outline.type === 'text' && outline.text.includes('Section two')) throw new Error('writer failed');

        return [
          { text: '## Lesson: one-what\n\n', citations: [] },
          {
            text: 'A meter reports every 15 minutes.',
            citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }]
          }
        ];
      },
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        const prompt = request.content[0].type === 'text' ? request.content[0].text : '';
        const section = prompt.includes('Section two') ? 'two' : 'one';

        return request.schema.parse({
          check: [quizQuestion({}), quizQuestion({}), quizQuestion({})],
          final: Array.from({ length: 5 }, () => quizQuestion({ prompt: `From section ${section}?` })),
          practiceTasks: [quizQuestion({ type: 'link', options: [], prompt: `Task of section ${section}.` })]
        }) as z.infer<Schema>;
      }
    };

    const written = await writeCourse(caller, {
      plan: quizPlan,
      briefs: [quizBrief('one'), quizBrief('two')],
      glossary: [],
      fetchedAt: 'now',
      staggerMs: 0
    });

    expect(written.course.sections.map((section) => section.key)).toEqual(['one']);
    expect(written.course.finalQuiz.length).toBeGreaterThan(0);
    expect(written.course.finalQuiz.every((entry) => entry.prompt === 'From section one?')).toBe(true);
    expect(written.course.practiceTasks.map((task) => task.prompt)).toEqual(['Task of section one.']);
  });
});

const WRITER_BLOCKS: CorpusBlock[] = [
  { id: 'm-0', kind: 'paragraph', text: 'A meter reports a reading every 15 minutes.', headingPath: [] },
  { id: 'm-1', kind: 'step', text: 'Open Settings.', headingPath: [], stepNumber: 1 },
  { id: 'm-2', kind: 'step', text: 'Save the meter.', headingPath: [], stepNumber: 2 }
];

function writerBrief(lessonKey: string): SectionBrief {
  return {
    courseKey: 'meters',
    courseTitle: 'Meters',
    section: { key: 'add', title: 'Add meters', objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
    lessons: [
      {
        key: lessonKey,
        title: `Lesson ${lessonKey}`,
        sources: [
          {
            pageId: 'meters',
            url: 'https://acme.com/docs/meters',
            title: 'Meters',
            contentHash: 'h',
            blocks: WRITER_BLOCKS
          }
        ]
      }
    ],
    siblingTitles: [],
    glossary: []
  };
}

function writerCite(start: number, end: number): SourceSpan {
  return { sourceIndex: 0, startBlockIndex: start, endBlockIndex: end };
}

function writerWritten(parts: CitedTextPart[]) {
  return toWrittenSection(parts, writerBrief('how'), sourceResults(writerBrief('how')), 'now').lessons[0];
}

describe('toWrittenSection', () => {
  it('does not credit prose with the citations of a not-in-sources remark after it', () => {
    const lesson = writerWritten([
      part('## Lesson: how\n\nMeters matter. '),
      part('[NOT IN SOURCES] Billing.', [writerCite(0, 1)]),
      part('\n\nA meter reports every 15 minutes.', [writerCite(0, 1)])
    ]);

    expect(lesson.uncitedParagraphs).toBe(1);
    expect(lesson.blocks).toHaveLength(1);
  });

  it('keeps uncited prose before a callout that follows it', () => {
    const lesson = writerWritten([
      part('## Lesson: how\n\n'),
      part('A meter reports every 15 minutes.', [writerCite(0, 1)]),
      part('\n\nBefore you start, check your role.'),
      part('\n\n> Warning: Save before you leave.', [writerCite(2, 3)]),
      part('\n\nOpen Settings.', [writerCite(1, 2)])
    ]);

    expect(lesson.blocks.map((block) => ('html' in block ? block.html : ''))).toEqual([
      '<p>A meter reports every 15 minutes.</p>\n<p>Before you start, check your role.</p>',
      '<p>Save before you leave.</p>',
      '<p>Open Settings.</p>'
    ]);
  });

  it('keeps uncited prose after a callout after it, in the order written', () => {
    const lesson = writerWritten([
      part('## Lesson: how\n\n'),
      part('A meter reports every 15 minutes.', [writerCite(0, 1)]),
      part('\n\n> Warning: Save before you leave.', [writerCite(2, 3)]),
      part('\n\nThat is all for meters.')
    ]);

    expect(lesson.blocks.map((block) => [block.type, 'html' in block ? block.html : ''])).toEqual([
      ['text', '<p>A meter reports every 15 minutes.</p>'],
      ['callout', '<p>Save before you leave.</p>'],
      ['text', '<p>That is all for meters.</p>']
    ]);
    expect(lesson.blocks[2]).toMatchObject({ citations: [] });
  });

  it('writes a link as its label alone, whatever its scheme', () => {
    const lesson = writerWritten([
      part('## Lesson: how\n\n'),
      part('Open [Settings](https://acme.com/settings) or [this](javascript:alert(1)) and <https://acme.com>.', [
        writerCite(1, 2)
      ])
    ]);

    expect(lesson.blocks).toMatchObject([{ type: 'text', html: '<p>Open Settings or this and https://acme.com.</p>' }]);
  });

  it('splits lessons only at markers outside fenced code', () => {
    const section = toWrittenSection(
      [
        part('## Lesson: how\n\n'),
        part('Write this in a note:\n\n```\n## Lesson: what\n```\n\nA meter reports every 15 minutes.', [
          writerCite(0, 1)
        ])
      ],
      writerBrief('how'),
      sourceResults(writerBrief('how')),
      'now'
    );

    expect(section.lessons).toHaveLength(1);
    expect(section.lessons[0].blocks.map((block) => ('html' in block ? block.html : '')).join('')).toContain(
      'A meter reports every 15 minutes.'
    );
  });

  it('closes a four-backtick example before looking for the next lesson marker', () => {
    const section = toWrittenSection(
      [
        part('## Lesson: how\n\n'),
        part(
          'Copy this config:\n\n````\n## Lesson: what\n```\nnot a closer\n````\n\nA meter reports every 15 minutes.',
          [writerCite(0, 1)]
        ),
        part('\n## Lesson: what\n\n'),
        part('Another lesson.', [writerCite(1, 2)])
      ],
      brief('add', ['how', 'what']),
      sourceResults(brief('add', ['how', 'what'])),
      'now'
    );

    expect(section.lessons.map((lesson) => lesson.key)).toEqual(['how', 'what']);
    expect(section.lessons[1].blocks.map((block) => ('html' in block ? block.html : '')).join('')).toContain(
      'Another lesson.'
    );
  });

  it('writes an image in the prose as its alt text', () => {
    const lesson = writerWritten([
      part('## Lesson: how\n\n'),
      part('![Settings menu](https://acme.com/img/settings.png) Open Settings.', [writerCite(1, 2)])
    ]);

    expect(lesson.blocks).toMatchObject([{ type: 'text', html: '<p>Settings menu Open Settings.</p>' }]);
  });
});
