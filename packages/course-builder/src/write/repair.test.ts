import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import type { CorpusBlock } from '../corpus/types';
import { GROUNDEDNESS_JUDGE_SYSTEM, groundednessScore, judgeLessonGroundedness } from '../eval/groundedness';
import { BudgetExceededError, type CitedTextPart, type LlmRequest, type SourceSpan } from '../llm/types';
import type { PackageCourse, QuizQuestion } from '../package/schema';
import { type SectionBrief, lessonSources } from '../plan/briefs';
import { BLIND_SOLVER_SYSTEM, OPTION_AUDIT_SYSTEM } from '../verify/answer-keys';
import { checkCourse } from '../verify/check-course';
import { CLAIM_CHECKER_SYSTEM, type ClaimResult } from '../verify/claims';
import { briefBlocks, QUESTION_REPAIR_SYSTEM, rewriteQuestion } from './quizzes';
import { repairCourse } from './repair-course';

const URL_A = 'https://acme.com/docs/meters';

function block(id: string, kind: CorpusBlock['kind'], text: string, extra: Partial<CorpusBlock> = {}): CorpusBlock {
  return { id, kind, text, headingPath: [], ...extra };
}

const BLOCKS: CorpusBlock[] = [
  block('m-0', 'paragraph', 'A meter reports a reading every 15 minutes.'),
  block('m-1', 'step', 'Open Settings.', { stepNumber: 1 }),
  block('m-2', 'step', 'Choose Add meter.', { stepNumber: 2 })
];

const BRIEF: SectionBrief = {
  courseKey: 'meters',
  courseTitle: 'Meters',
  section: { key: 'add', title: 'Add meters', objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
  lessons: ['what', 'how', 'where'].map((key) => ({
    key,
    title: `Lesson ${key}`,
    sources: [{ pageId: 'meters', url: URL_A, title: 'Meters', contentHash: 'hash-a', blocks: BLOCKS }]
  })),
  siblingTitles: [],
  glossary: []
};

const LOOKUP = briefBlocks([BRIEF]);

function citation(...blockIds: string[]) {
  return { pageUrl: URL_A, blockIds, contentHash: 'hash-a', fetchedAt: 'now' };
}

function question(correct: string): QuizQuestion {
  return {
    type: 'single',
    prompt: 'How often does a meter report?',
    points: 1,
    options: ['Every 15 minutes', 'Every hour', 'Once a day'].map((label) => ({ label, correct: label === correct })),
    supportBlockIds: ['m-0'],
    bloom: 'remember'
  };
}

function course(): PackageCourse {
  return {
    key: 'meters',
    title: 'Meters',
    description: 'Meters.',
    audience: 'Admins',
    outcomes: ['Add a meter'],
    sections: [
      {
        key: 'add',
        title: 'Add meters',
        lessons: [
          {
            key: 'what',
            title: 'Lesson what',
            sourceUrls: [URL_A],
            blocks: [
              {
                type: 'text',
                html: '<p>A meter reports every 5 minutes. See <a href="https://elsewhere.com/x">the forum</a>.</p>',
                citations: [citation('m-0')]
              }
            ]
          },
          {
            key: 'how',
            title: 'Lesson how',
            sourceUrls: [URL_A],
            blocks: [
              { type: 'text', html: '<p>Open Settings and choose Add meter.</p>', citations: [citation('m-1', 'm-2')] },
              { type: 'text', html: '<p>Meters cost nothing at all.</p>', citations: [citation('m-0')] }
            ]
          },
          {
            key: 'where',
            title: 'Lesson where',
            sourceUrls: [URL_A],
            blocks: [
              { type: 'text', html: '<p>Choose Add meter after opening Settings.</p>', citations: [citation('m-0')] }
            ]
          }
        ],
        check: [question('Every hour')]
      }
    ],
    finalQuiz: [],
    practiceTasks: []
  };
}

function cite(start: number, end: number): SourceSpan {
  return { sourceIndex: 0, startBlockIndex: start, endBlockIndex: end };
}

function textOf(request: LlmRequest): string {
  return request.content.map((entry) => (entry.type === 'text' ? entry.text : '')).join('\n');
}

function claimVerdicts(request: LlmRequest) {
  const claims = [...textOf(request).matchAll(/^CLAIM (\d+) \([^)]*\): (.*)$/gm)];

  return {
    verdicts: claims.map(([, index, text]) => {
      const elsewhere = /Choose Add meter after/.test(text);

      return {
        claimIndex: Number(index),
        verdict: /every 5 minutes|cost nothing/.test(text)
          ? 'unsupported'
          : elsewhere
            ? 'supported-elsewhere'
            : 'supported',
        sourceBlockIds: elsewhere ? ['m-1', 'm-2'] : [],
        reason: 'compared with the source'
      };
    })
  };
}

