import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import { BudgetExceededError, type LlmRequest } from '../llm/types';
import type { LessonBlock, PackageCourse, QuizQuestion, PackageLesson } from '../package/schema';
import type { CatalogueBlock } from '../write/section-writer';
import { BLIND_SOLVER_SYSTEM, BLIND_SOLVES, checkAnswerKey, checkOrdering, OPTION_AUDIT_SYSTEM } from './answer-keys';
import { checkCourse, withCheckedCatalogueBlocks } from './check-course';
import { checkLessonClaims, claimSentences, lessonClaims, withCorrectedCitations } from './claims';
import { codeChecks, withoutUnreadLinks, lessonCodeChecks, withoutBadCitations } from './code-checks';
import { repairLoop } from './repair';
import type { CheckIssue, SourceBlock, StructuredCaller, BlockLookup } from './types';

const PAGE = 'https://acme.com/docs/meters';

function block(id: string, text: string, extra: Partial<SourceBlock> = {}): [string, SourceBlock] {
  return [id, { id, text, pageUrl: PAGE, kind: 'paragraph', excluded: null, ...extra }];
}

const BLOCKS = new Map<string, SourceBlock>([
  block('b1', 'A meter reports a reading every 15 minutes.'),
  block('b2', 'Readings are kept for two years.'),
  block('s1', 'Open Settings.', { kind: 'step', stepNumber: 1 }),
  block('s2', 'Choose Meters.', { kind: 'step', stepNumber: 2 }),
  block('s3', 'Click Add meter.', { kind: 'step', stepNumber: 3 }),
  block('old', 'Use the classic importer.', { excluded: 'obsolete', pageUrl: 'https://acme.com/docs/classic' })
]);

function citation(...blockIds: string[]) {
  return { pageUrl: PAGE, blockIds, contentHash: 'abcd1234', fetchedAt: '2026-11-19T10:00:00Z' };
}

function single(prompt: string, supportBlockIds = ['b1']): QuizQuestion {
  return {
    type: 'single',
    prompt,
    points: 1,
    options: [
      { label: 'Every 15 minutes', correct: true },
      { label: 'Every hour', correct: false },
      { label: 'Once a day', correct: false }
    ],
    supportBlockIds,
    bloom: 'remember'
  };
}

function course(): PackageCourse {
  return {
    key: 'meters',
    title: 'Monitor your meters',
    description: 'Set up meters and read their data.',
    audience: 'Facility managers',
    outcomes: ['Add a meter'],
    sections: [
      {
        key: 'basics',
        title: 'Meter basics',
        lessons: [
          {
            key: 'what',
            title: 'What a meter reports',
            sourceUrls: [PAGE],
            blocks: [
              {
                type: 'text',
                html: '<p>A meter reports every <strong>15 minutes</strong>.</p>',
                citations: [citation('b1')]
              },
              { type: 'callout', tone: 'note', html: '<p>Readings are kept for two years.</p>', citations: [] }
            ]
          },
          {
            key: 'history',
            title: 'Reading history',
            sourceUrls: [PAGE],
            blocks: [{ type: 'text', html: '<p>Readings are kept for two years.</p>', citations: [citation('b2')] }]
          }
        ],
        check: [single('How often does a meter report?')]
      },
      {
        key: 'setup',
        title: 'Add a meter',
        lessons: [
          {
            key: 'add',
            title: 'Add your first meter',
            sourceUrls: [PAGE],
            blocks: [
              {
                type: 'text',
                html: '<p>Open Settings, choose Meters, then Add meter.</p>',
                citations: [citation('s1', 's2', 's3')]
              }
            ]
          }
        ],
        check: []
      }
    ],
    finalQuiz: [],
    practiceTasks: []
  };
}

function fakeCaller(answer: (request: LlmRequest) => unknown): StructuredCaller & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];

  return {
    calls,
    async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }) {
      calls.push(request);

      return request.schema.parse(answer(request)) as z.infer<Schema>;
    }
  };
}

function promptOf(request: LlmRequest): string {
  return request.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
}

