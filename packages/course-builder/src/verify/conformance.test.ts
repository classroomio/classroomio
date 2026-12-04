import { describe, expect, it, vi } from 'vitest';
import type * as z from 'zod/v4';
import type { LlmRequest } from '../llm/types';
import type { PackageCourse, QuizQuestion } from '../package/schema';
import type { LessonSpec, TaughtItem } from '../plan/lesson-spec';
import {
  codeConformance,
  lessonConformance,
  needsRewrite,
  statedFailures,
  figureProblems,
  figureReading,
  numberColumns,
  numberedListCounts,
  unstatedFigures,
  type ConformanceLesson
} from './conformance';
import type { CatalogueBlock } from '../write/section-writer';
import { mergeSmallSections } from './section-merges';
import { checkCourse } from './check-course';

const FACT: TaughtItem = {
  id: 'meters#f1',
  kind: 'fact',
  pageId: 'meters',
  text: 'A meter reports every 15 minutes.',
  blockIds: ['m-0']
};
const PROCEDURE: TaughtItem = {
  id: 'meters#s1',
  kind: 'procedure',
  pageId: 'meters',
  text: 'Add a meter',
  blockIds: ['m-1', 'm-3', 'm-4'],
  stepCount: 3
};

function citation(...blockIds: string[]) {
  return { pageUrl: 'https://acme.com/meters', blockIds, contentHash: 'h', fetchedAt: 'now' };
}

function lesson(blocks: ConformanceLesson['blocks'], uncitedParagraphs = 0): ConformanceLesson {
  return { key: 'add', title: 'Add a meter', blocks, uncitedParagraphs };
}

function spec(overrides: Partial<LessonSpec> = {}): LessonSpec {
  return {
    teaches: [FACT, PROCEDURE],
    objectives: [1],
    terms: ['Add meter'],
    words: { min: 10, max: 300 },
    mustNotCite: ['m-9'],
    ...overrides
  };
}

const GOOD = lesson([
  {
    type: 'text',
    html: '<p>A meter reports a reading every 15 minutes, so data stays current.</p>',
    citations: [citation('m-0')]
  },
  {
    type: 'text',
    html: '<ol><li>Open Settings.</li><li>Choose Add meter.</li><li>Save the meter.</li></ol>',
    citations: [citation('m-1', 'm-3', 'm-4')]
  }
]);