/** An audit that finds every wrong option it was asked about wrong. */
function cleanAudit(request: LlmRequest) {
  const listed = textOf(request).split('WRONG OPTIONS TO AUDIT:\n')[1] ?? '';

  return {
    options: listed
      .split('\n')
      .filter((line) => line.startsWith('- '))
      .map((line) => ({ label: line.slice(2), alsoCorrect: false, reason: '' }))
  };
}

function fakeModel(options: { failClaimsFor?: string } = {}) {
  const structuredCalls: LlmRequest[] = [];
  const citedCalls: LlmRequest[] = [];

  return {
    structuredCalls,
    citedCalls,
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      structuredCalls.push(request);
      const answer = () => {
        if (request.system === CLAIM_CHECKER_SYSTEM) {
          if (options.failClaimsFor && textOf(request).includes(options.failClaimsFor)) throw new Error('overloaded');

          return claimVerdicts(request);
        }
        if (request.system === BLIND_SOLVER_SYSTEM)
          return { chosen: ['Every 15 minutes'], reason: 'the source says so' };
        if (request.system === OPTION_AUDIT_SYSTEM) return cleanAudit(request);
        if (request.system === QUESTION_REPAIR_SYSTEM) {
          return {
            question: {
              type: 'single',
              prompt: 'How often does a meter report a reading?',
              options: [
                { label: 'Every 15 minutes', correct: true },
                { label: 'Every hour', correct: false },
                { label: 'Once a day', correct: false }
              ],
              orderedSteps: [],
              supportBlockIds: ['m-0'],
              factRef: '',
              answer: false,
              bloom: 'remember'
            }
          };
        }
        throw new Error(`unexpected system prompt: ${request.system.slice(0, 40)}`);
      };

      return request.schema.parse(answer()) as z.infer<Schema>;
    },
    async cited(request: LlmRequest): Promise<CitedTextPart[]> {
      citedCalls.push(request);
      if (textOf(request).includes('every 5 minutes')) {
        return [
          { text: '## Passage: 1\n\n', citations: [] },
          { text: 'A meter reports a reading every 15 minutes.', citations: [cite(0, 1)] }
        ];
      }

      return [
        { text: '## Passage: 1\n\n', citations: [] },
        { text: 'Meters cost nothing at all.', citations: [cite(0, 1)] }
      ];
    }
  };
}

const CHECKS = {
  blocks: LOOKUP,
  allowedUrls: new Set([URL_A]),
  otherCourseTitles: [],
  lessonSources: lessonSources([BRIEF])
};

describe('course check', () => {
  it('checks every lesson and question, and records a check that failed as unchecked rather than flagged', async () => {
    const model = fakeModel({ failClaimsFor: 'Open Settings and choose' });

    const check = await checkCourse(model, course(), CHECKS);

    expect(check.issues.map((issue) => [issue.target, issue.kind])).toEqual([
      ['lesson:what', 'unsupported-claim'],
      ['lesson:what', 'unknown-link'],
      ['question:add#1', 'wrong-key']
    ]);
    expect(check.claims.get('what')?.map((result) => [result.claim.text, result.verdict])).toEqual([
      ['A meter reports every 5 minutes.', 'unsupported'],
      ['See the forum.', 'supported']
    ]);
    expect(check.unchecked).toEqual([{ target: 'lesson:how', reason: 'overloaded' }]);
  });
});