describe('claim checks', () => {
  it('sends the sources first, then any cited block outside them and the claims', async () => {
    const caller = fakeCaller(() => ({ verdicts: [] }));
    const sources = [
      {
        url: 'https://acme.com/a',
        title: 'A',
        contentHash: 'h',
        blocks: [{ id: 'b1', text: 'Readings every 15 minutes.' }]
      }
    ];

    const lesson = course().sections[0].lessons[0];
    const strayCitation = {
      type: 'text' as const,
      html: '<p>Readings are kept for two years.</p>',
      citations: [citation('b2')]
    };

    await checkLessonClaims(caller, { ...lesson, blocks: [...lesson.blocks, strayCitation] }, BLOCKS, { sources });

    const [prefix, rest] = caller.calls[0].content;
    expect(prefix).toEqual({
      type: 'text',
      text: expect.stringContaining('[b1] Readings every 15 minutes.')
    });
    expect(prefix.type === 'text' && prefix.text).not.toContain('CLAIM');
    expect(prefix.type === 'text' && prefix.text).not.toContain('[b2]');
    expect(rest.type === 'text' && rest.text).toMatch(/\[b2\] Readings are kept for two years\.[\s\S]*LESSON CLAIMS:/);
  });

  it('cuts block HTML into factual sentences: headings dropped, list items apart, prose split by sentence', () => {
    expect(
      claimSentences(
        '<h3>Meters</h3><p>A meter reports every 15 minutes. Readings are kept for two years, e.g. for audits.</p><ul><li>Open the Meters page.</li><li>Ok.</li></ul><p>Energis.Cloud stores data &amp; alerts.</p>'
      )
    ).toEqual([
      'A meter reports every 15 minutes.',
      'Readings are kept for two years, e.g. for audits.',
      'Open the Meters page.',
      'Energis.Cloud stores data & alerts.'
    ]);
  });

  it('makes one claim per sentence of the text and callout blocks, carrying the blocks its block cites', () => {
    const claims = lessonClaims(course().sections[0].lessons[0]);

    expect(claims.map((claim) => [claim.index, claim.blockIndex, claim.text, claim.blockIds])).toEqual([
      [1, 0, 'A meter reports every 15 minutes.', ['b1']],
      [2, 1, 'Readings are kept for two years.', []]
    ]);
  });

  it('checks the text of a catalogued block like text, leaving out its ids and URLs', () => {
    const lesson: PackageLesson = {
      key: 'add',
      title: 'Add a meter',
      sourceUrls: [PAGE],
      blocks: [
        {
          type: 'block',
          blockType: 'process',
          input: {
            steps: [
              { id: 'step-1', heading: 'Open', body: 'Open the Settings page.', imageUrl: 'https://acme.com/a.png' },
              { id: 'step-2', heading: 'Add', body: 'Click Add meter to start.' }
            ]
          },
          citations: [citation('s1', 's3')]
        }
      ]
    };

    expect(lessonClaims(lesson).map((claim) => [claim.blockIndex, claim.text, claim.blockIds])).toEqual([
      [0, 'Open the Settings page.', ['s1', 's3']],
      [0, 'Click Add meter to start.', ['s1', 's3']]
    ]);
  });

  it('lists each cited block once and flags every claim not called supported, including a missing verdict', async () => {
    const caller = fakeCaller(() => ({
      verdicts: [{ claimIndex: 1, verdict: 'supported', sourceBlockIds: [], reason: 'stated' }]
    }));

    const check = await checkLessonClaims(caller, course().sections[0].lessons[0], BLOCKS);

    expect(caller.calls).toHaveLength(1);
    expect(caller.calls[0].role).toBe('checker');
    expect(promptOf(caller.calls[0])).toContain('[b1] A meter reports a reading every 15 minutes.');
    expect(promptOf(caller.calls[0])).toContain('CLAIM 2 (uncited): Readings are kept for two years.');
    expect(check.results.map((result) => result.verdict)).toEqual(['supported', 'missing']);
    expect(check.issues.map((issue) => [issue.target, issue.kind])).toEqual([['lesson:what', 'unsupported-claim']]);
    expect(check.issues[0].reason).toContain('no verdict');
  });

  it('reads the whole sources, and corrects the citation of a claim another block states instead of flagging it', async () => {
    const sources = [
      {
        url: PAGE,
        title: 'Meters',
        contentHash: 'hash-m',
        blocks: [...BLOCKS.values()].filter((entry) => !entry.excluded).map(({ id, text }) => ({ id, text }))
      }
    ];
    const lesson = course().sections[0].lessons[0];
    const caller = fakeCaller(() => ({
      verdicts: [
        { claimIndex: 1, verdict: 'supported', sourceBlockIds: [], reason: 'stated' },
        { claimIndex: 2, verdict: 'supported-elsewhere', sourceBlockIds: ['b2', 'nope'], reason: 'b2 states it' }
      ]
    }));

    const check = await checkLessonClaims(caller, lesson, BLOCKS, { sources });
    const fixed = withCorrectedCitations(lesson, check.results, sources, BLOCKS, 'later');

    expect(promptOf(caller.calls[0])).toContain('[s3] Click Add meter.');
    expect(check.issues).toEqual([]);
    expect(check.results[1].sourceBlockIds).toEqual(['b2']);
    expect(fixed.blocks[1]).toMatchObject({
      type: 'callout',
      citations: [{ pageUrl: PAGE, blockIds: ['b2'], contentHash: 'hash-m', fetchedAt: 'later' }]
    });
    expect(fixed.blocks[0]).toBe(lesson.blocks[0]);
  });

  it('without sources, accepts and corrects "supported elsewhere" naming another block the lesson cites', async () => {
    const lesson: PackageLesson = {
      key: 'what',
      title: 'What a meter reports',
      sourceUrls: [PAGE],
      blocks: [
        { type: 'text', html: '<p>A meter reports every 15 minutes.</p>', citations: [citation('b1', 'b2')] },
        { type: 'text', html: '<p>Readings are kept for two years.</p>', citations: [citation('b1')] }
      ]
    };
    const caller = fakeCaller(() => ({
      verdicts: [
        { claimIndex: 1, verdict: 'supported', sourceBlockIds: [], reason: '' },
        { claimIndex: 2, verdict: 'supported-elsewhere', sourceBlockIds: ['b2'], reason: 'b2 states it' }
      ]
    }));

    const check = await checkLessonClaims(caller, lesson, BLOCKS);
    const fixed = withCorrectedCitations(lesson, check.results, [], BLOCKS, 'later');

    expect(check.issues).toEqual([]);
    expect(check.results[1].sourceBlockIds).toEqual(['b2']);
    expect(fixed.blocks[1]).toMatchObject({ citations: [{ pageUrl: PAGE, blockIds: ['b1', 'b2'] }] });
  });

  it('treats "supported elsewhere" naming no block of the sources as unsupported', async () => {
    const caller = fakeCaller(() => ({
      verdicts: [
        { claimIndex: 1, verdict: 'supported', sourceBlockIds: [], reason: 'stated' },
        { claimIndex: 2, verdict: 'supported-elsewhere', sourceBlockIds: ['invented'], reason: 'somewhere' }
      ]
    }));

    const check = await checkLessonClaims(caller, course().sections[0].lessons[0], BLOCKS, { sources: [] });

    expect(check.results[1].verdict).toBe('unsupported');
    expect(check.issues).toHaveLength(1);
  });
});

