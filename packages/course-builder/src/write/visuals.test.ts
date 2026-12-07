import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import { ModelTruncatedError, type LlmRequest } from '../llm/types';
import type { Citation, LessonBlock, PackageCourse, PackageLesson } from '../package/schema';
import { lessonTarget } from '../verify/types';
import { PLANTED_VISUAL_ERRORS, VISUAL_LESSONS } from '../verify/visual-lessons';
import type { TVisual, TVisualPart } from '../verify/visuals';
import { placeReinforcement } from './reinforcement';
import type { CatalogueBlock } from './section-writer';
import {
  sectionVisuals,
  visualLessonText,
  visualPageKind,
  visualQuotes,
  VISUALS_MAX_TOKENS,
  VISUALS_SYSTEM,
  type SectionVisualsDraft
} from './visuals';

const CITATION: Citation = {
  pageUrl: 'https://acme.com/docs/billing',
  blockIds: ['b-1'],
  contentHash: 'hash',
  fetchedAt: 'now'
};

const KIT: CatalogueBlock = {
  type: 'html',
  purpose: 'A page.',
  inputSchema: {},
  validate: () => [],
  by: 'page',
  check: 'figures',
  pages: { visual: (visual) => ({ kit: visualPageKind(visual) }) }
};

const SECTION = { key: 'billing', title: 'Billing' };

const escaped = (line: string) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A lesson of the test set as blocks, one a paragraph of its text: an image for an `[image] ` one, else text. */
function testSetLesson(id: string): PackageLesson {
  const entry = VISUAL_LESSONS.find((lesson) => lesson.id === id)!;

  return {
    key: id,
    title: entry.title,
    sourceUrls: [CITATION.pageUrl],
    blocks: entry.text.split('\n\n').map(
      (paragraph): LessonBlock =>
        paragraph.startsWith('[image] ')
          ? {
              type: 'image',
              url: 'https://cdn.acme.com/image.png',
              sourceUrl: CITATION.pageUrl,
              alt: paragraph.slice('[image] '.length),
              citation: CITATION
            }
          : {
              type: 'text',
              html: paragraph
                .split('\n')
                .map((line) => `<p>${escaped(line)}</p>`)
                .join(''),
              citations: [CITATION]
            }
    )
  };
}

function courseOf(lessons: PackageLesson[]): PackageCourse {
  return {
    key: 'course',
    title: 'Course',
    description: 'A course.',
    audience: 'Admins',
    outcomes: ['Bill a customer'],
    sections: [{ ...SECTION, lessons, check: [] }],
    finalQuiz: [],
    practiceTasks: []
  };
}

/** A visual of the test set as the request's answer writes it. */
function draftOf(visual: TVisual): SectionVisualsDraft['visuals'][number]['visual'] {
  if (visual.kind === 'rule')
    return {
      kind: 'rule',
      conditions: visual.conditions.map(({ label, choices }) => ({ label: label ?? '', choices })),
      cases: visual.cases
    };
  if (visual.kind === 'formula')
    return {
      kind: 'formula',
      result: { label: visual.result.label, unit: visual.result.unit ?? '' },
      inputs: visual.inputs.map(({ id, label, unit, toggle, range }) => ({
        id,
        label,
        unit: unit ?? '',
        toggle: !!toggle,
        range: range ?? null
      })),
      limits: visual.limits ?? [],
      terms: visual.terms,
      example: visual.example
        ? {
            inputs: Object.entries(visual.example.inputs).map(([id, value]) => ({ id, value })),
            result: visual.example.result,
            quote: visual.example.quote
          }
        : null
    };

  const flat = (parts: TVisualPart[], parent: string): Array<{ name: string; role: string; parent: string }> =>
    parts.flatMap((part) => [{ name: part.name, role: part.role ?? '', parent }, ...flat(part.parts ?? [], part.name)]);

  return { kind: 'parts', whole: visual.whole, parts: flat(visual.parts, '') };
}

function answering(answer: (request: LlmRequest) => unknown) {
  const requests: LlmRequest[] = [];
  const caller = {
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      requests.push(request);

      return request.schema.parse(answer(request)) as z.infer<Schema>;
    }
  };

  return { caller, requests };
}

