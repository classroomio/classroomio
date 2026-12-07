import { describe, expect, it } from 'vitest';
import type * as z from 'zod/v4';
import { BudgetExceededError, type LlmRequest } from '../llm/types';
import type { LessonBlock, PackageCourse, QuizQuestion, PackageLesson } from '../package/schema';
import {
  checkReinforcement,
  coursePages,
  namesTerm,
  placeReinforcement,
  practiceRounds,
  reinforcementAsk,
  reinforcementPosition,
  type CourseOutline
} from '../write/reinforcement';
import type { CatalogueBlock } from '../write/section-writer';
import {
  BLIND_SOLVER_SYSTEM,
  BLIND_SOLVES,
  checkAnswerKey,
  checkOrdering,
  checkTermPairs,
  MATCHING_SOLVER_SYSTEM,
  OPTION_AUDIT_SYSTEM,
  settledAll
} from './answer-keys';
import { checkCourse, orphanedQuestions, withCheckedCatalogueBlocks } from './check-course';
import { mergeSmallSections } from './section-merges';
import {
  checkLessonClaims,
  CLAIM_CHECKER_SYSTEM,
  claimSentences,
  lessonClaims,
  withCorrectedCitations,
  withKeptBlocks,
  type ClaimResult
} from './claims';
import {
  cleanCitations,
  codeChecks,
  normalizeUrl,
  withoutUnreadLinks,
  lessonCodeChecks,
  withoutBadCitations
} from './code-checks';
import { repairLoop } from './repair';
import type { CheckIssue, SourceBlock, StructuredCaller, BlockLookup } from './types';

const PAGE = 'https://acme.com/docs/meters';

function block(id: string, text: string, extra: Partial<SourceBlock> = {}): [string, SourceBlock] {
  return [id, { id, text, pageUrl: PAGE, kind: 'paragraph', excludedByUrl: {}, ...extra }];
}