describe('answer-key checks', () => {
  it('passes a key all three blind solves agree with, then audits the wrong options', async () => {
    const caller = fakeCaller((request) =>
      request.system === BLIND_SOLVER_SYSTEM
        ? { chosen: ['every 15 minutes'], reason: 'the source says so' }
        : {
            options: [
              { label: 'Every hour', alsoCorrect: false, reason: '' },
              { label: 'Once a day', alsoCorrect: false, reason: '' }
            ]
          }
    );

    const issues = await checkAnswerKey(caller, single('How often?'), { group: 'basics', index: 1 }, BLOCKS);

    expect(issues).toEqual([]);
    expect(caller.calls.filter((call) => call.system === BLIND_SOLVER_SYSTEM)).toHaveLength(3);
    expect(caller.calls.filter((call) => call.system === OPTION_AUDIT_SYSTEM)).toHaveLength(1);
    expect(promptOf(caller.calls[0])).not.toContain('correct');
  });

  it('flags a key that any blind solve disagrees with, and a wrong option that the source also supports', async () => {
    let solve = 0;
    const disagreeing = fakeCaller(() => {
      solve += 1;

      return { chosen: [solve === 2 ? 'Every hour' : 'Every 15 minutes'], reason: 'read it' };
    });
    const ambiguous = fakeCaller((request) =>
      request.system === BLIND_SOLVER_SYSTEM
        ? { chosen: ['Every 15 minutes'], reason: '' }
        : { options: [{ label: 'Every hour', alsoCorrect: true, reason: 'hourly rollups exist' }] }
    );

    const wrongKey = await checkAnswerKey(disagreeing, single('How often?'), { group: 'basics', index: 1 }, BLOCKS);
    const twoAnswers = await checkAnswerKey(ambiguous, single('How often?'), { group: 'final', index: 2 }, BLOCKS);

    expect(wrongKey).toMatchObject([{ target: 'question:basics#1', kind: 'wrong-key' }]);
    expect(wrongKey[0].reason).toContain('1 of 3');
    expect(disagreeing.calls.some((call) => call.system === OPTION_AUDIT_SYSTEM)).toBe(false);
    expect(twoAnswers).toMatchObject([{ target: 'question:final#2', kind: 'ambiguous-option' }]);
  });

  it('checks ordering questions against the numbered source steps without a model', async () => {
    const ordering = (orderedSteps: string[]): QuizQuestion => ({
      type: 'ordering',
      prompt: 'Put the steps in order',
      points: 1,
      options: [],
      orderedSteps,
      supportBlockIds: ['s3', 's1', 's2'],
      bloom: 'apply'
    });
    const caller = fakeCaller(() => {
      throw new Error('no model call expected');
    });

    expect(checkOrdering(ordering(['Open Settings', 'Choose Meters', 'Click Add meter']), BLOCKS)).toBeNull();
    expect(checkOrdering(ordering(['Choose Meters', 'Open Settings']), BLOCKS)).toMatch(/differs/);
    expect(checkOrdering(ordering(['Open Settings', 'Restart the gateway']), BLOCKS)).toMatch(/not one of/);
    const containedStep = new Map([
      block('c1', 'Open settings and select Save.', { kind: 'step', stepNumber: 1 }),
      block('c2', 'Select Save.', { kind: 'step', stepNumber: 2 })
    ]);
    expect(
      checkOrdering(
        { ...ordering(['Open settings and select Save.', 'Select Save.']), supportBlockIds: ['c1', 'c2'] },
        containedStep
      )
    ).toBeNull();
    expect(
      await checkAnswerKey(caller, ordering(['Choose Meters', 'Open Settings']), { group: 'setup', index: 1 }, BLOCKS)
    ).toMatchObject([{ kind: 'wrong-order' }]);
  });

  it('spends nothing on questions that carry no key', async () => {
    const caller = fakeCaller(() => ({}));
    const link: QuizQuestion = {
      type: 'link',
      prompt: 'Share a link to your dashboard',
      points: 1,
      options: [],
      supportBlockIds: ['b1'],
      bloom: 'apply'
    };

    expect(await checkAnswerKey(caller, link, { group: 'practice', index: 1 }, BLOCKS)).toEqual([]);
    expect(caller.calls).toHaveLength(0);
  });
});