describe('code conformance', () => {
  it('passes a lesson that cites every item, lists the procedure, uses the terms and stays in its lane', () => {
    expect(codeConformance(GOOD, spec())).toEqual([]);
  });

  it('names each check a lesson fails', () => {
    const weak = lesson(
      [
        { type: 'text', html: '<p>Open settings and add one in two steps.</p>', citations: [citation('m-1', 'm-9')] },
        { type: 'text', html: '<ol><li>Open Settings.</li></ol>', citations: [citation('m-3')] }
      ],
      2
    );

    expect(codeConformance(weak, spec({ words: { min: 50, max: 300 } }))).toEqual([
      {
        check: 'fact-cited',
        subject: 'meters#f1',
        problem: 'Teach "A meter reports every 15 minutes", citing the source.'
      },
      {
        check: 'procedure',
        subject: 'meters#s1',
        problem: 'Show all 3 steps of "Add a meter" as a numbered list, citing the source.'
      },
      { check: 'terms', subject: 'Add meter', problem: 'Use the name "Add meter" exactly as written.' },
      { check: 'length', problem: 'The lesson has 10 words; aim for 50 to 300.' },
      { check: 'cited-prose', problem: '2 paragraphs cite nothing; cite every factual paragraph.' },
      { check: 'overlap', problem: 'The lesson cites 1 blocks another lesson teaches; leave that material to it.' }
    ]);
  });

  it('matches terms whatever their case or Unicode form, and lets a two-step procedure be prose', () => {
    const shortProcedure = { ...PROCEDURE, stepCount: 2 };
    const prose = lesson([
      {
        type: 'text',
        html: '<p>Choose ADD METER and save. A meter reports every 15 minutes.</p>',
        citations: [citation('m-0', 'm-3')]
      }
    ]);

    expect(codeConformance(prose, spec({ teaches: [FACT, shortProcedure] }))).toEqual([]);
  });

  it('takes a catalogued block that cites a procedure and holds its steps as the numbered list, and checks its input', () => {
    const steps = [
      { id: 'a', heading: 'Open', body: 'Open Settings.' },
      { id: 'b', heading: 'Add', body: 'Choose Add meter.' },
      { id: 'c', heading: 'Save', body: 'Save the meter.' }
    ];
    const withBlock = lesson([
      GOOD.blocks[0],
      { type: 'block', blockType: 'process', input: { steps }, citations: [citation('m-1', 'm-3', 'm-4')] }
    ]);
    const catalogue = [
      {
        type: 'process',
        purpose: 'Numbered steps.',
        inputSchema: {},
        validate: (input: Record<string, unknown>) =>
          (input.steps as unknown[]).length > 2 ? ['steps: at most 2'] : [],
        by: 'writer' as const,
        check: 'claims' as const
      }
    ];

    expect(codeConformance(withBlock, spec()).map((failure) => failure.check)).toEqual(['block-input']);
    expect(codeConformance(withBlock, spec(), catalogue)).toEqual([
      { check: 'block-input', subject: 'process', problem: 'Fix the process block: steps: at most 2.' }
    ]);
    expect(codeConformance(withBlock, spec(), [{ ...catalogue[0], validate: () => [] }])).toEqual([]);
  });

  it('wants at least two items in every list the block schema declares at the top of its input', () => {
    const block = (input: Record<string, unknown>) =>
      lesson([GOOD.blocks[0], { type: 'block', blockType: 'tabs', input, citations: [citation('m-1')] }]);
    const tabs = {
      type: 'tabs',
      purpose: 'Tabs.',
      inputSchema: {
        type: 'object',
        properties: { align: { type: 'string' }, tabs: { type: 'array', items: { type: 'object' } } }
      },
      validate: () => [],
      by: 'writer' as const,
      check: 'claims' as const
    };
    const one = [{ id: 'a', name: 'Web', note: 'Open the web app.' }];

    expect(codeConformance(block({ align: 'left', tabs: one }), spec({ teaches: [FACT], terms: [] }), [tabs])).toEqual([
      {
        check: 'block-input',
        subject: 'tabs',
        problem: 'Fix the tabs block: tabs holds fewer than 2 items, so write it as Markdown instead.'
      }
    ]);
    expect(
      codeConformance(
        block({ align: 'left', tabs: [...one, { id: 'b', name: 'Mobile', note: 'Open the app.' }] }),
        spec({ teaches: [FACT], terms: [] }),
        [tabs]
      )
    ).toEqual([]);
  });

  it('wants every step the page numbers, and allows one fewer when the card counted the cited blocks', () => {
    const twoSteps = lesson([
      { type: 'text', html: '<p>A meter reports every 15 minutes. Add meter.</p>', citations: [citation('m-0')] },
      {
        type: 'text',
        html: '<ol><li>Open Settings.</li><li>Save the meter.</li></ol>',
        citations: [citation('m-1', 'm-3', 'm-4')]
      }
    ]);
    const failed = (procedure: TaughtItem) =>
      codeConformance(twoSteps, spec({ teaches: [FACT, procedure] })).map((failure) => failure.check);

    expect(failed({ ...PROCEDURE, stepsNumbered: true })).toEqual(['procedure']);
    expect(failed(PROCEDURE)).toEqual([]);
  });
});