describe('course repair', () => {
  it('corrects citations in code, rewrites only flagged passages, and takes out a passage that still fails', async () => {
    const model = fakeModel();
    const subject = course();
    const check = await checkCourse(model, subject, CHECKS);
    model.citedCalls.length = 0;

    const repaired = await repairCourse(model, {
      course: subject,
      briefs: [BRIEF],
      context: { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' },
      checks: CHECKS,
      issues: check.issues,
      claims: check.claims
    });

    expect(repaired.repaired.sort()).toEqual(['lesson:what', 'question:add#1']);
    expect(repaired.removed.map((entry) => [entry.target, entry.what])).toEqual([['lesson:how', 'blocks']]);
    expect(repaired.correctedCitations).toBe(1);
    expect(model.citedCalls.map((request) => request.role)).toEqual(['repair', 'repair', 'repair']);
    expect(textOf(model.citedCalls[1])).toContain('<passage number="1">\n<p>Meters cost nothing at all.</p>');
    expect(textOf(model.citedCalls[1])).not.toContain('Open Settings and choose');
    const [what, how, where] = repaired.course.sections[0].lessons;
    expect(what.blocks.map((entry) => (entry.type === 'text' ? entry.html : entry.type))).toEqual([
      '<p>A meter reports a reading every 15 minutes.</p>'
    ]);
    expect(how.blocks.map((entry) => (entry.type === 'text' ? entry.html : entry.type))).toEqual([
      '<p>Open Settings and choose Add meter.</p>'
    ]);
    expect(where.blocks[0].type === 'text' && where.blocks[0].citations[0].blockIds).toEqual(['m-0', 'm-1', 'm-2']);
    expect(repaired.course.sections[0].check[0].options.find((option) => option.correct)?.label).toBe(
      'Every 15 minutes'
    );
    expect(repaired.failures).toEqual([]);
    expect(subject.sections[0].lessons[1].blocks).toHaveLength(2);
  });

  it('does not rewrite a question when no brief source holds the blocks it cites', async () => {
    const model = fakeModel();
    const orphan = { ...question('Every hour'), supportBlockIds: ['elsewhere-1'] };

    expect(await rewriteQuestion(model, orphan, [BRIEF], ['wrong key'])).toBeNull();
    expect(model.structuredCalls).toHaveLength(0);
  });

  it('rethrows a spent budget from the repair and recheck callbacks instead of failing the item', async () => {
    const spending = () => {
      throw new BudgetExceededError('repair', 1);
    };
    const unsupported = (blockIndex: number): ClaimResult => ({
      claim: { index: blockIndex + 1, lessonKey: 'what', blockIndex, text: 'x', blockIds: ['m-0'] },
      verdict: 'unsupported',
      sourceBlockIds: [],
      reason: 'no block states it'
    });
    const input = {
      course: course(),
      briefs: [BRIEF],
      context: { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' },
      checks: CHECKS,
      issues: [{ target: 'lesson:what', kind: 'unsupported-claim' as const, reason: 'no block states it' }],
      claims: new Map([['what', [unsupported(0)]]])
    };

    await expect(
      repairCourse(
        {
          async structured() {
            return spending();
          },
          async cited() {
            return spending();
          }
        },
        input
      )
    ).rejects.toBeInstanceOf(BudgetExceededError);

    await expect(
      repairCourse(
        {
          async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
            return spending();
          },
          async cited() {
            return [
              { text: '## Passage: 1\n\n', citations: [] },
              { text: 'A meter reports every 15 minutes.', citations: [cite(0, 1)] }
            ];
          }
        },
        input
      )
    ).rejects.toBeInstanceOf(BudgetExceededError);
  });
  it('rejects a repair the aborted request cut off instead of returning the course with content removed', async () => {
    const controller = new AbortController();
    const unsupported = (blockIndex: number): ClaimResult => ({
      claim: { index: blockIndex + 1, lessonKey: 'what', blockIndex, text: 'x', blockIds: ['m-0'] },
      verdict: 'unsupported',
      sourceBlockIds: [],
      reason: 'no block states it'
    });
    const input = {
      course: course(),
      briefs: [BRIEF],
      context: { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' },
      checks: CHECKS,
      issues: [{ target: 'lesson:what', kind: 'unsupported-claim' as const, reason: 'no block states it' }],
      claims: new Map([['what', [unsupported(0)]]])
    };

    await expect(
      repairCourse(
        {
          async structured() {
            controller.abort();
            throw new Error('aborted');
          },
          async cited() {
            controller.abort();
            throw new Error('aborted');
          }
        },
        { ...input, signal: controller.signal }
      )
    ).rejects.toThrow('aborted');
  });
});

describe('groundedness judge', () => {
  it('judges sentence claims against the whole documentation and scores grounding and citation accuracy apart', async () => {
    const requests: LlmRequest[] = [];
    const caller = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
        requests.push(request);

        return request.schema.parse({
          verdicts: [
            { claimIndex: 1, verdict: 'supported-elsewhere', reason: 'm-0 states it' },
            { claimIndex: 2, verdict: 'supported', reason: 'stated' }
          ]
        }) as z.infer<Schema>;
      }
    };
    const lesson = {
      ...course().sections[0].lessons[1],
      blocks: [
        { type: 'text' as const, html: '<p>A meter reports every 15 minutes.</p>', citations: [citation('m-1')] },
        { type: 'text' as const, html: '<p>Open Settings first.</p><p>It has no.</p>', citations: [citation('m-1')] }
      ]
    };

    const judged = await judgeLessonGroundedness(caller, lesson, [{ url: URL_A, title: 'Meters', blocks: BLOCKS }]);

    expect(requests[0].system).toBe(GROUNDEDNESS_JUDGE_SYSTEM);
    expect(textOf(requests[0])).toContain('[m-2] Choose Add meter.');
    expect(textOf(requests[0])).toContain('CLAIM 3 (cites m-1): It has no.');
    expect(judged.map((entry) => entry.verdict)).toEqual(['supported-elsewhere', 'supported', 'missing']);
    expect(groundednessScore(judged)).toMatchObject({
      claims: 3,
      supported: 1,
      supportedElsewhere: 1,
      missing: 1,
      groundedness: 2 / 3,
      citationAccuracy: 1 / 3
    });
  });
});