describe('code checks', () => {
  it('flags unread links, excluded or missing citations, unknown names and other courses, once each', () => {
    const subject = course();
    subject.sections[0].lessons[0].blocks.push(
      {
        type: 'text',
        html: '<p>See <a href="https://elsewhere.com/x">this</a> and <a href="https://acme.com/docs/meters#top">that</a>. Use the <strong>Bulk editor</strong>. Also see Energy reports.</p>',
        citations: [citation('old'), citation('gone'), citation('gone')]
      },
      {
        type: 'video',
        provider: 'youtube',
        url: 'https://www.youtube.com/watch?v=unverified',
        title: 'Tour',
        citation: null
      }
    );

    const issues = codeChecks(subject, {
      blocks: BLOCKS,
      allowedUrls: new Set([PAGE]),
      glossary: new Set(['Settings', 'Meters', 'Add meter']),
      otherCourseTitles: ['Energy reports']
    });

    expect(issues.map((issue) => [issue.target, issue.kind])).toEqual([
      ['lesson:what', 'unknown-link'],
      ['lesson:what', 'unknown-link'],
      ['lesson:what', 'excluded-citation'],
      ['lesson:what', 'missing-block'],
      ['lesson:what', 'unknown-name'],
      ['lesson:what', 'other-course']
    ]);
    expect(issues[4].reason).toContain('Bulk editor');
  });

  it('unlinks pages that were not read and keeps the rest', () => {
    const lesson = withoutUnreadLinks(
      {
        key: 'x',
        title: 'X',
        sourceUrls: [PAGE],
        blocks: [
          {
            type: 'text',
            html: '<p>See <a href="https://elsewhere.com/x">this</a>, <a href="https://acme.com/docs/meters#top">that</a> and <a href="#steps">below</a>.</p>',
            citations: [citation('b1')]
          }
        ]
      },
      new Set([PAGE])
    );

    expect(lesson.blocks[0].type === 'text' && lesson.blocks[0].html).toBe(
      '<p>See this, <a href="https://acme.com/docs/meters#top">that</a> and <a href="#steps">below</a>.</p>'
    );
  });

  it('passes a clean course, accepting a name the cited text uses though the glossary lacks it', () => {
    const issues = codeChecks(course(), {
      blocks: BLOCKS,
      allowedUrls: new Set([PAGE]),
      glossary: new Set(['Settings']),
      otherCourseTitles: ['Energy reports']
    });

    expect(issues).toEqual([]);
  });
});