describe('catalogued block rules', () => {
  const basics = spec({ teaches: [FACT], terms: [] });
  const problems = (blocks: ConformanceLesson['blocks'], catalogue: CatalogueBlock[], sources = new Map()) =>
    codeConformance(lesson(blocks), basics, catalogue, sources).map((failure) => failure.problem);

  it('sends back a block naming a ready-made block the lesson was not offered', () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => ['title: required'],
      by: 'writer',
      check: 'figures',
      fromTable: (table) => ({ title: table.measure })
    };
    const named: ConformanceLesson['blocks'] = [
      GOOD.blocks[0],
      { type: 'block', blockType: 'chart', input: { candidate: 'c9' }, citations: [] }
    ];

    expect(problems(named, [CHART])).toEqual([
      'Fix the chart block: no chart "c9" was offered for this lesson; name an offered one or write the passage as text.'
    ]);
  });

  it('never lets the writer use a block type the quiz stage writes', () => {
    const QUESTION: CatalogueBlock = {
      type: 'multiple_choice',
      purpose: 'One question.',
      inputSchema: {},
      validate: () => [],
      by: 'quiz',
      from: 'question',
      fromQuestion: (question) => ({ question: question.prompt })
    };
    const asked: ConformanceLesson['blocks'] = [
      GOOD.blocks[0],
      { type: 'block', blockType: 'multiple_choice', input: { question: 'How often?' }, citations: [citation('m-0')] }
    ];

    expect(problems(asked, [QUESTION])).toEqual([
      'Fix the multiple_choice block: this block type cannot be used; write it as Markdown.'
    ]);
  });

  it('wants every number of a figures block written in the text it cites, and asks for text otherwise', () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'figures'
    };
    const sources = new Map([['m-0', { text: 'Basic has 1,250 users and Pro 3.4k users; 12.5% pay yearly.' }]]);
    const chart = (...values: number[]): ConformanceLesson['blocks'] => [
      GOOD.blocks[0],
      {
        type: 'block',
        blockType: 'chart',
        input: {
          title: 'Users',
          type: 'bar',
          points: values.map((value, index) => ({ id: `p${index}`, label: 'Plan', value }))
        },
        citations: [citation('m-0')]
      }
    ];

    expect(problems(chart(1250, 3400), [CHART], sources)).toEqual([]);
    expect(problems(chart(1250, 4650), [CHART], sources)).toEqual([
      'Fix the chart block: 4650 is not written in the text it cites, so write that passage as text instead.'
    ]);
    expect(problems(chart(1250, 3400), [CHART])).toEqual([
      'Fix the chart block: 1250, 3400 are not written in the text it cites, so write that passage as text instead.'
    ]);
  });

  it('wants the numbers of a figures block written as quantities in one unit form, then asks its entry', () => {
    const reading = (text: string, ...values: number[]) =>
      figureReading({ points: values.map((value) => ({ value })) }, text);

    expect(reading('Basic has 1,250 users and Pro 3.4k users; 12.5% pay yearly.', 1250, 3400, 12.5)).toEqual({
      unit: '',
      problems: ['its numbers are written in different units in the text it cites (user, %)']
    });
    expect(reading('Email 45%, chat 30% and phone 25%.', 45, 30, 25)).toEqual({ unit: '%', problems: [] });
    expect(reading('Starter costs $29 and Team $99.', 29, 99)).toEqual({ unit: '$', problems: [] });
    expect(reading('North 12, South 30, East 7.', 12, 30, 7)).toEqual({ unit: '', problems: [] });
    expect(reading('Released in 2019, then in 2021.', 2019, 2021).problems).toEqual([
      '2019 is a year, version, id or phone number in the text it cites, not a quantity',
      '2021 is a year, version, id or phone number in the text it cites, not a quantity'
    ]);
    expect(reading('Use version 3.22 or v4.1.', 3.22, 4.1).problems).toHaveLength(2);
    expect(reading('Open port 8080 and port 443.', 8080, 443).problems).toHaveLength(2);
    expect(reading('Call +33 612345678 or ID: 4512.', 612345678, 4512).problems).toHaveLength(2);

    const asked: Array<{ unit: string; text: string }> = [];
    const CHECKED: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'figures',
      figures: (_, cited) => {
        asked.push(cited);

        return cited.unit === '%' ? [] : ['use a bar chart'];
      }
    };
    const pie = (text: string, ...values: number[]) =>
      figureProblems(CHECKED, { points: values.map((value) => ({ value })) }, text);

    expect(pie('Email 45%, chat 30% and phone 25%.', 45, 30, 25)).toEqual([]);
    expect(pie('Email 45, chat 30 and phone 25.', 45, 30, 25)).toEqual(['use a bar chart']);
    expect(pie('Email 45%, chat 30 and phone 25.', 45, 30, 26)).toEqual(['26 is not written in the text it cites']);
    expect(asked).toEqual([
      { unit: '%', text: 'Email 45%, chat 30% and phone 25%.' },
      { unit: '', text: 'Email 45, chat 30 and phone 25.' }
    ]);
  });

  it('reads the columns of numbers a source table or list gives for several labelled things', () => {
    const table = (header: string[], ...rows: string[][]) => ({
      kind: 'table' as const,
      headingPath: ['Results', 'Area A'],
      text: `<table><tr>${header.map((cell) => `<th>${cell}</th>`).join('')}</tr>${rows
        .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
        .join('')}</table>`
    });
    const values = (columns: ReturnType<typeof numberColumns>) =>
      columns.map((column) => [column.measure, column.unit, column.rows.map((row) => `${row.label}=${row.value}`)]);

    const results = numberColumns(
      table(
        ['Degree', 'Applicants', 'Places', 'Ratio', 'Lowest score'],
        ['Medicine', '4,709', '55', '86:1', '1,469.125'],
        ['Psychology', '1,164', '48', '25:1', '1,192.625'],
        ['Total', '5,873', '103', '-', '-']
      )
    );
    expect(results.map((column) => [column.caption, column.label])).toEqual([
      ['Area A', 'Degree'],
      ['Area A', 'Degree'],
      ['Area A', 'Degree']
    ]);
    expect(values(results)).toEqual([
      ['Applicants', '', ['Medicine=4709', 'Psychology=1164']],
      ['Places', '', ['Medicine=55', 'Psychology=48']],
      ['Lowest score', '', ['Medicine=1469.125', 'Psychology=1192.625']]
    ]);
    expect(
      values(numberColumns(table(['Channel', 'Share'], ['Email', '45%'], ['Chat', '30 %'], ['Phone', '25%'])))
    ).toEqual([['Share', '%', ['Email=45', 'Chat=30', 'Phone=25']]]);
    expect(values(numberColumns(table(['Plan', 'Fee'], ['Basic', '€1,5'], ['Pro', '€12'])))).toEqual([
      ['Fee', '€', ['Basic=1.5', 'Pro=12']]
    ]);
    expect(
      values(numberColumns(table(['Rank', 'Skill', 'Adverts'], ['1', 'SQL', '56%'], ['2', 'Excel', '45%'])))
    ).toEqual([['Adverts', '%', ['SQL=56', 'Excel=45']]]);
    expect(
      numberColumns(table(['Region', 'Median'], ['North', '£45,000'], ['London', '57,500'])),
      'mixed units'
    ).toEqual([]);
    expect(numberColumns(table(['Product', 'Released'], ['A', '2019'], ['B', '2021'])), 'years').toEqual([]);
    expect(numberColumns(table(['Product', 'Version'], ['A', '3.2'], ['B', '4.1'])), 'versions').toEqual([]);
    expect(numberColumns(table(['Status', 'Meaning'], ['400', 'Bad request'], ['403', 'Forbidden'])), 'codes').toEqual(
      []
    );
    expect(numberColumns(table(['Code', 'Amount'], ['MRP_DDE', '500'], ['MRP_DDE', '0'])), 'same labels').toEqual([]);
    expect(numberColumns(table(['Metric', '2026'], ['Places', '108'], ['Schools', '82'])), 'measures').toEqual([]);
    expect(
      numberColumns(table(['Step', 'Count'], ['Open', '1'], ['Save', '2'], ['Close', '3'])),
      'item numbers'
    ).toEqual([]);
    expect(
      numberColumns(
        table(['Skill', 'Adverts'], ...Array.from({ length: 13 }, (_, index) => [`Skill ${index}`, `${index + 1}%`]))
      ),
      'more rows than a chart shows, not cut to a selection the source did not make'
    ).toEqual([]);
    expect(numberColumns(table(['Plan', 'Users'], ['Basic', '1,250']))).toEqual([]);
    expect(
      values(
        numberColumns({ kind: 'list', headingPath: [], text: '- North: 12 sites\n- South: 30 sites\n- East: 7 sites' })
      )
    ).toEqual([['', 'site', ['North=12', 'South=30', 'East=7']]]);
    expect(
      numberColumns({ kind: 'list', headingPath: [], text: '- Open Settings.\n- Choose 2 meters.\n- Save.' })
    ).toEqual([]);
    expect(numberColumns({ kind: 'paragraph', headingPath: [], text: 'North: 12, South: 30, East: 7.' })).toEqual([]);
  });

  it('reads the number formats a page writes, but computes nothing', () => {
    const figures = (text: string, ...values: number[]) =>
      unstatedFigures({ points: values.map((value) => ({ value })) }, text);

    expect(figures('1.234 visits and 1,5 hours', 1234, 1.234, 1.5)).toEqual([]);
    expect(figures('1 234 567 rows, 10\u202f000 users, 2.500,75 €', 1234567, 10000, 2500.75)).toEqual([]);
    expect(figures('45% of $1.2M, 3 million calls, 2bn rows', 45, 1200000, 3000000, 2000000000)).toEqual([]);
    expect(figures('The source reports 3.4k users and 5k users.', 3400, 5000)).toEqual([]);
    expect(figures('The source reports 3.4k users and 5k users.', 3.4, 5)).toEqual([3.4, 5]);
    expect(figures('12kg, then 12 kg', 12, 12000)).toEqual([12000]);
    expect(figures('Basic 40, Pro 60', 40, 60, 100, 0.4)).toEqual([100, 0.4]);
    expect(figures('Step 1 2024', 1, 2024)).toEqual([]);
  });

  it('keeps the sign of a number, and never takes a range or a product code for one', () => {
    const figures = (text: string, ...values: number[]) =>
      unstatedFigures({ points: values.map((value) => ({ value })) }, text);

    expect(figures('The balance is -12 dollars.', -12)).toEqual([]);
    expect(figures('The balance is -12 dollars.', 12)).toEqual([12]);
    expect(figures('The balance is -$12.', -12)).toEqual([]);
    expect(figures('The balance is -$12.', 12)).toEqual([12]);
    expect(figures('Losses of -$12 and -$20.', -12, -20)).toEqual([]);
    expect(figures('A loss of \u22121.5 million.', -1500000)).toEqual([]);
    expect(figures('Pages 10-12 and COVID-19.', 12, 19)).toEqual([]);
    expect(figures('Pages 10-12.', -12)).toEqual([-12]);
  });

  it('never reads a whole count as its neighbour, however large', () => {
    const figures = (text: string, ...values: number[]) =>
      unstatedFigures({ points: values.map((value) => ({ value })) }, text);

    expect(figures('1,000,000,000 users', 1000000001)).toEqual([1000000001]);
    expect(figures('1,000,000,000 users', 1000000000)).toEqual([]);
    expect(figures('2.3 million users and 1.7bn rows', 2300000, 1700000000)).toEqual([]);
  });

  it('reads a dot-grouped number with a unit as a quantity, and a dotted version as none', () => {
    const reading = (text: string, ...values: number[]) =>
      figureReading({ points: values.map((value) => ({ value })) }, text);

    expect(reading('2.500.000 users in Europe and 1.200.000 users in Asia.', 2500000, 1200000)).toEqual({
      unit: 'user',
      problems: []
    });
    expect(reading('Upgrade to version 2.500.000 now.', 2500000).problems).toHaveLength(1);
    expect(reading('It reached 2.500.000.', 2500000).problems).toHaveLength(1);
  });

  it('offers no chart of a list that leaves a row it cannot read', () => {
    expect(
      numberColumns({
        kind: 'list',
        headingPath: [],
        text: '- North: 12 sites\n- South: unavailable\n- East: 7 sites'
      })
    ).toEqual([]);
    expect(
      numberColumns({
        kind: 'table',
        headingPath: [],
        text: '<table><tr><th>Region</th><th>Users</th></tr><tr><td>North</td><td>12</td></tr><tr><td>South</td><td>30</td></tr></table>'
      }).map((column) => column.measure)
    ).toEqual(['Users']);
    expect(
      numberColumns({
        kind: 'table',
        headingPath: [],
        text: '<table><tr><th colspan="2">Users</th></tr><tr><th>Active</th><th>Inactive</th></tr><tr><td>North</td><td>12</td></tr><tr><td>South</td><td>30</td></tr></table>'
      })
    ).toEqual([]);
    expect(
      numberColumns({
        kind: 'table',
        headingPath: [],
        text: '<table><tr><th>Region</th><th>Users</th></tr><tr><th>Area</th><th>Count</th></tr><tr><td>North</td><td>12</td></tr><tr><td>South</td><td>30</td></tr></table>'
      })
    ).toEqual([]);
    expect(
      numberColumns({
        kind: 'list',
        headingPath: [],
        text: '- North: 12 sites\n- East: 7 sites\n- Total: 19 sites'
      }).map((table) => table.rows.length)
    ).toEqual([2]);
  });
});