function fullBlock(id: string, kind: CorpusBlock['kind'], text: string): CorpusBlock {
  return { id, kind, text, headingPath: [] };
}

const FULL_BLOCKS: CorpusBlock[] = [
  fullBlock('m-0', 'paragraph', 'A meter reports a reading every 15 minutes.'),
  fullBlock('m-1', 'paragraph', 'Readings are kept for two years.')
];

const FULL_BRIEF: SectionBrief = {
  courseKey: 'meters',
  courseTitle: 'Meters',
  section: { key: 'add', title: 'Add meters', objectives: [{ text: 'Add a meter', bloom: 'apply' }] },
  lessons: [
    {
      key: 'what',
      title: 'Lesson what',
      sources: [{ pageId: 'meters', url: URL_A, title: 'Meters', contentHash: 'hash-a', blocks: FULL_BLOCKS }]
    }
  ],
  siblingTitles: [],
  glossary: []
};

const FULL_CHECKS = {
  blocks: briefBlocks([FULL_BRIEF]),
  allowedUrls: new Set([URL_A]),
  otherCourseTitles: [],
  lessonSources: lessonSources([FULL_BRIEF])
};
const CONTEXT = { courseTitle: 'Meters', audience: 'Admins', outcomes: [], glossary: [], fetchedAt: 'now' };

function single(prompt: string, type: QuizQuestion['type'] = 'single'): QuizQuestion {
  return type === 'true-false'
    ? {
        type,
        prompt,
        points: 1,
        answer: true,
        options: [
          { label: 'True', correct: true },
          { label: 'False', correct: false }
        ],
        supportBlockIds: ['m-0'],
        bloom: 'remember'
      }
    : {
        type,
        prompt,
        points: 1,
        options: [
          { label: 'Every 15 minutes', correct: true },
          { label: 'Every hour', correct: false },
          { label: 'Once a day', correct: false }
        ],
        supportBlockIds: ['m-0'],
        bloom: 'remember'
      };
}