describe('repair loop', () => {
  it('stops at the first clean round and removes what still fails after two, with its last reasons', async () => {
    const issue = (target: string, reason: string): CheckIssue => ({ target, kind: 'unsupported-claim', reason });
    const rounds: string[] = [];
    const stillFailing: Record<string, number> = { 'lesson:a': 0, 'lesson:b': 1, 'lesson:c': 5 };

    const outcome = await repairLoop({
      issues: [issue('lesson:a', 'x'), issue('lesson:b', 'y'), issue('lesson:c', 'z'), issue('lesson:c', 'w')],
      repair: async (target, issues, round) => {
        rounds.push(`${target}:${round}:${issues.length}`);
      },
      recheck: async (target) => {
        const remaining = stillFailing[target];
        stillFailing[target] = remaining - 1;

        return remaining > 0 ? [issue(target, `still wrong ${remaining}`)] : [];
      }
    });

    expect(outcome.repaired).toEqual(['lesson:a', 'lesson:b']);
    expect(outcome.removed).toEqual([{ target: 'lesson:c', reason: 'unsupported-claim: still wrong 4' }]);
    expect(rounds.sort()).toEqual(['lesson:a:1:1', 'lesson:b:1:1', 'lesson:b:2:1', 'lesson:c:1:2', 'lesson:c:2:1']);
  });
});

const METERS_URL = 'https://acme.com/docs/meters';
const cite = (...blockIds: string[]) => ({ pageUrl: METERS_URL, blockIds, contentHash: 'hash', fetchedAt: 'now' });
const codeChecksBlocks: BlockLookup = new Map([
  [
    'ok',
    { id: 'ok', text: 'A meter reports every 15 minutes.', pageUrl: METERS_URL, kind: 'paragraph', excluded: null }
  ],
  ['gone', { id: 'gone', text: 'Old page.', pageUrl: METERS_URL, kind: 'paragraph', excluded: 'obsolete' }]
]);

describe('withoutBadCitations', () => {
  it('takes out an image left without support, keeps a supported one, and clears a video citation', () => {
    const lesson: PackageLesson = {
      key: 'what',
      title: 'What',
      blocks: [
        { type: 'text', html: '<p>A meter reports every 15 minutes.</p>', citations: [cite('ok')] },
        {
          type: 'image',
          url: 'https://cdn.acme.com/a.png',
          sourceUrl: METERS_URL,
          alt: 'Settings',
          citation: cite('gone')
        },
        {
          type: 'image',
          url: 'https://cdn.acme.com/b.png',
          sourceUrl: METERS_URL,
          alt: 'Meter',
          citation: cite('ok', 'missing')
        },
        { type: 'video', provider: 'YouTube', url: 'https://youtu.be/x', title: 'Demo', citation: cite('missing') }
      ]
    };

    const cleaned = withoutBadCitations(lesson, codeChecksBlocks);

    expect(cleaned.blocks.map((block) => block.type)).toEqual(['text', 'image', 'video']);
    expect(cleaned.blocks[1]).toMatchObject({ alt: 'Meter', citation: { blockIds: ['ok'] } });
    expect(cleaned.blocks[2]).toMatchObject({ citation: null });
    const context = {
      blocks: codeChecksBlocks,
      allowedUrls: new Set([METERS_URL, 'https://youtu.be/x']),
      otherCourseTitles: []
    };
    expect(lessonCodeChecks(cleaned, context)).toEqual([]);
  });

  it('takes out a screenshot shown on an item when its citation goes, keeping the block', () => {
    const shown = (url: string, blockId: string) => ({
      item: 0,
      url,
      sourceUrl: METERS_URL,
      alt: '',
      citation: cite(blockId)
    });
    const lesson: PackageLesson = {
      key: 'what',
      title: 'What',
      sourceUrls: [METERS_URL],
      blocks: [
        {
          type: 'block',
          blockType: 'process',
          input: { steps: [] },
          citations: [cite('ok')],
          images: [shown('https://cdn.acme.com/a.png', 'gone'), shown('https://cdn.acme.com/b.png', 'ok')]
        }
      ]
    };

    const [kept] = withoutBadCitations(lesson, codeChecksBlocks).blocks;

    expect(kept.type === 'block' && kept.images?.map((image) => image.url)).toEqual(['https://cdn.acme.com/b.png']);
  });
});