const spaced = (text: string) => text.replace(/\s+/g, ' ');
const holds = (block: LessonBlock, quotes: string[]) =>
  quotes.some((quote) => spaced(visualLessonText({ blocks: [block] })).includes(spaced(quote)));

describe('lesson text for visuals', () => {
  it('writes each kind of block in the form the test set was written in', () => {
    const blocks: LessonBlock[] = [
      {
        type: 'text',
        html: '<h2>Plans &amp; seats</h2><p>Pick a plan.</p><ol><li>Open Billing.</li><li>Choose a plan.</li></ol><ul><li>Basic</li><li>Pro</li></ul><table><tr><th>Plan</th><th>Seats</th></tr><tr><td>Basic</td><td>5</td></tr></table>',
        citations: [CITATION]
      },
      { type: 'callout', tone: 'tip', html: '<p>Save first.</p>', citations: [CITATION] },
      {
        type: 'image',
        url: 'https://cdn.acme.com/billing.png',
        sourceUrl: CITATION.pageUrl,
        alt: 'The Billing page',
        citation: CITATION
      },
      {
        type: 'block',
        blockType: 'process',
        input: {
          steps: [
            { heading: 'Open Billing', body: '<p>It is under Settings.</p>' },
            { heading: '', body: '<p>Pick a plan.</p>' }
          ]
        },
        citations: [CITATION]
      },
      {
        type: 'block',
        blockType: 'tabs',
        input: {
          tabs: [
            { name: 'Monthly', note: '<p>Billed each month.</p>' },
            { name: 'Yearly', note: '<p>Two months free.</p>' }
          ]
        },
        citations: [CITATION]
      },
      {
        type: 'block',
        blockType: 'chart',
        input: {
          title: 'Seats',
          points: [
            { label: 'Basic', value: 5 },
            { label: 'Pro', value: 20 }
          ]
        },
        citations: [CITATION]
      },
      { type: 'video', provider: 'YouTube', url: 'https://youtube.com/watch?v=1', title: 'Billing', citation: null }
    ];

    expect(visualLessonText({ blocks })).toBe(
      [
        '## Plans & seats\nPick a plan.\n\n1. Open Billing.\n2. Choose a plan.\n- Basic\n- Pro\n| Plan | Seats |\n| Basic | 5 |',
        '[callout] Save first.',
        '[image] The Billing page',
        '[steps]\n1. Open Billing: It is under Settings.\n2. Pick a plan.',
        '[tabs]\n- Monthly: Billed each month.\n- Yearly: Two months free.',
        '[chart] Seats: Basic = 5; Pro = 20'
      ].join('\n\n')
    );
  });

  it('writes each table row on one line, whatever the line breaks inside its cells', () => {
    const blocks: LessonBlock[] = [
      {
        type: 'text',
        html: '<table>\n<tr>\n<td>\nAccount Admin\n</td>\n<td>\nFull access to every project\nand setting.\n</td>\n</tr>\n<tr><td>View Only</td><td>Reads reports.</td></tr>\n</table>',
        citations: [CITATION]
      }
    ];

    expect(visualLessonText({ blocks })).toBe(
      '| Account Admin | Full access to every project and setting. |\n| View Only | Reads reports. |'
    );
  });

  it('reads each lesson of the test set back as the test set wrote it', () => {
    for (const entry of VISUAL_LESSONS) expect(visualLessonText(testSetLesson(entry.id))).toBe(entry.text);
  });
});