describe('numbered lists', () => {
  it('counts the items of each numbered list itself, not those of lists nested in them', () => {
    expect(numberedListCounts('<ol><li>One<ul><li>a</li><li>b</li></ul></li></ol>')).toEqual([1]);
    expect(numberedListCounts('<ol><li>One</li><li>Two</li><li>Three</li></ol>')).toEqual([3]);
    expect(numberedListCounts('<ol><li>One<ol><li>a</li><li>b</li></ol></li><li>Two</li></ol>')).toEqual([2, 2]);
  });

  it('does not take one step with sub-items for a three-step procedure', () => {
    const nested = lesson([
      {
        type: 'text',
        html: '<ol><li>Open Settings<ul><li>Choose Meters</li><li>Click Add meter</li></ul></li></ol>',
        citations: [citation('m-1', 'm-3', 'm-4')]
      }
    ]);
    const numbered = spec({ teaches: [{ ...PROCEDURE, stepsNumbered: true }] });

    expect(codeConformance(nested, numbered).map((failure) => failure.check)).toContain('procedure');
    expect(codeConformance(GOOD, numbered).map((failure) => failure.check)).not.toContain('procedure');
  });
});

describe('stated items', () => {
  it('fails every item not stated, and partly stated ones only while under 90% are fully stated', () => {
    const items = Array.from({ length: 10 }, (_, index) => ({ ...FACT, id: `f${index}`, text: `Fact ${index}` }));
    const allYes = Object.fromEntries(items.map((item) => [item.id, 'yes' as const]));

    expect(statedFailures(items, { ...allYes, f9: 'partly' })).toEqual([]);
    expect(statedFailures(items, { ...allYes, f8: 'partly', f9: 'partly' }).map((failure) => failure.subject)).toEqual([
      'f8',
      'f9'
    ]);
    expect(statedFailures(items, { ...allYes, f9: 'no' })).toEqual([
      { check: 'stated', subject: 'f9', problem: 'State "Fact 9"; the lesson does not.' }
    ]);
  });

  it('asks the conformance role about each item by number and counts a skipped item as not stated', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        requests.push(request);

        return request.schema.parse({ items: [{ ref: 'I1', stated: 'yes', paragraph: 1 }] }) as z.infer<Schema>;
      }
    };

    const checked = await lessonConformance(caller, GOOD, spec());

    expect(requests[0].role).toBe('conformance');
    const prompt = requests[0].content[0];
    expect(prompt.type === 'text' && prompt.text).toContain('[1] A meter reports a reading every 15 minutes');
    expect(prompt.type === 'text' && prompt.text).toContain('[i2] How to: Add a meter');
    expect(checked.stated).toEqual({ 'meters#f1': 'yes', 'meters#s1': 'no' });
    expect(checked.failures).toEqual([
      { check: 'stated', subject: 'meters#s1', problem: 'State the procedure "Add a meter"; the lesson does not.' }
    ]);
    expect(needsRewrite(checked)).toBe(true);
    expect(needsRewrite({ ...checked, failures: [{ check: 'length', problem: 'Too long.' }] })).toBe(false);
  });

  it('says which block of the lesson states each item, counting only text and callouts', async () => {
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse({
          items: [
            { ref: 'i1', stated: 'yes', paragraph: 2 },
            { ref: 'i2', stated: 'no', paragraph: 0 }
          ]
        }) as z.infer<Schema>;
      }
    };
    const withImage = lesson([
      {
        type: 'image',
        url: 'https://acme.com/a.png',
        sourceUrl: 'https://acme.com/meters',
        alt: 'A meter',
        citation: citation('m-2')
      },
      ...GOOD.blocks
    ]);

    const checked = await lessonConformance(caller, withImage, spec());

    expect(checked.statedIn).toEqual({ 'meters#f1': 2, 'meters#s1': -1 });
  });

  it('counts a yes verdict without a paragraph as not stated', async () => {
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        return request.schema.parse({
          items: [
            { ref: 'i1', stated: 'yes', paragraph: 9 },
            { ref: 'i2', stated: 'partly', paragraph: 0 }
          ]
        }) as z.infer<Schema>;
      }
    };

    const checked = await lessonConformance(caller, GOOD, spec());

    expect(checked.stated).toEqual({ 'meters#f1': 'no', 'meters#s1': 'no' });
    expect(checked.failures.map((failure) => failure.subject)).toEqual(['meters#f1', 'meters#s1']);
  });
});