describe('course checks', () => {
  const quizOnly = (...finalQuiz: QuizQuestion[]): PackageCourse => ({ ...course(), sections: [], finalQuiz });
  const context = { blocks: BLOCKS, allowedUrls: new Set<string>(), otherCourseTitles: [] };
  const answers = (request: LlmRequest) =>
    request.system === BLIND_SOLVER_SYSTEM
      ? { chosen: ['Every 15 minutes'], reason: 'the source says so' }
      : { options: [{ label: 'Every hour', alsoCorrect: false, reason: '' }] };

  it('tries a failed check again, and lists one that keeps failing as unchecked', async () => {
    let failedOnce = false;
    const caller = fakeCaller((request) => {
      if (promptOf(request).includes('How long?')) throw new Error('overloaded');
      if (!failedOnce) {
        failedOnce = true;
        throw new Error('truncated');
      }

      return answers(request);
    });

    const checked = await checkCourse(caller, quizOnly(single('How often?'), single('How long?')), context);

    expect(checked.issues).toEqual([]);
    expect(checked.unchecked).toEqual([{ target: 'question:final#2', reason: 'overloaded' }]);
    expect(caller.calls.filter((call) => promptOf(call).includes('How long?'))).toHaveLength(3 * BLIND_SOLVES);
  });

  it('stops checking once the budget is spent, without trying again', async () => {
    const caller = fakeCaller(() => {
      throw new BudgetExceededError('checker', 1);
    });

    await expect(checkCourse(caller, quizOnly(single('How often?')), context)).rejects.toBeInstanceOf(
      BudgetExceededError
    );
    expect(caller.calls).toHaveLength(BLIND_SOLVES);
  });
});