describe('section visuals', () => {
  const passing = VISUAL_LESSONS.filter((entry) => !entry.excluded);

  it('keeps every passing visual of the test set and places it after the block holding its passage and its screenshots', async () => {
    expect(new Set(passing.map((entry) => entry.visual!.kind))).toEqual(new Set(['rule', 'formula', 'parts']));

    for (const entry of passing) {
      const lesson = testSetLesson(entry.id);
      const { caller, requests } = answering(() => ({
        visuals: [{ lesson: entry.id, visual: draftOf(entry.visual!) }]
      }));

      const written = await sectionVisuals(caller, SECTION, [lesson], { locale: entry.locale });

      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ role: 'quiz', system: VISUALS_SYSTEM, maxTokens: VISUALS_MAX_TOKENS });
      expect(written).toEqual({
        visuals: [{ lessonKey: entry.id, visual: entry.visual }],
        dropped: [],
        skippedSections: []
      });

      const placed = placeReinforcement(
        courseOf([lesson]),
        { questions: [], decks: [], visuals: written.visuals },
        [KIT],
        () => [],
        undefined,
        { locale: entry.locale }
      );
      const blocks = placed.course.sections[0].lessons[0].blocks;
      const at = blocks.findIndex((block) => block.type === 'block');
      const quotes = visualQuotes(entry.visual!);
      const kind = visualPageKind(entry.visual!);

      expect(placed.removed).toEqual([]);
      expect(placed.visuals[kind]).toBe(1);
      expect(blocks).toHaveLength(lesson.blocks.length + 1);
      expect(blocks[at]).toEqual({ type: 'block', blockType: 'html', input: { kit: kind }, citations: [CITATION] });
      const media = [...blocks.slice(0, at)]
        .reverse()
        .findIndex((block) => block.type !== 'image' && block.type !== 'video');
      expect(holds(blocks[at - 1 - media], quotes)).toBe(true);
      expect(blocks.slice(at + 1).some((block) => holds(block, quotes))).toBe(false);
    }
  });

  it('drops a changed number, swapped outcomes and a moved role with their problems', async () => {
    const planted = [
      PLANTED_VISUAL_ERRORS.find((entry) => entry.error.startsWith('a changed number: 3 €'))!,
      PLANTED_VISUAL_ERRORS.find((entry) => entry.error.startsWith('swapped outcomes: later chapters'))!,
      PLANTED_VISUAL_ERRORS.find((entry) => entry.error.startsWith('a role moved to another part'))!
    ];

    for (const { lesson: id, visual, problem } of planted) {
      const entry = VISUAL_LESSONS.find((candidate) => candidate.id === id)!;
      const { caller } = answering(() => ({ visuals: [{ lesson: id, visual: draftOf(visual as TVisual) }] }));

      const written = await sectionVisuals(caller, SECTION, [testSetLesson(id)], { locale: entry.locale });

      expect(written.visuals).toEqual([]);
      expect(written.dropped).toEqual([
        {
          sectionKey: SECTION.key,
          lessonKey: id,
          kind: (visual as TVisual).kind,
          problems: expect.arrayContaining([expect.stringContaining(problem)]),
          visual
        }
      ]);
    }
  });

  it('drops a visual naming no lesson of the section and a second visual for one lesson', async () => {
    const entry = VISUAL_LESSONS.find((candidate) => candidate.id === 'L020')!;
    const visual = draftOf(entry.visual!);
    const { caller } = answering(() => ({
      visuals: [
        { lesson: 'L020', visual },
        { lesson: 'L020', visual },
        { lesson: 'visual 3', visual }
      ]
    }));

    const written = await sectionVisuals(caller, SECTION, [testSetLesson('L020')], { locale: entry.locale });

    expect(written.visuals).toEqual([{ lessonKey: 'L020', visual: entry.visual }]);
    expect(written.dropped.map(({ lessonKey, problems }) => ({ lessonKey, problems }))).toEqual([
      { lessonKey: 'L020', problems: ['lesson L020 already has a visual'] },
      { lessonKey: null, problems: ['it names no lesson of the section'] }
    ]);
  });

  it('drops parts whose names repeat or whose rows nest too deep, before building the tree', async () => {
    const entry = VISUAL_LESSONS.find((candidate) => candidate.id === 'L135')!;
    const visual = entry.visual as Extract<TVisual, { kind: 'parts' }>;
    const rows = draftOf(entry.visual!).parts as Array<{ name: string; role: string; parent: string }>;
    const repeated = rows.map((row, index) => (index === 1 ? { ...row, name: rows[0].name } : row));
    const deep = [
      { name: 'part one', role: '', parent: '' },
      { name: 'part two', role: '', parent: 'part one' },
      { name: 'part three', role: '', parent: 'part two' },
      { name: 'part four', role: '', parent: 'part three' }
    ];
    const cases = [
      { parts: repeated, problem: /two parts are named/ },
      { parts: deep, problem: /nest deeper than the 3 levels/ }
    ];

    for (const { parts, problem } of cases) {
      const { caller } = answering(() => ({
        visuals: [{ lesson: entry.id, visual: { kind: 'parts', whole: visual.whole, parts } }]
      }));

      const written = await sectionVisuals(caller, SECTION, [testSetLesson(entry.id)], { locale: entry.locale });

      expect(written.visuals).toEqual([]);
      expect(written.dropped.map(({ problems }) => problems)).toEqual([
        expect.arrayContaining([expect.stringMatching(problem)])
      ]);
    }
  });

  it('lists the section without visuals when the request fails or its answer is cut off', async () => {
    const lessons = [testSetLesson('L154')];
    const failing = answering(() => {
      throw new Error('overloaded');
    });
    const cutOff = answering(() => {
      throw new ModelTruncatedError('quiz');
    });

    expect(await sectionVisuals(failing.caller, SECTION, lessons)).toEqual({
      visuals: [],
      dropped: [],
      skippedSections: [{ sectionKey: SECTION.key, reason: 'the request for them failed: overloaded' }]
    });
    expect(await sectionVisuals(cutOff.caller, SECTION, lessons)).toEqual({
      visuals: [],
      dropped: [],
      skippedSections: [{ sectionKey: SECTION.key, reason: 'their answer reached its output limit' }]
    });
  });

  it('sends no request the build cannot pay for, and releases what it held once a request settles', async () => {
    const lessons = [testSetLesson('L154')];
    const held: number[] = [];
    let released = 0;
    const unpaid = answering(() => ({ visuals: [] }));
    const failing = answering(() => {
      throw new Error('overloaded');
    });

    const skipped = await sectionVisuals(unpaid.caller, SECTION, lessons, {
      hold: async (costUsd) => {
        held.push(costUsd);
        return null;
      }
    });
    await sectionVisuals(failing.caller, SECTION, lessons, {
      hold: async (costUsd) => {
        held.push(costUsd);
        return () => void (released += 1);
      }
    });

    expect(unpaid.requests).toEqual([]);
    expect(skipped.skippedSections).toEqual([
      {
        sectionKey: SECTION.key,
        reason: expect.stringMatching(/^the build's budget has too little left over for a request of up to \$0\.\d{4}$/)
      }
    ]);
    expect(held[0]).toBeGreaterThan(0);
    expect(held[1]).toBe(held[0]);
    expect(failing.requests).toHaveLength(1);
    expect(released).toBe(1);
  });
});