describe('small sections', () => {
  function course(sizes: number[]): PackageCourse {
    return {
      sections: sizes.map((size, index) => ({
        key: `s${index}`,
        title: `S${index}`,
        lessons: Array.from({ length: size }, (_, lessonIndex) => ({ key: `s${index}l${lessonIndex}` })),
        check: []
      })),
      finalQuiz: []
    } as unknown as PackageCourse;
  }

  it('merges a one-lesson section into the one before it, and a one-lesson first section into the next', () => {
    const original = course([1, 3, 1, 2]);
    const { course: merged, merges } = mergeSmallSections(original);

    expect(merged.sections.map((section) => section.lessons.map((entry) => entry.key))).toEqual([
      ['s0l0', 's1l0', 's1l1', 's1l2', 's2l0'],
      ['s3l0', 's3l1']
    ]);
    expect(merges.map((merge) => merge.sectionKeys)).toEqual([
      ['s0', 's1'],
      ['s0', 's2']
    ]);
    expect(original.sections).toHaveLength(4);
    expect(mergeSmallSections(course([1])).merges).toEqual([]);
    expect(mergeSmallSections(course([2, 2])).merges).toEqual([]);
  });
});

let inFlight = 0;
let most = 0;
const ranChecks = vi.hoisted(() => ({ lessons: 0, questions: 0 }));
async function busy<T>(value: T): Promise<T> {
  inFlight += 1;
  most = Math.max(most, inFlight);
  await new Promise((resolve) => setTimeout(resolve, 2));
  inFlight -= 1;

  return value;
}