describe('catalogued block checks', () => {
  const QUESTION: CatalogueBlock = {
    type: 'multiple_choice',
    purpose: 'One question.',
    inputSchema: {},
    validate: () => [],
    check: 'question',
    asQuestion: (input) => ({
      prompt: String(input.question),
      options: (input.options as Array<{ id: string; text: string }>).map((option) => ({
        label: option.text,
        correct: option.id === input.correctOptionId
      }))
    })
  };
  const CHART: CatalogueBlock = {
    type: 'chart',
    purpose: 'A chart.',
    inputSchema: {},
    validate: () => [],
    check: 'figures'
  };
  const context = {
    blocks: BLOCKS,
    allowedUrls: new Set<string>(),
    otherCourseTitles: [],
    blockCatalogue: [QUESTION, CHART]
  };
  const asked = (question: string): LessonBlock => ({
    type: 'block',
    blockType: 'multiple_choice',
    input: {
      question,
      options: [
        { id: 'a', text: 'Every 15 minutes' },
        { id: 'b', text: 'Every hour' },
        { id: 'c', text: 'Once a day' }
      ],
      correctOptionId: 'a'
    },
    citations: [citation('b1')]
  });
  const chart = (value: number): LessonBlock => ({
    type: 'block',
    blockType: 'chart',
    input: { title: 'Reading interval', type: 'bar', points: [{ id: 'a', label: 'Minutes', value }] },
    citations: [citation('b1')]
  });
  const withBlocks = (...blocks: LessonBlock[]): PackageCourse => {
    const built = course();
    built.sections[0].lessons[0].blocks.push(...blocks);

    return built;
  };
  const solves = (wrongKeyIn: string) => (request: LlmRequest) => {
    if (request.system !== BLIND_SOLVER_SYSTEM)
      return { options: [{ label: 'Every hour', alsoCorrect: false, reason: '' }] };

    return {
      chosen: [promptOf(request).includes(wrongKeyIn) ? 'Every hour' : 'Every 15 minutes'],
      reason: 'the source'
    };
  };

  it('solves a question block blind like a quiz question, and takes out one whose key fails, keeping its lesson', async () => {
    const caller = fakeCaller(solves('Which is wrong?'));
    const written = withBlocks(asked('How often is a reading taken?'), asked('Which is wrong?'));

    const checked = await withCheckedCatalogueBlocks(caller, written, context);

    const lesson = checked.course.sections[0].lessons[0];
    expect(lesson.blocks.map((entry) => entry.type)).toEqual(['text', 'callout', 'block']);
    expect(lesson.blocks[2]).toEqual(asked('How often is a reading taken?'));
    expect(checked.removed).toHaveLength(1);
    expect(checked.removed[0].target).toBe('lesson:what');
    expect(checked.removed[0].reason).toMatch(/^multiple_choice block 4 removed: 3 of 3 blind solves disagree/);
    expect(promptOf(caller.calls[0])).toContain('- A meter reports a reading every 15 minutes.');
    expect(checked.course.sections[0].check).toEqual(written.sections[0].check);
    expect(checked.course.finalQuiz).toEqual(written.finalQuiz);
    expect(caller.calls.every((call) => !promptOf(call).includes(written.sections[0].check[0].prompt))).toBe(true);
  });

  it('takes out a question block whose check keeps failing, and stops at a spent budget', async () => {
    const failing = fakeCaller(() => {
      throw new Error('overloaded');
    });
    const checked = await withCheckedCatalogueBlocks(failing, withBlocks(asked('How often?')), context);

    expect(checked.removed.map((entry) => entry.reason)).toEqual([
      'multiple_choice block 3 removed: it could not be checked: overloaded'
    ]);
    expect(failing.calls).toHaveLength(3 * BLIND_SOLVES);

    const broke = fakeCaller(() => {
      throw new BudgetExceededError('checker', 1);
    });
    await expect(withCheckedCatalogueBlocks(broke, withBlocks(asked('How often?')), context)).rejects.toBeInstanceOf(
      BudgetExceededError
    );
  });

  it('takes out a question block that still breaks the quiz option rules, without a model', async () => {
    const caller = fakeCaller(() => ({}));
    const giveaway: LessonBlock = {
      ...asked('How often is a reading taken?'),
      input: {
        question: 'How often is a reading taken?',
        options: [
          { id: 'a', text: 'Every 15 minutes, for as long as the meter stays online' },
          { id: 'b', text: 'Hourly' },
          { id: 'c', text: 'Daily' }
        ],
        correctOptionId: 'a'
      }
    };

    const checked = await withCheckedCatalogueBlocks(caller, withBlocks(giveaway), context);

    expect(caller.calls).toEqual([]);
    expect(checked.removed.map((entry) => entry.reason)).toEqual([
      'multiple_choice block 3 removed: its correct option is far longer than the wrong ones, which gives it away; write options of equal length'
    ]);
  });

  it('takes out a figures block with a number its cited text does not write, without a model', async () => {
    const caller = fakeCaller(() => ({}));

    const checked = await withCheckedCatalogueBlocks(caller, withBlocks(chart(15), chart(20)), context);

    expect(caller.calls).toEqual([]);
    expect(checked.course.sections[0].lessons[0].blocks.slice(2)).toEqual([chart(15)]);
    expect(checked.removed.map((entry) => entry.reason)).toEqual([
      'chart block 4 removed: 20 not written in the text it cites'
    ]);
  });

  it('leaves a question block out of the claim check only when the catalogue checks it as a question', async () => {
    const claimPrompts = async (blockCatalogue?: CatalogueBlock[]) => {
      const caller = fakeCaller((request) =>
        request.system === BLIND_SOLVER_SYSTEM || request.system === OPTION_AUDIT_SYSTEM
          ? solves('none')(request)
          : { verdicts: [] }
      );
      const written: PackageCourse = { ...withBlocks(asked('How often does a meter take a reading?')), finalQuiz: [] };
      await checkCourse(caller, written, { ...context, blockCatalogue });

      return caller.calls.map(promptOf).filter((prompt) => prompt.includes('CLAIM 1'));
    };

    expect((await claimPrompts([QUESTION])).join('\n')).not.toContain('How often does a meter take a reading?');
    expect((await claimPrompts()).join('\n')).toContain('How often does a meter take a reading?');
  });
});