const BLOCKS = new Map<string, SourceBlock>([
  block('b1', 'A meter reports a reading every 15 minutes.'),
  block('b2', 'Readings are kept for two years.'),
  block('s1', 'Open Settings.', { kind: 'step', stepNumber: 1 }),
  block('s2', 'Choose Meters.', { kind: 'step', stepNumber: 2 }),
  block('s3', 'Click Add meter.', { kind: 'step', stepNumber: 3 }),
  block('old', 'Use the classic importer.', {
    excludedByUrl: { 'https://acme.com/docs/classic': 'obsolete' },
    pageUrl: 'https://acme.com/docs/classic'
  })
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
        blocks: [...BLOCKS.values()]
          .filter((entry) => !entry.excludedByUrl[entry.pageUrl])
          .map(({ id, text }) => ({ id, text }))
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
        : {
            options: [
              { label: 'Every hour', alsoCorrect: true, reason: 'hourly rollups exist' },
              { label: 'Once a day', alsoCorrect: false, reason: '' }
            ]
          }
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

  it('takes only whole steps or steps cut at a sentence or lead-in, from one procedure, each once', () => {
    const steps = new Map([
      block('a1', 'Open the billing page.', { kind: 'step', stepNumber: 1, headingPath: ['Billing', 'Change plan'] }),
      block('a2', 'Choose a plan: Basic or Pro.', {
        kind: 'step',
        stepNumber: 2,
        headingPath: ['Billing', 'Change plan']
      }),
      block('a3', 'Do not delete the workspace before you export it.', {
        kind: 'step',
        stepNumber: 3,
        headingPath: ['Billing', 'Change plan']
      }),
      block('b1', 'Open the team page.', { kind: 'step', stepNumber: 1, headingPath: ['Team', 'Invite'] }),
      block('b2', 'Invite a member.', { kind: 'step', stepNumber: 2, headingPath: ['Team', 'Invite'] }),
      block('b3', 'Remove the old admin.', { kind: 'step', stepNumber: 3, headingPath: ['Team', 'Invite'] }),
      block('c1', 'Open the team page.', { kind: 'step', stepNumber: 1, headingPath: ['Billing', 'Change plan'] })
    ]);
    const order = (orderedSteps: string[], supportBlockIds: string[]) => ({ orderedSteps, supportBlockIds });

    expect(
      checkOrdering(
        order(
          ['Open the billing page.', 'Invite a member.', 'Remove the old admin.'],
          ['a1', 'a2', 'a3', 'b1', 'b2', 'b3']
        ),
        steps
      )
    ).toMatch(/more than one procedure/);
    expect(
      checkOrdering(
        order(['Open the billing page.', 'Choose a plan.', 'delete the workspace'], ['a1', 'a2', 'a3']),
        steps
      )
    ).toMatch(/not one of/);
    expect(
      checkOrdering(
        order(['Open the billing page', 'Choose a plan', 'Do not delete the workspace'], ['a1', 'a2', 'a3']),
        steps
      )
    ).toMatch(/not one of/);
    expect(checkOrdering(order(['Open the billing page.', 'Choose a plan.'], ['a1', 'a2', 'c1']), steps)).toMatch(
      /same number/
    );
    expect(checkOrdering(order(['Open the billing page.', 'Choose a plan.'], ['a1', 'a2', 'a3']), steps)).toMatch(
      /orders 2 steps where it cites 3/
    );
    expect(checkOrdering(order(['Choose a plan', 'Choose a plan: Basic or Pro.'], ['a1', 'a2']), steps)).toMatch(
      /twice/
    );
    expect(
      checkOrdering(
        order(
          ['Open the billing page', 'Choose a plan', 'Do not delete the workspace before you export it.'],
          ['a1', 'a2', 'a3']
        ),
        steps
      )
    ).toBeNull();
    expect(checkOrdering(order(['Open the billing page.', 'Remove the old admin.'], ['a1', 'b3']), steps)).toMatch(
      /more than one procedure/
    );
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
      ['lesson:what', 'missing-block'],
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
    { id: 'ok', text: 'A meter reports every 15 minutes.', pageUrl: METERS_URL, kind: 'paragraph', excludedByUrl: {} }
  ],
  [
    'gone',
    {
      id: 'gone',
      text: 'Old page.',
      pageUrl: METERS_URL,
      kind: 'paragraph',
      excludedByUrl: { [METERS_URL]: 'obsolete' }
    }
  ]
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
      : {
          options: [
            { label: 'Every hour', alsoCorrect: false, reason: '' },
            { label: 'Once a day', alsoCorrect: false, reason: '' }
          ]
        };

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

  it('names final and practice questions no surviving lesson supports', () => {
    const kept = course();
    const removed = kept.sections[0].lessons[1];
    kept.sections[0].lessons = [kept.sections[0].lessons[0]];
    kept.finalQuiz = [single('How long are readings kept?', ['b2']), single('How often?', ['b1'])];
    kept.practiceTasks = [single('Keep readings how long?', ['b2'])];

    const orphans = orphanedQuestions(kept, [removed]);

    expect(orphans.map((ref) => [ref.group, ref.index, ref.question.prompt])).toEqual([
      ['final', 1, 'How long are readings kept?'],
      ['practice', 1, 'Keep readings how long?']
    ]);
  });
});

describe('section merges', () => {
  it('keeps one true/false question when a small section merges into the one before it', () => {
    const trueFalse = (prompt: string): QuizQuestion => ({
      type: 'true-false',
      prompt,
      points: 1,
      options: [
        { label: 'True', correct: true },
        { label: 'False', correct: false }
      ],
      answer: true,
      supportBlockIds: ['b1'],
      bloom: 'remember'
    });
    const merged = course();
    merged.sections[0].check.push(trueFalse('A meter reports every 15 minutes.'));
    merged.sections = [
      merged.sections[0],
      {
        key: 'small',
        title: 'One lesson',
        lessons: [{ key: 'only', title: 'Only lesson', sourceUrls: [PAGE], blocks: [] }],
        check: [trueFalse('Readings are kept for two years.'), single('How often?')]
      }
    ];

    const { course: out, merges } = mergeSmallSections(merged);
    const kept = out.sections[0].check;

    expect(out.sections.map((section) => section.key)).toEqual(['basics']);
    expect(kept.filter((entry) => entry.type === 'true-false').map((entry) => entry.prompt)).toEqual([
      'A meter reports every 15 minutes.'
    ]);
    expect(kept[kept.length - 1].type).toBe('single');
    expect(merges).toHaveLength(1);
    expect(merges[0].reason).toContain('1 extra true/false question was left out');
  });
});

describe('catalogued block checks', () => {
  const CHART: CatalogueBlock = {
    type: 'chart',
    purpose: 'A chart.',
    inputSchema: {},
    validate: () => [],
    by: 'writer',
    check: 'figures'
  };
  const context = {
    blocks: BLOCKS,
    allowedUrls: new Set<string>(),
    otherCourseTitles: [],
    blockCatalogue: [CHART]
  };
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

  it('takes out a figures block with a number its cited text does not write, without a model', () => {
    const checked = withCheckedCatalogueBlocks(withBlocks(chart(15), chart(20)), context);

    expect(checked.course.sections[0].lessons[0].blocks.slice(2)).toEqual([chart(15)]);
    expect(checked.removed.map((entry) => entry.reason)).toEqual([
      'chart block 4 removed: 20 is not written in the text it cites'
    ]);
  });

  it("takes out a page entry's dashboard with a number its cited text does not write, like a chart", () => {
    const page: CatalogueBlock = {
      type: 'html',
      purpose: 'A page.',
      inputSchema: {},
      validate: () => [],
      by: 'page',
      check: 'figures',
      pages: { dashboard: (figures) => ({ figures }) }
    };
    const dashboard = (value: number): LessonBlock => ({
      type: 'block',
      blockType: 'html',
      input: {
        figures: {
          caption: 'Reading interval',
          label: '',
          columns: [{ measure: 'Interval', unit: 'minute' }],
          rows: [{ label: 'Meter', values: [value] }]
        }
      },
      citations: [citation('b1')]
    });
    const checked = withCheckedCatalogueBlocks(withBlocks(dashboard(15), dashboard(20)), {
      ...context,
      blockCatalogue: [page]
    });

    expect(checked.course.sections[0].lessons[0].blocks.slice(2)).toEqual([dashboard(15)]);
    expect(checked.removed.map((entry) => entry.reason)).toEqual([
      'html block 4 removed: 20 is not written in the text it cites'
    ]);
  });

  it('takes out a figures block its entry rules out given the unit its cited text writes', () => {
    const percent = (unit: string) => ({
      ...CHART,
      figures: (_: unknown, cited: { unit: string }) => (cited.unit === unit ? [] : ['use a bar chart'])
    });

    expect(
      withCheckedCatalogueBlocks(withBlocks(chart(15)), { ...context, blockCatalogue: [percent('minute')] }).removed
    ).toEqual([]);
    expect(
      withCheckedCatalogueBlocks(withBlocks(chart(15)), { ...context, blockCatalogue: [percent('%')] }).removed.map(
        (entry) => entry.reason
      )
    ).toEqual(['chart block 3 removed: use a bar chart']);
  });
});

describe('in-lesson questions and key terms', () => {
  const QUESTION_ENTRY: CatalogueBlock = {
    type: 'multiple_choice',
    purpose: 'One question.',
    inputSchema: {},
    validate: (input) => (String(input.question).length > 200 ? ['question: too long'] : []),
    by: 'quiz',
    from: 'question',
    fromQuestion: (question) => ({
      question: question.prompt,
      options: question.options.map((option, index) => ({ id: `o${index}`, text: option.label })),
      correctOptionId: `o${question.options.findIndex((option) => option.correct)}`
    })
  };
  const PAIRS_ENTRY: CatalogueBlock = {
    type: 'flashcards',
    purpose: 'Cards.',
    inputSchema: {},
    validate: () => [],
    by: 'quiz',
    from: 'pairs',
    fromPairs: (pairs) => ({
      cards: pairs.map((pair, index) => ({ id: `c${index}`, question: pair.term, answer: pair.meaning }))
    })
  };
  const citationsOf = (blockIds: string[]) => (blockIds.some((id) => BLOCKS.has(id)) ? [citation(...blockIds)] : []);
  const term = (lessonKey: string, name: string, meaning: string, supportBlockIds = ['b1']) => ({
    lessonKey,
    term: name,
    meaning,
    supportBlockIds
  });
  const reinforcement = (
    questions: Array<{ lessonKey: string; question: QuizQuestion; why?: string }>,
    terms: ReturnType<typeof term>[]
  ) => ({
    questions: questions.map((entry) => ({ why: 'A meter reports every 15 minutes.', ...entry, factId: null })),
    terms,
    problems: []
  });
  const answers = (wrongKeyIn: string, unsupported: string) => (request: LlmRequest) => {
    if (request.system === BLIND_SOLVER_SYSTEM)
      return {
        chosen: [promptOf(request).includes(wrongKeyIn) ? 'Every hour' : 'Every 15 minutes'],
        reason: 'the source'
      };
    if (request.system === OPTION_AUDIT_SYSTEM)
      return {
        options: [
          { label: 'Every hour', alsoCorrect: false, reason: '' },
          { label: 'Once a day', alsoCorrect: false, reason: '' }
        ]
      };
    if (request.system === MATCHING_SOLVER_SYSTEM) {
      const terms = promptOf(request).split('TERMS:\n')[1].split('\n\nMEANINGS:\n');
      const meanings = terms[1].split('\n').map((line) => line.replace(/^\d+\. /, ''));

      return {
        matches: terms[0].split('\n').map((line, index) => ({
          term: index + 1,
          meaning:
            meanings.findIndex((meaning) =>
              meaning.toLowerCase().includes(`${line.replace(/^\d+\. /, '').toLowerCase()} is`)
            ) + 1,
          reason: ''
        }))
      };
    }

    const claims = promptOf(request).split('LESSON CLAIMS:\n')[1].split('\n');

    return {
      verdicts: claims.map((line, index) => ({
        claimIndex: index + 1,
        verdict: line.includes(unsupported) ? 'unsupported' : 'supported',
        sourceBlockIds: [],
        reason: line.includes(unsupported) ? 'no block says so' : ''
      }))
    };
  };

  it('solves each in-lesson question blind and matches and claim-checks each term, dropping what fails', async () => {
    const caller = fakeCaller(answers('Which is wrong?', 'cloud'));
    const checked = await checkReinforcement(
      caller,
      reinforcement(
        [
          { lessonKey: 'what', question: single('How often is a reading taken?') },
          { lessonKey: 'history', question: single('Which is wrong?', ['b2']) },
          {
            lessonKey: 'add',
            question: single('How often does a new meter report?', ['s1']),
            why: 'A new meter reports to the cloud.'
          }
        ],
        [
          term('what', 'Reading', 'A reading is a value a meter reports'),
          term('what', 'Interval', 'The interval is the 15 minutes between readings'),
          term('what', 'Meter', 'A meter is where readings are stored in the cloud'),
          term('history', 'Retention', 'Readings are kept for two years', ['b2'])
        ]
      ),
      BLOCKS,
      citationsOf
    );

    expect(checked.questions.map((entry) => entry.lessonKey)).toEqual(['what']);
    expect(checked.decks.map((deck) => [deck.lessonKey, deck.terms.map((entry) => entry.term)])).toEqual([
      ['what', ['Reading', 'Interval']]
    ]);
    expect(checked.removed.map((entry) => [entry.kind, entry.target, entry.reason.split(':')[0]])).toEqual(
      expect.arrayContaining([
        ['question', 'question:lesson-history#1', 'in-lesson question removed'],
        ['question', 'question:lesson-add#1', 'in-lesson question removed'],
        ['lesson', 'lesson:what', 'key term "Meter" removed'],
        ['lesson', 'lesson:history', 'key terms not made a deck']
      ])
    );
    expect(checked.removed.map((entry) => entry.reason)).toContain(
      'in-lesson question removed: its reason is not stated by the blocks it cites: no block says so'
    );
    expect(checked.removed).toHaveLength(4);
    expect(checked.game).toEqual([]);
  });

  it('keeps the blocks the checker named when it verifies a term meaning elsewhere', async () => {
    const caller = fakeCaller((request) => {
      if (request.system === MATCHING_SOLVER_SYSTEM)
        return {
          matches: [
            { term: 1, meaning: 1, reason: '' },
            { term: 2, meaning: 2, reason: '' }
          ]
        };

      return {
        verdicts: [
          { claimIndex: 1, verdict: 'supported-elsewhere', sourceBlockIds: ['b2'], reason: 'b2 states it' },
          { claimIndex: 2, verdict: 'supported', sourceBlockIds: [], reason: '' }
        ]
      };
    });
    const terms = [
      term('what', 'Reading', 'A reading is a value a meter reports'),
      term('what', 'Interval', 'The interval is the 15 minutes between readings', ['b2'])
    ];

    const checked = await checkReinforcement(caller, reinforcement([], terms), BLOCKS, citationsOf);

    expect(checked.decks[0].terms[0].supportBlockIds).toEqual(['b1', 'b2']);
    expect(checked.decks[0].terms[1].supportBlockIds).toEqual(['b2']);
  });

  it('retries only the deck check that failed, after both have settled', async () => {
    let matchFailures = 1;
    const caller = fakeCaller((request) => {
      if (request.system === MATCHING_SOLVER_SYSTEM && matchFailures > 0) {
        matchFailures -= 1;
        throw new Error('overloaded');
      }

      return answers('none', 'none')(request);
    });
    const terms = [
      term('what', 'Reading', 'A reading is a value a meter reports'),
      term('what', 'Interval', 'The interval is the 15 minutes between readings')
    ];

    const checked = await checkReinforcement(caller, reinforcement([], terms), BLOCKS, citationsOf);

    expect(checked.decks).toHaveLength(1);
    expect(caller.calls.filter((call) => call.system === CLAIM_CHECKER_SYSTEM)).toHaveLength(1);
    expect(caller.calls.filter((call) => call.system === MATCHING_SOLVER_SYSTEM)).toHaveLength(2 * BLIND_SOLVES);
  });

  it('leaves out an item whose lesson repair took the teaching out of, but places one never cited', () => {
    const written = course();
    const repaired = course();
    repaired.sections[0].lessons[0].blocks = repaired.sections[0].lessons[0].blocks.slice(1);
    repaired.sections[0].lessons[0].blocks.unshift({
      type: 'text',
      html: '<p>Readings are kept for two years.</p>',
      citations: [citation('b2')]
    });
    const checked = {
      questions: [
        { lessonKey: 'what', question: single('How often is a reading taken?'), factId: null },
        { lessonKey: 'what', question: single('How long are readings kept?', ['s1']), factId: null }
      ],
      decks: []
    };

    const placed = placeReinforcement(repaired, checked, [QUESTION_ENTRY], citationsOf, undefined, { written });

    expect(placed.placed).toMatchObject({ questions: 1, decks: 0 });
    expect(placed.removed.map((entry) => entry.reason)).toEqual([
      'in-lesson question not placed: repair took out the text of its lesson that taught it'
    ]);
  });

  it('leaves a deck out when repair took the teaching of one of its terms out, keeping nothing at the root', () => {
    const written = course();
    written.sections[0].lessons[0].blocks[0].citations = [citation('b1', 'b2')];
    const repaired = course();
    const checked = {
      questions: [],
      decks: [
        {
          lessonKey: 'what',
          terms: [
            term('what', 'Reading', 'A reading is a value a meter reports'),
            term('what', 'Interval', 'The interval is the 15 minutes between readings', ['b2'])
          ]
        }
      ]
    };

    const placed = placeReinforcement(repaired, checked, [PAIRS_ENTRY], citationsOf, undefined, { written });

    expect(placed.placed).toEqual({ questions: 0, decks: 0, pages: 0, map: 0, recap: 0, reference: 0 });
    expect(placed.removed.map((entry) => entry.reason)).toEqual([
      'key terms deck not placed: repair took out the text that taught a term'
    ]);
  });

  it('places a deck without the terms whose teaching repair took out', () => {
    const written = course();
    written.sections[0].lessons[0].blocks[0].citations = [citation('b1', 'b2')];
    const repaired = course();
    const checked = {
      questions: [],
      decks: [
        {
          lessonKey: 'what',
          terms: [
            term('what', 'Reading', 'A reading is a value a meter reports'),
            term('what', 'Second', 'Another reading fact'),
            term('what', 'Interval', 'The interval is the 15 minutes between readings', ['b2'])
          ]
        }
      ]
    };

    const placed = placeReinforcement(repaired, checked, [PAIRS_ENTRY], citationsOf, undefined, { written });

    expect(placed.placed).toEqual({ questions: 0, decks: 1, pages: 0, map: 0, recap: 0, reference: 0 });
    expect(placed.removed.map((entry) => entry.reason)).toEqual([
      'key terms deck not placed: repair took out the text that taught a term'
    ]);
    const [deck] = placed.course.sections[0].lessons[0].blocks.filter(
      (entry): entry is Extract<LessonBlock, { type: 'block' }> =>
        entry.type === 'block' && entry.blockType === 'flashcards'
    );

    expect(deck.input).toEqual({
      cards: [
        { id: 'c0', question: 'Reading', answer: 'A reading is a value a meter reports' },
        { id: 'c1', question: 'Second', answer: 'Another reading fact' }
      ]
    });
  });

  it('drops a term the blind matches give another meaning, and stops at a spent budget', async () => {
    const swapped = fakeCaller((request) =>
      request.system === MATCHING_SOLVER_SYSTEM
        ? {
            matches: [
              { term: 1, meaning: 1, reason: '' },
              { term: 2, meaning: 1, reason: '' },
              { term: 3, meaning: 2, reason: '' }
            ]
          }
        : answers('none', 'none')(request)
    );
    const terms = [
      term('what', 'Reading', 'A reading is a value a meter reports'),
      term('what', 'Interval', 'The interval is the 15 minutes between readings'),
      term('what', 'Report', 'Every 15 minutes a meter reports a reading')
    ];
    const checked = await checkReinforcement(swapped, reinforcement([], terms), BLOCKS, citationsOf);
    const kept = checked.decks.flatMap((deck) => deck.terms.map((entry) => entry.term));

    expect(kept).toHaveLength(2);
    expect(checked.removed).toHaveLength(1);
    expect(checked.removed[0].reason).toMatch(/blind matches gave the term another meaning or none$/);

    const broke = fakeCaller(() => {
      throw new BudgetExceededError('checker', 1);
    });
    await expect(checkReinforcement(broke, reinforcement([], terms), BLOCKS, citationsOf)).rejects.toBeInstanceOf(
      BudgetExceededError
    );
  });

  it('offers every verified term to the matching game, a lesson with one term too, and matches a round of several lessons blind', async () => {
    const meanings: Record<string, string> = {
      Reading: 'A value reported every 15 minutes.',
      Interval: 'The time between two values.',
      Retention: 'How long the values are kept.',
      Meter: 'Where each reading comes from.'
    };
    const terms = [
      term('what', 'Reading', meanings.Reading),
      term('what', 'Interval', meanings.Interval),
      term('history', 'Retention', meanings.Retention, ['b2']),
      term('add', 'Meter', meanings.Meter, ['s1'])
    ];
    const matching = (given: Record<string, string>) =>
      fakeCaller((request) => {
        if (request.system !== MATCHING_SOLVER_SYSTEM) return answers('none', 'none')(request);

        const [asked, shown] = promptOf(request).split('TERMS:\n')[1].split('\n\nMEANINGS:\n');
        const listed = shown.split('\n').map((line) => line.replace(/^\d+\. /, ''));

        return {
          matches: asked.split('\n').map((line, index) => ({
            term: index + 1,
            meaning: listed.indexOf(given[line.replace(/^\d+\. /, '')]) + 1,
            reason: ''
          }))
        };
      });
    const matches = (caller: ReturnType<typeof fakeCaller>) =>
      caller.calls.filter((request) => request.system === MATCHING_SOLVER_SYSTEM).length;
    const names = (rounds: Array<Array<{ term: string }>>) => rounds.map((round) => round.map((entry) => entry.term));

    const mixed = matching(meanings);
    const checked = await checkReinforcement(mixed, reinforcement([], terms), BLOCKS, citationsOf, { game: true });

    expect(checked.decks.map((deck) => [deck.lessonKey, deck.terms.map((entry) => entry.term)])).toEqual([
      ['what', ['Reading', 'Interval']]
    ]);
    expect(names(checked.game)).toEqual([['Reading', 'Interval', 'Retention']]);
    expect(checked.removed.map((entry) => [entry.target, entry.reason])).toEqual(
      expect.arrayContaining([
        ['lesson:history', 'key terms not made a deck: only 1 written'],
        ['lesson:add', 'key terms not made a deck: only 1 written'],
        [
          'lesson:add',
          'key term "Meter" left out of the matching game: its meaning names "Reading", which gives the match away'
        ]
      ])
    );
    expect(checked.removed).toHaveLength(3);

    const own = matching(meanings);
    const oneLesson = await checkReinforcement(
      own,
      reinforcement(
        [],
        terms.slice(0, 3).map((entry) => ({ ...entry, lessonKey: 'what', supportBlockIds: ['b1'] }))
      ),
      BLOCKS,
      citationsOf,
      { game: true }
    );
    expect(names(oneLesson.game)).toEqual([['Reading', 'Interval', 'Retention']]);
    expect(matches(mixed)).toBe(2 * matches(own));

    const confused = await checkReinforcement(
      matching({ ...meanings, Retention: meanings.Interval }),
      reinforcement([], terms.slice(0, 3)),
      BLOCKS,
      citationsOf,
      { game: true }
    );
    expect(confused.game).toEqual([]);
    expect(confused.decks).toHaveLength(1);
    expect(confused.removed.map((entry) => entry.reason)).toContainEqual(
      expect.stringMatching(
        /^key term "Retention" left out of the matching game: \d of \d blind matches gave the term another meaning or none$/
      )
    );
    expect(confused.removed.map((entry) => entry.reason)).toEqual(
      expect.arrayContaining(
        ['Reading', 'Interval'].map(
          (name) => `key term "${name}" left out of the matching game: its round kept only 2 terms, fewer than 3`
        )
      )
    );

    const unasked = await checkReinforcement(matching(meanings), reinforcement([], terms), BLOCKS, citationsOf);
    expect(unasked.game).toEqual([]);
  });

  it('takes a term a lesson in turn for the matching game: one round up to eight terms, else two, without what gives a match away', () => {
    const numbered = (lessonKey: string, count: number) =>
      Array.from({ length: count }, (_, index) =>
        term(lessonKey, `T-${lessonKey}-${index + 1}`, `Explained for ${lessonKey}, number ${index + 1}.`)
      );
    const sizes = (terms: ReturnType<typeof term>[]) => practiceRounds(terms).rounds.map((round) => round.length);
    const offered = practiceRounds([
      term('what', 'Reading', 'A value reported every 15 minutes.'),
      term('what', 'Interval', 'The time between two values.'),
      term('history', 'Retention', 'How long the values are kept.'),
      term('add', 'Meter', 'Where each reading comes from.'),
      term('add', 'Café', 'A cafe is somewhere to sit.'),
      term('add', 'READING', 'Another value.'),
      term('add', 'X'.repeat(81), 'A long name.')
    ]);

    expect(offered.rounds.map((round) => round.map((entry) => entry.term))).toEqual([
      ['Reading', 'Interval', 'Retention']
    ]);
    expect(offered.left.map((entry) => entry.reason)).toEqual([
      'its meaning names "Reading", which gives the match away',
      'its meaning names "Café", which gives the match away',
      'it repeats a term of the course',
      'it is too long for the page'
    ]);
    expect(sizes(numbered('what', 2))).toEqual([]);
    expect(practiceRounds(numbered('what', 2)).left.map((entry) => [entry.term.term, entry.reason])).toEqual([
      ['T-what-1', 'the game needs at least 3 terms and only 2 fit'],
      ['T-what-2', 'the game needs at least 3 terms and only 2 fit']
    ]);
    expect(sizes(numbered('what', 8))).toEqual([8]);
    expect(sizes(numbered('what', 9))).toEqual([5, 4]);

    const many = practiceRounds([...numbered('what', 10), ...numbered('history', 10), ...numbered('add', 1)]);
    const taken = many.rounds.flat().map((entry) => entry.lessonKey);

    expect(many.rounds.map((round) => round.length)).toEqual([8, 8]);
    expect(['what', 'history', 'add'].map((key) => taken.filter((lesson) => lesson === key).length)).toEqual([8, 7, 1]);
    expect(many.left.map((entry) => entry.reason)).toEqual(Array(5).fill('the game holds at most 16 terms'));
    expect(namesTerm('Metering data', 'Meter')).toBe(false);
    expect(namesTerm('Le MÉTRÉ du site', 'métré')).toBe(true);
  });

  it('places the matching game once a course, at the end of its last lesson, with the rounds whose lessons are in it', () => {
    const practice: CatalogueBlock = {
      type: 'html',
      purpose: 'Practice.',
      inputSchema: {},
      validate: () => [],
      by: 'page',
      check: 'figures',
      pages: { practice: (rounds) => ({ rounds }) }
    };
    const game = [
      [
        term('what', 'Reading', 'A value reported every 15 minutes.'),
        term('what', 'Interval', 'The time between two values.'),
        term('history', 'Retention', 'How long the values are kept.', ['b2'])
      ],
      [
        term('gone', 'Alarm', 'A warning sent by email.'),
        term('gone', 'Export', 'A file of values.'),
        term('add', 'Gateway', 'What a meter connects through.', ['s1'])
      ]
    ];
    const placed = placeReinforcement(course(), { questions: [], decks: [], game }, [practice], citationsOf);
    const [basics, setup] = placed.course.sections;

    expect(reinforcementAsk([practice])).toEqual({ questions: false, terms: true });
    expect(placed.placed).toEqual({ questions: 0, decks: 0, pages: 1, map: 0, recap: 0, reference: 0 });
    expect(basics).toEqual(course().sections[0]);
    expect(setup.lessons[0].blocks.slice(0, -1)).toEqual(course().sections[1].lessons[0].blocks);
    expect(setup.lessons[0].blocks.at(-1)).toEqual({
      type: 'block',
      blockType: 'html',
      input: {
        rounds: [
          [
            { term: 'Reading', meaning: 'A value reported every 15 minutes.' },
            { term: 'Interval', meaning: 'The time between two values.' },
            { term: 'Retention', meaning: 'How long the values are kept.' }
          ]
        ]
      },
      citations: [citation('b1', 'b2')]
    });
    expect(placed.removed).toEqual([]);

    const short = placeReinforcement(
      course(),
      { questions: [], decks: [], game: [game[0].slice(0, 2)] },
      [practice],
      citationsOf
    );
    const unlisted = placeReinforcement(course(), { questions: [], decks: [], game }, [], citationsOf);
    expect([short.placed.pages, unlisted.placed.pages]).toEqual([0, 0]);
    expect(short.course).toEqual(course());
  });

  it('rejects a deck check the aborted request cut off rather than keeping its terms as removed', async () => {
    const controller = new AbortController();
    const caller = fakeCaller(() => {
      controller.abort();
      throw new Error('aborted');
    });
    const terms = [
      term('what', 'Reading', 'A reading is a value a meter reports'),
      term('what', 'Interval', 'The interval is the 15 minutes between readings')
    ];

    await expect(
      checkReinforcement(caller, reinforcement([], terms), BLOCKS, citationsOf, {
        signal: controller.signal,
        concurrency: 1
      })
    ).rejects.toThrow('aborted');
  });

  it('places each item after the last text citing its support, past its screenshots, else after the last teaching', () => {
    const built = course();
    const shot: LessonBlock = {
      type: 'image',
      url: 'https://acme.com/a.png',
      sourceUrl: PAGE,
      alt: '',
      citation: citation('b1')
    };
    built.sections[0].lessons[0].blocks.splice(1, 0, shot);
    built.sections[0].lessons[0].blocks.unshift({
      type: 'text',
      html: '<p>This lesson covers readings.</p>',
      citations: []
    });
    const deckTerms = [term('what', 'Reading', 'A value a meter reports'), term('what', 'Interval', '15 minutes')];

    const placed = placeReinforcement(
      built,
      {
        questions: [
          { lessonKey: 'what', question: single('How often is a reading taken?'), factId: null },
          { lessonKey: 'history', question: single('How long are readings kept?', ['s9']), factId: null },
          { lessonKey: 'gone', question: single('Which lesson?'), factId: null }
        ],
        decks: [{ lessonKey: 'what', terms: deckTerms }]
      },
      [QUESTION_ENTRY, PAIRS_ENTRY],
      citationsOf
    );
    const kinds = (lesson: PackageLesson) =>
      lesson.blocks.map((entry) => (entry.type === 'block' ? entry.blockType : entry.type));
    const [what, history] = placed.course.sections[0].lessons;

    expect(kinds(what)).toEqual(['text', 'text', 'image', 'multiple_choice', 'flashcards', 'callout']);
    expect(what.blocks[3]).toEqual({
      type: 'block',
      blockType: 'multiple_choice',
      input: {
        question: 'How often is a reading taken?',
        options: [
          { id: 'o0', text: 'Every 15 minutes' },
          { id: 'o1', text: 'Every hour' },
          { id: 'o2', text: 'Once a day' }
        ],
        correctOptionId: 'o0'
      },
      citations: [citation('b1')]
    });
    expect(what.blocks[4]).toMatchObject({
      input: {
        cards: [
          { id: 'c0', question: 'Reading', answer: 'A value a meter reports' },
          { id: 'c1', question: 'Interval', answer: '15 minutes' }
        ]
      }
    });
    expect(kinds(history)).toEqual(['text']);
    expect(placed.placed).toEqual({ questions: 1, decks: 1, pages: 0, map: 0, recap: 0, reference: 0 });
    expect(placed.removed.map((entry) => entry.reason)).toEqual([
      'in-lesson question not placed: it cites no block of the sources',
      'in-lesson question not placed: its lesson is not in the course'
    ]);

    const fallback = placeReinforcement(
      course(),
      {
        questions: [{ lessonKey: 'what', question: single('How long are readings kept?', ['b2']), factId: null }],
        decks: []
      },
      [QUESTION_ENTRY],
      citationsOf
    );
    expect(kinds(fallback.course.sections[0].lessons[0])).toEqual(['text', 'callout', 'multiple_choice']);
  });

  it('places an item after the last teaching block when only the introduction cites its support', () => {
    const [intro, later] = course().sections[0].lessons[0].blocks;
    const shot: LessonBlock = {
      type: 'image',
      url: 'https://acme.com/a.png',
      sourceUrl: PAGE,
      alt: '',
      citation: citation('b1')
    };

    expect(reinforcementPosition([intro, shot, later], ['b1'])).toBe(3);
    expect(reinforcementPosition([intro, shot], ['b1'])).toBe(2);
    expect(reinforcementPosition([later, intro, shot], ['b1'])).toBe(3);
  });

  it('lists a section whose quiz was written without the ask as removed', async () => {
    const checked = await checkReinforcement(
      fakeCaller(answers('none', 'none')),
      { ...reinforcement([], []), skippedSections: [{ sectionKey: 'basics', reason: 'it reached its output limit' }] },
      BLOCKS,
      citationsOf
    );

    expect(checked.removed).toEqual([
      {
        kind: 'section',
        target: 'section:basics',
        reason: 'in-lesson questions and key terms not written: it reached its output limit'
      }
    ]);
  });

  describe('course pages', () => {
    const PAGES: CatalogueBlock = {
      type: 'html',
      purpose: 'Pages.',
      inputSchema: {},
      validate: () => [],
      by: 'page',
      check: 'figures',
      pages: {
        practice: (rounds) => ({ page: 'practice', rounds }),
        map: (map) => ({ page: 'map', ...map }),
        recap: (recap) => ({ page: 'recap', ...recap }),
        reference: (reference) => ({ page: 'reference', ...reference })
      }
    };
    const PROCESS: CatalogueBlock = {
      type: 'process',
      purpose: 'Steps.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'claims',
      procedure: (input) => input.steps as Array<{ heading: string; body: string }>
    };
    const TABLE =
      '<table><tr><th>Plan</th><th>Users</th><th>Price</th></tr><tr><td>Basic</td><td>1,250</td><td>$10</td></tr><tr><td>Pro</td><td>3,400</td><td>$30</td></tr></table>';
    const outline = (withTable = true): CourseOutline => ({
      outcomes: ['Monitor meters', 'A meter reports every 15 minutes.'],
      sections: [
        {
          objectives: ['Explain what a meter reports', 'readings are KEPT for two years'],
          lessons: [
            { key: 'what', objectives: [1] },
            { key: 'history', objectives: [2] }
          ]
        },
        { objectives: ['Add a meter'], lessons: [{ key: 'add', objectives: [1] }] }
      ],
      blocks: new Map(withTable ? [['t1', { kind: 'table' as const, text: TABLE, headingPath: ['Plans'] }]] : [])
    });
    const decks = [
      {
        lessonKey: 'what',
        terms: [
          term('what', 'Reading', 'A value a meter reports'),
          term('what', 'Interval', 'The time between two readings')
        ]
      },
      {
        lessonKey: 'add',
        terms: [
          term('add', 'Meter', 'A meter reports every 15 minutes', ['s1']),
          term('add', 'Settings', 'Where meters are added', ['s1'])
        ]
      }
    ];
    const game = [[decks[0].terms[0], decks[0].terms[1], decks[1].terms[1]]];
    const built = () => {
      const meters = course();
      meters.sections[1].lessons[0].blocks.push(
        {
          type: 'block',
          blockType: 'process',
          input: {
            steps: [
              { heading: 'Open', body: 'Open Settings, choose Meters, then Add meter.' },
              { heading: 'Save', body: 'Save the new meter.' }
            ]
          },
          citations: [citation('s1', 's2', 's3')]
        },
        { type: 'text', html: '<p>Basic has 1,250 users.</p>', citations: [citation('t1')] }
      );

      return meters;
    };
    const inputOf = (block: LessonBlock | undefined) => (block?.type === 'block' ? block.input : null);

    it('places a map first, then a recap and a quick reference after the matching game, none copying a lesson sentence', () => {
      const placed = placeReinforcement(
        built(),
        { questions: [], decks, game },
        [PAGES, PROCESS],
        citationsOf,
        outline()
      );
      const [what] = placed.course.sections[0].lessons;
      const add = placed.course.sections[1].lessons[0];

      expect(placed.placed).toEqual({ questions: 0, decks: 0, pages: 1, map: 1, recap: 1, reference: 1 });
      expect(placed.removed).toEqual([]);
      expect(inputOf(what.blocks[0])).toEqual({
        page: 'map',
        title: 'Monitor your meters',
        sections: [
          {
            title: 'Meter basics',
            lessons: [
              {
                title: 'What a meter reports',
                points: ['Explain what a meter reports'],
                terms: ['Reading', 'Interval']
              },
              { title: 'Reading history', points: [], terms: [] }
            ]
          },
          {
            title: 'Add a meter',
            lessons: [{ title: 'Add your first meter', points: ['Add a meter'], terms: ['Meter', 'Settings'] }]
          }
        ]
      });
      expect(add.blocks.slice(3).map((block) => inputOf(block)?.page)).toEqual(['practice', 'recap', 'reference']);
      expect(inputOf(add.blocks[4])).toEqual({
        page: 'recap',
        title: 'Monitor your meters',
        sections: [
          { title: 'Meter basics', points: ['Explain what a meter reports'], terms: ['Reading', 'Interval'] },
          { title: 'Add a meter', points: ['Add a meter'], terms: ['Meter', 'Settings'] }
        ],
        outcomes: ['Monitor meters']
      });
      expect(add.blocks[5]).toEqual({
        type: 'block',
        blockType: 'html',
        input: {
          page: 'reference',
          terms: [
            { term: 'Reading', meaning: 'A value a meter reports', lesson: 'What a meter reports' },
            { term: 'Interval', meaning: 'The time between two readings', lesson: 'What a meter reports' },
            { term: 'Settings', meaning: 'Where meters are added', lesson: 'Add your first meter' }
          ],
          procedures: [
            {
              title: 'Add your first meter',
              lesson: 'Add your first meter',
              steps: [
                { heading: 'Open', body: '' },
                { heading: 'Save', body: 'Save the new meter.' }
              ]
            }
          ],
          tables: [
            {
              caption: 'Plans',
              label: 'Plan',
              columns: [
                { measure: 'Users', unit: '' },
                { measure: 'Price', unit: '$' }
              ],
              rows: [
                { label: 'Basic', values: [1250, 10] },
                { label: 'Pro', values: [3400, 30] }
              ]
            }
          ]
        },
        citations: [citation('b1', 's1', 's2', 's3', 't1')]
      });
    });

    it('builds no map or recap for a one-section course and no quick reference under five entries', () => {
      const single = { ...built(), sections: built().sections.slice(1) };
      const one = coursePages(single, decks, [PAGES, PROCESS], citationsOf, outline());

      expect(Object.keys(one.blocks)).toEqual([]);
      expect(one.skipped).toEqual({
        map: 'the course has 1 section, fewer than 2',
        recap: '1 section has objectives, fewer than 2',
        reference: 'it holds 4 entries (terms, procedures and tables), fewer than 5'
      });

      const short = coursePages(built(), decks, [PAGES, PROCESS], citationsOf, outline(false));
      expect(Object.keys(short.blocks)).toEqual(['map', 'recap']);
      expect(short.skipped).toEqual({
        reference: 'it holds 4 entries (terms, procedures and tables), fewer than 5'
      });
      expect(coursePages(built(), decks, [PROCESS], citationsOf, outline())).toEqual({
        blocks: {},
        skipped: {},
        removed: []
      });
    });

    it('names each procedure by the heading it sits under, tells same-named ones apart and drops a repeat', () => {
      const meters = built();
      const alerts = (first: string) => ({
        type: 'block' as const,
        blockType: 'process',
        input: {
          steps: [
            { heading: first, body: '' },
            { heading: 'Pick a meter', body: '' }
          ]
        },
        citations: [citation('s1')]
      });
      meters.sections[1].lessons[0].blocks.push(
        {
          type: 'text',
          html: '<h3>Set up <em>alerts</em></h3><p>Alerts watch a meter.</p>',
          citations: [citation('t1')]
        },
        alerts('Choose Alerts'),
        alerts('Choose Alerts'),
        alerts('Open Alerts')
      );
      const pages = coursePages(meters, decks, [PAGES, PROCESS], citationsOf, outline());
      const reference = pages.blocks.reference?.type === 'block' ? pages.blocks.reference.input : null;

      expect(
        (reference?.procedures as Array<{ title: string; lesson: string }>).map(({ title, lesson }) => [title, lesson])
      ).toEqual([
        ['Add your first meter', 'Add your first meter'],
        ['Set up alerts', 'Add your first meter'],
        ['Set up alerts: Open Alerts', 'Add your first meter']
      ]);
    });

    it('builds no map when fewer than half its lessons have objectives or key terms', () => {
      const sparse = outline();
      sparse.sections[0].lessons = sparse.sections[0].lessons.map((lesson) => ({ ...lesson, objectives: [] }));
      const pages = coursePages(built(), [], [PAGES, PROCESS], citationsOf, sparse);

      expect(pages.blocks.map).toBeUndefined();
      expect(pages.skipped.map).toBe('1 of 3 lessons have objectives or key terms, fewer than half');
    });

    it('leaves out a page whose building throws and places the rest', () => {
      const throwing: CatalogueBlock = {
        ...PAGES,
        pages: {
          ...(PAGES.by === 'page' ? PAGES.pages : {}),
          practice: () => {
            throw new Error('bad round');
          },
          map: () => {
            throw new Error('bad map');
          }
        }
      } as CatalogueBlock;
      const placed = placeReinforcement(
        built(),
        { questions: [], decks, game },
        [throwing, PROCESS],
        citationsOf,
        outline()
      );

      expect(placed.placed).toMatchObject({ pages: 0, map: 0, recap: 1 });
      expect(placed.removed.map((entry) => entry.reason)).toEqual([
        'matching game not placed: building it failed: bad round',
        'map page not placed: building it failed: bad map'
      ]);
    });

    it('recaps only the objectives of the lessons left in the course, as the map does', () => {
      const lesson = (key: string): PackageLesson => ({
        key,
        title: `Lesson ${key}`,
        sourceUrls: [],
        blocks: [{ type: 'text', html: '<p>Body text.</p>', citations: [citation('b1')] }]
      });
      const repaired: PackageCourse = {
        ...course(),
        sections: [
          { key: 's1', title: 'S1', lessons: [lesson('l1')], check: [] },
          { key: 's2', title: 'S2', lessons: [lesson('l3'), lesson('l4')], check: [] }
        ]
      };
      const planned: CourseOutline = {
        outcomes: ['Do things'],
        blocks: new Map(),
        sections: [
          {
            objectives: ['Explain A', 'Configure B'],
            lessons: [
              { key: 'l1', objectives: [1] },
              { key: 'l2', objectives: [2] }
            ]
          },
          {
            objectives: ['Use C'],
            lessons: [
              { key: 'l3', objectives: [1] },
              { key: 'l4', objectives: [1] }
            ]
          }
        ]
      };
      const pages = coursePages(repaired, [], [PAGES], citationsOf, planned);

      expect(inputOf(pages.blocks.recap)).toMatchObject({
        sections: [{ points: ['Explain A'] }, { points: ['Use C'] }]
      });
      expect(inputOf(pages.blocks.map)).toMatchObject({
        sections: [
          { lessons: [{ points: ['Explain A'] }] },
          { lessons: [{ points: ['Use C'] }, { points: ['Use C'] }] }
        ]
      });
    });

    it('builds course pages without reinforcement and leaves out one the entry rejects', () => {
      const strict = {
        ...PAGES,
        validate: (input: Record<string, unknown>) => (input.page === 'map' ? ['too big'] : [])
      };
      const placed = placeReinforcement(built(), { questions: [], decks: [] }, [strict], citationsOf, outline());

      expect(placed.placed).toEqual({ questions: 0, decks: 0, pages: 0, map: 0, recap: 1, reference: 0 });
      expect(placed.removed).toEqual([
        { kind: 'section', target: 'course:meters', reason: 'map page not placed: too big' }
      ]);
    });
  });

  it('leaves out an item whose building throws, keeping the course', () => {
    const throwing: CatalogueBlock = {
      ...QUESTION_ENTRY,
      fromQuestion: () => {
        throw new Error('no options');
      }
    };
    const question = { lessonKey: 'what', question: single('How often?'), factId: null };
    const placed = placeReinforcement(course(), { questions: [question], decks: [] }, [throwing], citationsOf);

    expect(placed.course).toEqual(course());
    expect(placed.removed.map((entry) => entry.reason)).toEqual([
      'in-lesson question not placed: building it failed: no options'
    ]);
  });

  it('leaves out an item the catalogue cannot hold or whose input the entry rejects', () => {
    const long = { lessonKey: 'what', question: single('x'.repeat(201)), factId: null };
    const deck = {
      lessonKey: 'what',
      terms: [term('what', 'Reading', 'A value'), term('what', 'Interval', '15 minutes')]
    };

    const placed = placeReinforcement(course(), { questions: [long], decks: [deck] }, [QUESTION_ENTRY], citationsOf);

    expect(placed.placed).toEqual({ questions: 0, decks: 0, pages: 0, map: 0, recap: 0, reference: 0 });
    expect(placed.course).toEqual(course());
    expect(placed.removed.map((entry) => entry.reason)).toEqual([
      'in-lesson question not placed: question: too long',
      'key terms deck not placed: the catalogue has no block type for it'
    ]);
    expect(reinforcementPosition([], ['b1'])).toBe(0);
  });
});

describe('review fixes', () => {
  const auditAll = (request: LlmRequest) => ({
    options: (promptOf(request).split('WRONG OPTIONS TO AUDIT:\n')[1] ?? '')
      .split('\n')
      .filter((line) => line.startsWith('- '))
      .map((line) => ({ label: line.slice(2), alsoCorrect: false, reason: '' }))
  });

  it('tells apart options that differ only in case when comparing a blind solve with the key', async () => {
    const cased: QuizQuestion = {
      ...single('Which permission lets you view?'),
      options: [
        { label: 'Read', correct: true },
        { label: 'read', correct: false },
        { label: 'Write', correct: false }
      ]
    };
    const picksDistractor = fakeCaller((request) =>
      request.system === BLIND_SOLVER_SYSTEM ? { chosen: ['read'], reason: '' } : auditAll(request)
    );
    const picksKey = fakeCaller((request) =>
      request.system === BLIND_SOLVER_SYSTEM ? { chosen: ['Read'], reason: '' } : auditAll(request)
    );
    const target = { group: 'basics', index: 1 };

    expect(await checkAnswerKey(picksDistractor, cased, target, BLOCKS)).toMatchObject([{ kind: 'wrong-key' }]);
    expect(await checkAnswerKey(picksKey, cased, target, BLOCKS)).toEqual([]);
  });

  it('rejects an audit that leaves a wrong option out, so the question goes unchecked rather than passed', async () => {
    const caller = fakeCaller((request) =>
      request.system === BLIND_SOLVER_SYSTEM
        ? { chosen: ['Every 15 minutes'], reason: '' }
        : { options: [{ label: 'Every hour', alsoCorrect: false, reason: '' }] }
    );

    await expect(checkAnswerKey(caller, single('How often?'), { group: 'basics', index: 1 }, BLOCKS)).rejects.toThrow(
      /left a wrong option unaudited/
    );
    const empty = fakeCaller((request) =>
      request.system === BLIND_SOLVER_SYSTEM ? { chosen: ['Every 15 minutes'], reason: '' } : { options: [] }
    );
    const checked = await checkCourse(
      empty,
      { ...course(), sections: [], finalQuiz: [single('How often?')] },
      { blocks: BLOCKS, allowedUrls: new Set<string>(), otherCourseTitles: [] }
    );
    expect(checked.unchecked).toHaveLength(1);
  });

  it('matches an ordering step as a whole step, setting only its closing punctuation aside', () => {
    const steps = new Map([
      block('n1', 'Do not select Save.', { kind: 'step', stepNumber: 1 }),
      block('n2', 'Open Settings.', { kind: 'step', stepNumber: 2 })
    ]);
    const ordering = (orderedSteps: string[]): QuizQuestion => ({
      type: 'ordering',
      prompt: 'Order',
      points: 1,
      options: [],
      orderedSteps,
      supportBlockIds: ['n1', 'n2'],
      bloom: 'apply'
    });

    expect(checkOrdering(ordering(['Select Save', 'Open Settings']), steps)).toMatch(/not one of/);
    expect(checkOrdering(ordering(['Do not select Save', 'Open Settings']), steps)).toBeNull();
  });

  it('fails a term a blind match gives two meanings', async () => {
    const pairs = [
      { term: 'Meter', meaning: 'A device', supportBlockIds: ['b1'] },
      { term: 'Reading', meaning: 'B value', supportBlockIds: ['b1'] }
    ];
    const caller = fakeCaller(() => ({
      matches: [
        { term: 1, meaning: 1, reason: '' },
        { term: 1, meaning: 2, reason: '' },
        { term: 2, meaning: 2, reason: '' }
      ]
    }));
    const clean = fakeCaller(() => ({
      matches: [
        { term: 1, meaning: 1, reason: '' },
        { term: 2, meaning: 2, reason: '' }
      ]
    }));

    expect((await checkTermPairs(caller, pairs, BLOCKS)).map((problem) => !!problem)).toEqual([true, false]);
    expect(await checkTermPairs(clean, pairs, BLOCKS)).toEqual([null, null]);
  });

  it('lets every call of a batch finish before rethrowing its first failure', async () => {
    let finished = false;
    const slow = new Promise<number>((resolve) =>
      setTimeout(() => {
        finished = true;
        resolve(1);
      }, 5)
    );

    await expect(settledAll([Promise.reject(new Error('first')), slow])).rejects.toThrow('first');
    expect(finished).toBe(true);
  });

  it('prefers a spent budget over a retryable failure when a solve batch mixes them', async () => {
    const budget = new BudgetExceededError('checker', 1);

    await expect(
      settledAll([Promise.reject(new Error('retryable')), Promise.reject(budget), Promise.resolve(1)])
    ).rejects.toBe(budget);
  });

  it('rejects ordering steps cited from two numbered lists', () => {
    const steps: BlockLookup = new Map([
      [
        'a1',
        { id: 'a1', text: 'First.', pageUrl: PAGE, kind: 'step', stepNumber: 1, listId: 'list-1', excludedByUrl: {} }
      ],
      [
        'b1',
        { id: 'b1', text: 'Second.', pageUrl: PAGE, kind: 'step', stepNumber: 2, listId: 'list-2', excludedByUrl: {} }
      ]
    ]);
    const ordering = (supportBlockIds: string[]): QuizQuestion => ({
      type: 'ordering',
      prompt: 'Order',
      points: 1,
      options: [],
      orderedSteps: ['First.', 'Second.'],
      supportBlockIds,
      bloom: 'apply'
    });

    expect(checkOrdering(ordering(['a1', 'b1']), steps)).toMatch(/more than one numbered list/);
  });

  it('flags a repeated option label before solving, without a model call', async () => {
    const caller = fakeCaller(() => {
      throw new Error('no model call expected');
    });
    const question: QuizQuestion = {
      type: 'single',
      prompt: 'How often?',
      points: 1,
      options: [
        { label: 'An hour', correct: true },
        { label: 'An  hour', correct: false },
        { label: 'A day', correct: false }
      ],
      supportBlockIds: ['b1'],
      bloom: 'remember'
    };

    expect(await checkAnswerKey(caller, question, { group: 'basics', index: 1 }, BLOCKS)).toMatchObject([
      { kind: 'ambiguous-option' }
    ]);
    expect(caller.calls).toHaveLength(0);
  });

  it('checks a two-word factual sentence, but not a lone word without a number', () => {
    expect(claimSentences('<p>TLS required.</p><p>Ok.</p><p>99.9%.</p>')).toEqual(['TLS required.', '99.9%.']);
  });

  it('keeps sentences written without spaces and factual headings as claim candidates', () => {
    expect(claimSentences('<p>保存すると設定が反映されます。</p>')).toEqual(['保存すると設定が反映されます。']);
    expect(claimSentences('<h2>Backups expire after 7 days</h2><p>Some intro.</p>')).toEqual([
      'Backups expire after 7 days',
      'Some intro.'
    ]);
  });

  it('treats two verdicts for one claim as no check rather than letting one win', async () => {
    const caller = fakeCaller(() => ({
      verdicts: [
        { claimIndex: 1, verdict: 'unsupported', sourceBlockIds: [], reason: 'not stated' },
        { claimIndex: 1, verdict: 'supported', sourceBlockIds: [], reason: 'stated' },
        { claimIndex: 2, verdict: 'supported', sourceBlockIds: [], reason: '' }
      ]
    }));

    const check = await checkLessonClaims(caller, course().sections[0].lessons[0], BLOCKS);

    expect(check.results[0].verdict).toBe('missing');
    expect(check.results[0].reason).toContain('more than one verdict');
    expect(check.results[1].verdict).toBe('supported');
    expect(check.issues).toHaveLength(1);
  });

  it('shows the checker a stray block only under a page that holds it', async () => {
    const blocks: BlockLookup = new Map([
      [
        'y',
        {
          id: 'y',
          text: 'Retention is 90 days.',
          pageUrl: 'https://acme.com/docs/other',
          kind: 'paragraph',
          excludedByUrl: {}
        }
      ]
    ]);
    const lesson = course().sections[0].lessons[0];
    const caller = fakeCaller(() => ({ verdicts: [] }));

    await checkLessonClaims(caller, lesson, blocks);

    expect(promptOf(caller.calls[0])).not.toContain('Retention is 90 days.');
  });

  it('judges a shared block by the page the citation names', () => {
    const shared: BlockLookup = new Map([
      [
        'x',
        {
          id: 'x',
          text: 'Shared text.',
          pageUrl: PAGE,
          pageUrls: [PAGE, 'https://acme.com/docs/old'],
          kind: 'paragraph',
          excludedByUrl: { 'https://acme.com/docs/old': 'obsolete' }
        }
      ]
    ]);
    const context = { blocks: shared, allowedUrls: new Set([PAGE]), otherCourseTitles: [] };
    const lessonOn = (pageUrl: string): PackageLesson => ({
      key: 'what',
      title: 'What',
      sourceUrls: [PAGE],
      blocks: [
        {
          type: 'text',
          html: '<p>Shared text.</p>',
          citations: [{ pageUrl, blockIds: ['x'], contentHash: 'hash', fetchedAt: 'now' }]
        }
      ]
    });

    expect(lessonCodeChecks(lessonOn(PAGE), context)).toEqual([]);
    expect(lessonCodeChecks(lessonOn('https://acme.com/docs/old'), context).map((issue) => issue.kind)).toEqual([
      'excluded-citation'
    ]);
  });

  it('checks protocol-relative and non-http links against the allowlist', () => {
    const lesson: PackageLesson = {
      key: 'what',
      title: 'What',
      sourceUrls: [PAGE],
      blocks: [
        {
          type: 'text',
          html: '<p>See <a href="//elsewhere.example/x">this</a> and <a href="javascript:alert(1)">that</a>.</p>',
          citations: [citation('b1')]
        }
      ]
    };
    const context = { blocks: BLOCKS, allowedUrls: new Set([PAGE]), otherCourseTitles: [] };

    expect(lessonCodeChecks(lesson, context).map((issue) => issue.kind)).toEqual(['unknown-link', 'unknown-link']);
    const [cleaned] = withoutUnreadLinks(lesson, new Set([PAGE])).blocks;
    expect(cleaned.type === 'text' && cleaned.html).toBe('<p>See this and that.</p>');
  });

  it('accepts as evidence only the blocks the checker was shown', async () => {
    const caller = fakeCaller(() => ({
      verdicts: [
        { claimIndex: 1, verdict: 'supported', sourceBlockIds: [], reason: '' },
        { claimIndex: 2, verdict: 'supported-elsewhere', sourceBlockIds: ['blank'], reason: 'there' }
      ]
    }));
    const sources = [
      {
        url: PAGE,
        title: 'Meters',
        contentHash: 'h',
        blocks: [
          { id: 'b1', text: 'A meter reports a reading every 15 minutes.' },
          { id: 'blank', text: '   ' }
        ]
      }
    ];

    const check = await checkLessonClaims(caller, course().sections[0].lessons[0], BLOCKS, { sources });

    expect(check.results[1].verdict).toBe('unsupported');
  });

  it('moves claim results to the positions their blocks keep, leaving out blocks taken out', () => {
    const result = (blockIndex: number): ClaimResult => ({
      claim: { index: blockIndex + 1, lessonKey: 'what', blockIndex, text: `Claim ${blockIndex}`, blockIds: [] },
      verdict: 'unsupported',
      sourceBlockIds: [],
      reason: ''
    });

    expect(
      withKeptBlocks([result(0), result(1), result(3)], [0, 2, 3]).map((entry) => [
        entry.claim.text,
        entry.claim.blockIndex
      ])
    ).toEqual([
      ['Claim 0', 0],
      ['Claim 3', 2]
    ]);
  });

  it('keeps the query and the path of a URL as written, setting only its fragment aside', () => {
    expect(normalizeUrl('https://acme.com/docs/?path=docs/')).toBe('https://acme.com/docs/?path=docs/');
    expect(normalizeUrl('https://acme.com/docs?path=docs')).not.toBe(normalizeUrl('https://acme.com/docs?path=docs/'));
    expect(normalizeUrl('https://acme.com/docs/#top')).toBe('https://acme.com/docs/');
    expect(normalizeUrl('https://acme.com/docs/#top')).not.toBe(normalizeUrl('https://acme.com/docs'));
  });

  it('reads an href with spaces around its equals sign, when checking and when unlinking', () => {
    const lesson: PackageLesson = {
      key: 'x',
      title: 'X',
      sourceUrls: [PAGE],
      blocks: [
        {
          type: 'text',
          html: '<p>See <a href = "https://elsewhere.com/x">this</a> and <a href = "#steps">below</a>.</p>',
          citations: [citation('b1')]
        }
      ]
    };
    const context = { blocks: BLOCKS, allowedUrls: new Set([PAGE]), otherCourseTitles: [] };

    expect(lessonCodeChecks(lesson, context).map((issue) => issue.kind)).toEqual(['unknown-link']);
    expect(withoutUnreadLinks(lesson, new Set([PAGE])).blocks[0]).toMatchObject({
      html: '<p>See this and <a href = "#steps">below</a>.</p>'
    });
  });

  it('checks and cleans the citations of each item of a catalogued block, keeping item positions', () => {
    const lesson: PackageLesson = {
      key: 'what',
      title: 'What',
      sourceUrls: [METERS_URL],
      blocks: [
        {
          type: 'block',
          blockType: 'process',
          input: { steps: ['a', 'b'] },
          citations: [cite('ok')],
          itemCitations: [[cite('gone')], [cite('ok')]]
        }
      ]
    };
    const context = { blocks: codeChecksBlocks, allowedUrls: new Set([METERS_URL]), otherCourseTitles: [] };

    expect(lessonCodeChecks(lesson, context).map((issue) => issue.kind)).toEqual(['excluded-citation']);
    const [cleaned] = withoutBadCitations(lesson, codeChecksBlocks).blocks;
    expect(cleaned.type === 'block' && cleaned.itemCitations).toEqual([[], [cite('ok')]]);
  });

  it('flags and drops a citation naming a page that does not hold the block, unless pages share it', () => {
    const shared: BlockLookup = new Map([
      [
        'ok',
        {
          id: 'ok',
          text: 'A meter reports every 15 minutes.',
          pageUrl: METERS_URL,
          pageUrls: [METERS_URL, 'https://acme.com/docs/copy/'],
          kind: 'paragraph',
          excludedByUrl: {}
        }
      ]
    ]);
    const onPage = (pageUrl: string): PackageLesson => ({
      key: 'what',
      title: 'What',
      blocks: [
        { type: 'text', html: '<p>A meter reports every 15 minutes.</p>', citations: [{ ...cite('ok'), pageUrl }] },
        { type: 'callout', tone: 'note', html: '<p>Note.</p>', citations: [{ ...cite('ok'), pageUrl }] }
      ]
    });
    const context = { blocks: shared, allowedUrls: new Set<string>(), otherCourseTitles: [] };

    expect(lessonCodeChecks(onPage('https://acme.com/docs/other'), context).map((issue) => issue.kind)).toEqual([
      'missing-block'
    ]);
    expect(lessonCodeChecks(onPage('https://acme.com/docs/copy/'), context)).toEqual([]);
    const cleaned = cleanCitations(onPage('https://acme.com/docs/other'), shared);
    expect(cleaned.lesson.blocks).toEqual([{ type: 'callout', tone: 'note', html: '<p>Note.</p>', citations: [] }]);
    expect(cleaned.keptFrom).toEqual([1]);
  });

  it('stops checking a course once its signal is aborted, instead of listing checks as unchecked', async () => {
    const controller = new AbortController();
    const caller = fakeCaller(() => {
      controller.abort();
      throw new Error('aborted');
    });

    await expect(
      checkCourse(
        caller,
        { ...course(), sections: [], finalQuiz: [single('How often?'), single('How long?')] },
        { blocks: BLOCKS, allowedUrls: new Set<string>(), otherCourseTitles: [] },
        { signal: controller.signal, concurrency: 1 }
      )
    ).rejects.toThrow();
    expect(caller.calls.length).toBeLessThanOrEqual(BLIND_SOLVES);
  });

  it('takes out a lesson whose only teaching was a rejected chart, and lists it', () => {
    const CHART: CatalogueBlock = {
      type: 'chart',
      purpose: 'A chart.',
      inputSchema: {},
      validate: () => [],
      by: 'writer',
      check: 'figures'
    };
    const built = course();
    built.sections[0].lessons[0].blocks = [
      {
        type: 'block',
        blockType: 'chart',
        input: { points: [{ id: 'a', label: 'Minutes', value: 20 }] },
        citations: [citation('b1')]
      }
    ];

    const checked = withCheckedCatalogueBlocks(built, {
      blocks: BLOCKS,
      allowedUrls: new Set<string>(),
      otherCourseTitles: [],
      blockCatalogue: [CHART]
    });

    expect(checked.course.sections[0].lessons.map((lesson) => lesson.key)).not.toContain('what');
    expect(checked.removed.map((entry) => entry.reason)).toEqual([
      'chart block 1 removed: 20 is not written in the text it cites',
      'lesson removed: no text was left',
      'its teaching left the course with its lesson'
    ]);
  });
});