vi.mock('./claims', () => ({
  checkLessonClaims: (...args: unknown[]) => {
    ranChecks.lessons += 1;

    return busy({ results: [], issues: [] });
  }
}));
vi.mock('./answer-keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./answer-keys')>()),
  checkAnswerKey: (...args: unknown[]) => {
    ranChecks.questions += 1;

    return busy([]);
  }
}));

describe('checkCourse', () => {
  it('runs lesson and question checks together at most `concurrency` at a time', async () => {
    ranChecks.lessons = 0;
    ranChecks.questions = 0;
    const question = { type: 'single', prompt: 'Q?' } as unknown as QuizQuestion;
    const lesson = (key: string) => ({ key, title: key, blocks: [] });
    const course = {
      key: 'c',
      title: 'C',
      sections: [{ key: 's', title: 'S', lessons: [lesson('a'), lesson('b')], check: [question, question] }],
      finalQuiz: [question],
      practiceTasks: []
    } as unknown as PackageCourse;

    const checked = await checkCourse(
      { structured: () => Promise.reject(new Error('unused')) },
      course,
      { blocks: new Map(), allowedUrls: new Set(), otherCourseTitles: [] },
      { concurrency: 1 }
    );

    expect(most).toBe(1);
    expect(ranChecks.lessons).toBe(2);
    expect(ranChecks.questions).toBe(3);
    expect([...checked.claims.keys()]).toEqual(['a', 'b']);
    expect(checked.unchecked).toEqual([]);
  });
});
