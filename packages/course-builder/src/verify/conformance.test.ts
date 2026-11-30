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
  const RECALL: CatalogueBlock = {
    type: 'flashcards',
    purpose: 'Cards.',
    inputSchema: {},
    validate: () => [],
    check: 'claims',
    reinforces: { prompts: (input) => (input.cards as Array<{ question: string }>).map((card) => card.question) }
  };
  const cards = (blockIds: string[], ...questions: string[]): ConformanceLesson['blocks'][number] => ({
    type: 'block',
    blockType: 'flashcards',
    input: { cards: questions.map((question, index) => ({ id: `c${index}`, question, answer: 'An answer.' })) },
    citations: [citation(...blockIds)]
  });
  const problems = (blocks: ConformanceLesson['blocks'], catalogue: CatalogueBlock[], sources = new Map()) =>
    codeConformance(lesson(blocks), basics, catalogue, sources).map((failure) => failure.problem);

  it('wants a reinforcing block after the text it covers, citing what that text cites, asking nothing twice', () => {
    const teaching = GOOD.blocks[0];

    expect(problems([cards(['m-0'], 'What is a meter?'), teaching], [RECALL])).toEqual([
      'Fix the flashcards block: it reinforces teaching, so put it after the text it covers.'
    ]);
    expect(problems([teaching, cards(['m-0', 'm-1'], 'What is a meter?')], [RECALL])).toEqual([
      'Fix the flashcards block: it cites blocks no text before it cites, so put it after that teaching.'
    ]);
    expect(
      problems(
        [teaching, cards(['m-0'], 'What is a meter?'), teaching, cards(['m-0'], 'How often?', 'what is  a METER?')],
        [RECALL]
      )
    ).toEqual(['Fix the flashcards block: "what is  a METER?" is already asked in this lesson, so leave it out.']);
    expect(
      problems([teaching, cards(['m-0'], 'What is a meter?'), teaching, cards(['m-0'], 'How often?')], [RECALL])
    ).toEqual([]);
  });

  it('holds a question block to the quiz option rules', () => {
    const QUESTION: CatalogueBlock = {
      type: 'multiple_choice',
      purpose: 'One question.',
      inputSchema: {},
      validate: () => [],
      check: 'question',
      asQuestion: (input) => ({
        prompt: String(input.question),
        options: (input.options as string[]).map((label, index) => ({ label, correct: index === 0 }))
      })
    };
    const asked = (...options: string[]): ConformanceLesson['blocks'] => [
      GOOD.blocks[0],
      { type: 'block', blockType: 'multiple_choice', input: { question: 'How often?', options }, citations: [] }
    ];

    expect(problems(asked('Every 15 minutes', 'Every hour', 'Once a day'), [QUESTION])).toEqual([]);
    expect(problems(asked('Every 15 minutes', 'Every hour', 'All of the above'), [QUESTION])).toEqual([
      'Fix the multiple_choice block: Options cannot be "all of the above".'
    ]);
    expect(problems(asked('Every 15 minutes', 'Every hour'), [QUESTION])).toEqual([
      'Fix the multiple_choice block: A single-answer question needs 2–3 plausible wrong options.'
    ]);
    expect(problems(asked('Every 15 minutes, as long as the meter is online', 'Hourly', 'Daily'), [QUESTION])).toEqual([
      'Fix the multiple_choice block: its correct option is far longer than the wrong ones, which gives it away; write options of equal length.'
    ]);
  });

  it('wants every number of a figures block written in the text it cites, and asks for text otherwise', () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      check: 'figures'
    };
    const sources = new Map([['m-0', { text: 'Basic has 1,250 users and Pro 3.4k; 12.5% pay yearly.' }]]);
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

    expect(problems(chart(1250, 3400, 12.5), [CHART], sources)).toEqual([]);
    expect(problems(chart(1250, 4650), [CHART], sources)).toEqual([
      'Fix the chart block: 4650 is not written in the text it cites, so write that passage as text instead.'
    ]);
    expect(problems(chart(1250, 3400), [CHART])).toEqual([
      'Fix the chart block: 1250, 3400 are not written in the text it cites, so write that passage as text instead.'
    ]);
  });

  it('reads the number formats a page writes, but computes nothing', () => {
    const figures = (text: string, ...values: number[]) =>
      unstatedFigures({ points: values.map((value) => ({ value })) }, text);

    expect(figures('1.234 visits and 1,5 hours', 1234, 1.234, 1.5)).toEqual([]);
    expect(figures('1 234 567 rows, 10\u202f000 users, 2.500,75 €', 1234567, 10000, 2500.75)).toEqual([]);
    expect(figures('45% of $1.2M, 3 million calls, 2bn rows', 45, 1.2, 1200000, 3000000, 2000000000)).toEqual([]);
    expect(figures('12kg, then 12 kg', 12, 12000)).toEqual([12000]);
    expect(figures('Basic 40, Pro 60', 40, 60, 100, 0.4)).toEqual([100, 0.4]);
    expect(figures('Step 1 2024', 1, 2024)).toEqual([]);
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
async function busy<T>(value: T): Promise<T> {
  inFlight += 1;
  most = Math.max(most, inFlight);
  await new Promise((resolve) => setTimeout(resolve, 2));
  inFlight -= 1;

  return value;
}

vi.mock('./claims', () => ({ checkLessonClaims: () => busy({ results: [], issues: [] }) }));
vi.mock('./answer-keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./answer-keys')>()),
  checkAnswerKey: () => busy([])
}));

describe('checkCourse', () => {
  it('runs lesson and question checks together at most `concurrency` at a time', async () => {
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
    expect([...checked.claims.keys()]).toEqual(['a', 'b']);
    expect(checked.unchecked).toEqual([]);
  });
});