describe('placing visuals', () => {
  it('checks a visual again against its lesson as repair left it, and drops it when its passage changed', () => {
    const entry = VISUAL_LESSONS.find((candidate) => candidate.id === 'L154')!;
    const visual = entry.visual as Extract<TVisual, { kind: 'rule' }>;
    const lesson = testSetLesson('L154');
    const outcome = escaped(visual.cases[0].then);
    const repaired = {
      ...lesson,
      blocks: lesson.blocks.map((block) =>
        block.type === 'text' ? { ...block, html: block.html.split(outcome).join('the lesson is updated') } : block
      )
    };

    const placed = placeReinforcement(
      courseOf([repaired]),
      { questions: [], decks: [], visuals: [{ lessonKey: 'L154', visual }] },
      [KIT],
      () => [],
      undefined,
      { locale: entry.locale }
    );

    expect(repaired.blocks).not.toEqual(lesson.blocks);
    expect(placed.course.sections[0].lessons[0].blocks).toEqual(repaired.blocks);
    expect(placed.visuals.tryit).toBe(0);
    expect(placed.removed).toEqual([
      { kind: 'lesson', target: lessonTarget('L154'), reason: expect.stringMatching(/^rule visual not placed: /) }
    ]);
  });

  it('leaves a visual out when the catalogue has no page for it', () => {
    const entry = VISUAL_LESSONS.find((candidate) => candidate.id === 'L020')!;

    const placed = placeReinforcement(
      courseOf([testSetLesson('L020')]),
      { questions: [], decks: [], visuals: [{ lessonKey: 'L020', visual: entry.visual! }] },
      [],
      () => []
    );

    expect(placed.removed).toEqual([
      {
        kind: 'lesson',
        target: lessonTarget('L020'),
        reason: 'parts visual not placed: the catalogue has no page for it'
      }
    ]);
  });
});