function fullCourse(
  lessonBlocks: PackageCourse['sections'][number]['lessons'][number]['blocks'],
  check: QuizQuestion[] = []
) {
  return {
    key: 'meters',
    title: 'Meters',
    description: 'Meters.',
    audience: 'Admins',
    outcomes: ['Add a meter'],
    sections: [
      {
        key: 'add',
        title: 'Add meters',
        lessons: [{ key: 'what', title: 'Lesson what', sourceUrls: [URL_A], blocks: lessonBlocks }],
        check
      }
    ],
    finalQuiz: [],
    practiceTasks: []
  } satisfies PackageCourse;
}

function fullClaim(blockIndex: number, text: string, verdict: ClaimResult['verdict']): ClaimResult {
  return {
    claim: { index: 0, blockIndex, text, blockIds: ['m-0'] },
    verdict,
    sourceBlockIds: [],
    reason: 'compared with the source'
  } as unknown as ClaimResult;
}

describe('course repair when a check cannot run', () => {
  it('undoes a lesson rewrite it could not check again, so removal uses the checked block positions', async () => {
    const rechecked: string[] = [];
    const model = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }): Promise<z.infer<Schema>> {
        if (request.system === CLAIM_CHECKER_SYSTEM) {
          rechecked.push(textOf(request));
          throw new Error('overloaded');
        }

        throw new Error('unexpected request');
      },
      async cited(): Promise<CitedTextPart[]> {
        return [
          { text: '## Passage: 1\n\n', citations: [] },
          { text: 'First unchecked sentence.', citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }] },
          { text: '\n\n', citations: [] },
          { text: 'Second unchecked sentence.', citations: [{ sourceIndex: 0, startBlockIndex: 0, endBlockIndex: 1 }] }
        ];
      }
    };
    const subject = fullCourse([
      { type: 'text', html: '<p>Meters cost nothing.</p>', citations: [citation('m-0')] },
      { type: 'text', html: '<p>Readings are kept for two years.</p>', citations: [citation('m-1')] }
    ]);

    const repaired = await repairCourse(model, {
      course: subject,
      briefs: [FULL_BRIEF],
      context: CONTEXT,
      checks: FULL_CHECKS,
      issues: [{ target: 'lesson:what', kind: 'unsupported-claim', reason: 'not in the source' }],
      claims: new Map([
        [
          'what',
          [
            fullClaim(0, 'Meters cost nothing.', 'unsupported'),
            fullClaim(1, 'Readings are kept for two years.', 'supported')
          ]
        ]
      ])
    });

    const html = repaired.course.sections[0].lessons[0].blocks.map((entry) =>
      entry.type === 'text' ? entry.html : ''
    );
    expect(rechecked.length).toBeGreaterThan(0);
    expect(rechecked[0]).toContain('First unchecked sentence.');
    expect(rechecked[0]).toContain('Second unchecked sentence.');
    expect(html).toEqual(['<p>Readings are kept for two years.</p>']);
  });

  it('does not apply a question rewrite that would make a second true/false question', async () => {
    const solved: string[] = [];
    let repairs = 0;
    const model = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }): Promise<z.infer<Schema>> {
        if (request.system === QUESTION_REPAIR_SYSTEM) {
          repairs += 1;
          return request.schema.parse({
            question: {
              type: 'true-false',
              answer: true,
              prompt: 'A meter reports every 15 minutes.',
              options: [
                { label: 'True', correct: true },
                { label: 'False', correct: false }
              ],
              orderedSteps: [],
              supportBlockIds: ['m-0'],
              factRef: '',
              bloom: 'remember'
            }
          });
        }
        if (request.system === BLIND_SOLVER_SYSTEM) {
          solved.push(textOf(request));
          return request.schema.parse({ chosen: ['True'], reason: 'source' });
        }
        if (request.system === OPTION_AUDIT_SYSTEM) return request.schema.parse(cleanAudit(request));

        throw new Error('unexpected request');
      },
      async cited(): Promise<CitedTextPart[]> {
        throw new Error('unexpected request');
      }
    };
    const subject = fullCourse(
      [{ type: 'text', html: '<p>Readings are kept for two years.</p>', citations: [citation('m-1')] }],
      [single('Readings are kept for two years.', 'true-false'), single('How often does a meter report?')]
    );

    const repaired = await repairCourse(model, {
      course: subject,
      briefs: [FULL_BRIEF],
      context: CONTEXT,
      checks: FULL_CHECKS,
      issues: [{ target: 'question:add#2', kind: 'wrong-key', reason: 'two answers fit' }],
      claims: new Map()
    });

    expect(repairs).toBeGreaterThan(0);
    expect(solved.length).toBeGreaterThan(0);
    expect(solved.every((prompt) => prompt.includes('QUESTION (single-answer): How often does a meter report?'))).toBe(
      true
    );
    expect(repaired.course.sections[0].check.filter((question) => question.type === 'true-false')).toHaveLength(1);
  });

  it('applies claim results to the blocks they were made on after cleanup takes a block out before them', async () => {
    const passages: string[] = [];
    const model = {
      async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }): Promise<z.infer<Schema>> {
        if (request.system === CLAIM_CHECKER_SYSTEM) throw new Error('overloaded');

        throw new Error('unexpected request');
      },
      async cited(request: LlmRequest): Promise<CitedTextPart[]> {
        passages.push(textOf(request));
        throw new Error('overloaded');
      }
    };
    const subject = fullCourse([
      { type: 'text', html: '<p>From an excluded page.</p>', citations: [citation('gone')] },
      { type: 'text', html: '<p>Readings are kept for two years.</p>', citations: [citation('m-1')] },
      { type: 'text', html: '<p>Meters cost nothing.</p>', citations: [citation('m-0')] }
    ]);

    const repaired = await repairCourse(model, {
      course: subject,
      briefs: [FULL_BRIEF],
      context: CONTEXT,
      checks: FULL_CHECKS,
      issues: [{ target: 'lesson:what', kind: 'unsupported-claim', reason: 'not in the source' }],
      claims: new Map([
        [
          'what',
          [
            fullClaim(0, 'From an excluded page.', 'supported'),
            fullClaim(1, 'Readings are kept for two years.', 'supported'),
            fullClaim(2, 'Meters cost nothing.', 'unsupported')
          ]
        ]
      ])
    });

    expect(passages[0]).toContain('Meters cost nothing.');
    expect(passages[0]).not.toContain('Readings are kept for two years.');
    expect(
      repaired.course.sections[0].lessons[0].blocks.map((entry) => (entry.type === 'text' ? entry.html : ''))
    ).toEqual(['<p>Readings are kept for two years.</p>']);
  });

  it('takes out a text block left citing nothing, and a lesson left with no text', async () => {
    const model = {
      async structured(): Promise<never> {
        throw new Error('unexpected request');
      },
      async cited(): Promise<CitedTextPart[]> {
        throw new Error('unexpected request');
      }
    };
    const subject = fullCourse([
      { type: 'text', html: '<p>Readings are kept for two years.</p>', citations: [citation('m-1')] },
      { type: 'text', html: '<h3>Summary</h3>', citations: [] },
      { type: 'callout', tone: 'note', html: '<p>Note.</p>', citations: [] }
    ]);
    subject.sections[0].lessons.push({
      key: 'gone',
      title: 'Gone',
      sourceUrls: [URL_A],
      blocks: [{ type: 'text', html: '<p>Nothing valid.</p>', citations: [citation('missing')] }]
    });

    const repaired = await repairCourse(model, {
      course: subject,
      briefs: [FULL_BRIEF],
      context: CONTEXT,
      checks: FULL_CHECKS,
      issues: [],
      claims: new Map()
    });

    expect(repaired.course.sections[0].lessons.map((lesson) => lesson.key)).toEqual(['what']);
    expect(repaired.course.sections[0].lessons[0].blocks.map((entry) => entry.type)).toEqual(['text', 'callout']);
    expect(repaired.removed.map((entry) => [entry.target, entry.what])).toEqual([['lesson:gone', 'lesson']]);
  });
});
