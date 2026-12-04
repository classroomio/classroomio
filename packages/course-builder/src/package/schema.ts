import * as z from 'zod/v4';

import { SOURCE_OUTCOMES } from '../read/types';

export const LEARNING_PACKAGE_VERSION = '1.0';

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

const ZSourceUrl = z.string().refine(isHttpUrl, { message: 'A page URL must be an absolute http(s) URL' });

export const ZCitation = z.object({
  pageUrl: ZSourceUrl,
  blockIds: z.array(z.string().min(1)).min(1),
  contentHash: z.string().min(1),
  fetchedAt: z.string().min(1)
});

export type Citation = z.infer<typeof ZCitation>;

export const LESSON_BLOCK_TYPES = ['text', 'image', 'video', 'callout', 'block'] as const;

export const ZLessonBlock = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), html: z.string().min(1), citations: z.array(ZCitation).min(1) }),
  z.object({
    type: z.literal('image'),
    url: ZSourceUrl.describe('Where the image is stored'),
    sourceUrl: ZSourceUrl.describe('The page the image was published on'),
    alt: z.string(),
    citation: ZCitation
  }),
  z.object({
    type: z.literal('video'),
    provider: z.string().min(1),
    url: ZSourceUrl,
    title: z.string().min(1),
    citation: ZCitation.nullable()
  }),
  z.object({
    type: z.literal('callout'),
    tone: z.enum(['note', 'tip', 'warning']),
    html: z.string().min(1),
    citations: z.array(ZCitation)
  }),
  z.object({
    type: z.literal('block'),
    blockType: z.string().min(1).describe('A block type of the catalogue the host gave the writer'),
    input: z.record(z.string(), z.unknown()).describe('The input that catalogue entry validates'),
    citations: z.array(ZCitation).min(1),
    itemCitations: z
      .array(z.array(ZCitation))
      .optional()
      .describe('For each item of the first array at the top of the input, the citations made inside it'),
    images: z
      .array(
        z.object({
          item: z.number().int().min(0).describe('The position of the item in the first array at the top of the input'),
          url: ZSourceUrl.describe('Where the image is stored'),
          sourceUrl: ZSourceUrl.describe('The page the image was published on'),
          alt: z.string(),
          citation: ZCitation
        })
      )
      .optional()
      .describe(
        'Screenshots shown on items of the block, which the host puts into the input through its catalogue entry'
      )
  })
]);

export type LessonBlock = z.infer<typeof ZLessonBlock>;

/** A lesson block whose text a learner reads, and the checks check: text, a callout, or a catalogued block. */
export type TextBearingBlock = Extract<LessonBlock, { type: 'text' | 'callout' | 'block' }>;

const NON_TEXT_KEY = /^(?:id|ids|url|href|src)$|(?:Id|Ids|Url|URL)$/;
const URL_VALUE = /^(?:https?:|mailto:|\/\/)\S*$/i;

/** The text a catalogued block shows a learner: the string leaves of its input, leaving out ids and URLs. */
export function blockInputText(value: unknown, key = ''): string[] {
  if (typeof value === 'string') return NON_TEXT_KEY.test(key) || URL_VALUE.test(value) || !value.trim() ? [] : [value];
  if (Array.isArray(value)) return value.flatMap((item) => blockInputText(item, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([name, item]) => blockInputText(item, name));
  }

  return [];
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isTextBearing(block: LessonBlock): block is TextBearingBlock {
  return block.type === 'text' || block.type === 'callout' || block.type === 'block';
}

/** The screenshots shown on a catalogued block's items, as image blocks of their own, for when the block is taken out. */
export function itemImageBlocks(block: LessonBlock): LessonBlock[] {
  if (block.type !== 'block') return [];

  return (block.images ?? []).map(({ url, sourceUrl, alt, citation }) => ({
    type: 'image',
    url,
    sourceUrl,
    alt,
    citation
  }));
}

/** A text-bearing block's text as HTML: text and callouts as written, a catalogued block's text leaves as paragraphs. */
export function textHtml(block: TextBearingBlock): string {
  if (block.type !== 'block') return block.html;

  return blockInputText(block.input)
    .map((text) => `<p>${escapeHtml(text)}</p>`)
    .join('');
}

export const QUIZ_QUESTION_TYPES = [
  'single',
  'multiple',
  'true-false',
  'ordering',
  'matching',
  'link',
  'text'
] as const;

export type QuizQuestionType = (typeof QUIZ_QUESTION_TYPES)[number];

const BANNED_OPTION = /\b(all|none) of the above\b/i;

/** Question types whose options are the answer: every label must name exactly one option. */
const SELECTABLE_TYPES = new Set<QuizQuestionType>(['single', 'multiple', 'true-false']);

const ZQuizOption = z.object({
  label: z.string().min(1),
  correct: z.boolean()
});

const ZQuizPair = z.object({
  term: z.string().min(1),
  definition: z.string().min(1)
});

/**
 * One question as the plan's item rules require it: one clearly correct answer, 2–3 plausible wrong options, no "all
 * of the above", and a citation for the key. A true/false question carries its key as `answer`, whatever language its
 * option labels are in: its options are the words for true and false, in that order.
 */
const MIN_SINGLE_WRONG = 2;
const MAX_SINGLE_WRONG = 3;

export const ZQuizQuestion = z
  .object({
    type: z.enum(QUIZ_QUESTION_TYPES),
    prompt: z.string().min(1),
    points: z.number().int().min(1).default(1),
    options: z.array(ZQuizOption).default([]),
    answer: z.boolean().optional().describe('True/false only: whether the statement in the prompt is true'),
    pairs: z.array(ZQuizPair).optional(),
    orderedSteps: z.array(z.string().min(1)).optional(),
    supportBlockIds: z.array(z.string().min(1)).min(1),
    bloom: z.enum(['remember', 'understand', 'apply', 'analyse'])
  })
  .superRefine((question, ctx) => {
    const correct = question.options.filter((option) => option.correct).length;
    const wrong = question.options.length - correct;
    const fail = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });

    for (const [index, option] of question.options.entries()) {
      if (BANNED_OPTION.test(option.label)) fail(['options', index, 'label'], 'Options cannot be "all of the above"');
    }

    if (SELECTABLE_TYPES.has(question.type)) {
      const seen = new Set<string>();
      for (const [index, option] of question.options.entries()) {
        const folded = option.label.trim().replace(/\s+/g, ' ');
        if (seen.has(folded))
          fail(['options', index, 'label'], 'two options share a label; give every option its own label');
        seen.add(folded);
      }
    }

    switch (question.type) {
      case 'single':
        if (correct !== 1) fail(['options'], 'A single-answer question needs exactly one correct option');
        if (wrong < MIN_SINGLE_WRONG || wrong > MAX_SINGLE_WRONG) {
          fail(['options'], 'A single-answer question needs 2–3 plausible wrong options');
        }
        return;
      case 'multiple':
        if (correct < 2) fail(['options'], 'A multiple-answer question needs at least two correct options');
        if (wrong < 1) fail(['options'], 'A multiple-answer question needs at least one wrong option');
        return;
      case 'true-false':
        if (question.options.length !== 2) fail(['options'], 'A true/false question needs exactly two options');
        if (correct !== 1) fail(['options'], 'A true/false question needs one correct option');
        if (question.answer === undefined) fail(['answer'], 'A true/false question needs its answer');
        else if (question.options[0]?.correct !== question.answer) {
          fail(['options'], 'The first option says true: it is correct exactly when the answer is true');
        }
        return;
      case 'ordering':
        if ((question.orderedSteps ?? []).length < 2) fail(['orderedSteps'], 'Ordering needs at least two steps');
        return;
      case 'matching':
        if ((question.pairs ?? []).length < 2) fail(['pairs'], 'Matching needs at least two pairs');
        return;
      default:
        return;
    }
  });

export type QuizQuestion = z.infer<typeof ZQuizQuestion>;

export const ZPackageLesson = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  sourceUrls: z.array(ZSourceUrl).min(1),
  blocks: z.array(ZLessonBlock).min(1)
});

export const ZPackageSection = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  lessons: z.array(ZPackageLesson).min(1),
  check: z.array(ZQuizQuestion)
});

export const ZPackageCourse = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  audience: z.string().min(1),
  outcomes: z.array(z.string().min(1)),
  sections: z.array(ZPackageSection).min(1),
  finalQuiz: z.array(ZQuizQuestion),
  practiceTasks: z.array(ZQuizQuestion)
});

export const ZCompleteness = z.object({
  declared: z.number().int().min(0).nullable(),
  read: z.number().int().min(0),
  ratio: z.number().min(0).max(1).nullable(),
  status: z.enum(['complete', 'partial', 'unverified'])
});

export const ZReportSource = z.object({
  url: ZSourceUrl,
  kind: z.string().min(1),
  evidence: z.string().min(1),
  access: z.enum(['open', 'login', 'challenge']),
  status: z.enum(SOURCE_OUTCOMES),
  completeness: ZCompleteness
});

export const ZBuildReport = z.object({
  sources: z.array(ZReportSource),
  /** Sources found but not read, with the reason. */
  held: z.array(z.object({ url: ZSourceUrl, reason: z.string().min(1) })),
  skipped: z.array(z.object({ url: ZSourceUrl, reason: z.string().min(1) })),
  excludedPages: z.array(z.object({ url: ZSourceUrl, title: z.string(), reason: z.string().min(1) })),
  contradictions: z.array(
    z.object({ topic: z.string().min(1), detail: z.string().min(1), pageUrls: z.array(ZSourceUrl).min(1) })
  ),
  gaps: z.array(z.object({ topic: z.string().min(1), detail: z.string().min(1) })),
  removedItems: z.array(
    z.object({ kind: z.enum(['section', 'lesson', 'question']), target: z.string().min(1), reason: z.string().min(1) })
  ),
  gate: z.object({
    passed: z.boolean(),
    teachablePages: z.number().int().min(0),
    words: z.number().int().min(0),
    reason: z.enum([
      'enough-material',
      'thin-material',
      'too-few-pages',
      'too-few-words',
      'all-sources-blocked',
      'login-only',
      'ai-input-refused'
    ]),
    rungs: z
      .record(z.string(), z.object({ pages: z.number().int().min(0), words: z.number().int().min(0) }))
      .optional(),
    lastResort: z.enum(['ai-input-refused', 'all-sources-blocked', 'login-only', 'empty']).nullable().optional()
  }),
  cost: z.object({ totalUsd: z.number().min(0), byRole: z.record(z.string(), z.number().min(0)) }),
  timings: z.object({ totalSeconds: z.number().min(0), byStage: z.record(z.string(), z.number().min(0)) })
});

export type BuildReport = z.infer<typeof ZBuildReport>;

const word = z.string().min(1);

/** The words of the pages code builds, by kind: their titles, instructions, buttons and counters. */
export const ZPageLabels = z.object({
  practice: z.object({
    title: word,
    matchInstruction: word,
    check: word,
    retry: word,
    next: word,
    restart: word,
    result: z.string().includes('{correct}').includes('{total}'),
    round: z.string().includes('{n}').includes('{total}')
  }),
  recap: z.object({
    title: word,
    previous: word,
    next: word,
    slide: z.string().includes('{n}').includes('{total}'),
    youCanNow: word,
    keyTerms: word,
    outcomes: word
  }),
  reference: z.object({
    title: word,
    filter: word,
    terms: word,
    procedures: word,
    figures: word,
    taughtIn: z.string().includes('{lesson}'),
    noMatches: word,
    showAll: z.string().includes('{n}')
  }),
  map: z.object({ title: word, hint: word, objectives: word, keyTerms: word, lessons: z.string().includes('{n}') }),
  dashboard: z.object({ measure: word }),
  /** The visual kit's kinds are absent in packages built before it; the host then uses the English ones. */
  tryit: z.object({ hint: word, outcome: word, silent: word, cases: word }).optional(),
  challenge: z
    .object({
      hint: word,
      goals: word,
      reached: z.string().includes('{n}').includes('{total}'),
      goalOne: z.string().includes('{input}').includes('{total}'),
      goalTwo: z.string().includes('{input}').includes('{other}').includes('{total}'),
      showMe: word,
      done: word,
      reset: word
    })
    .optional(),
  parts: z
    .object({
      hint: word,
      previous: word,
      next: word,
      restart: word,
      step: z.string().includes('{n}').includes('{total}'),
      contains: word
    })
    .optional()
});
export type PageLabels = z.infer<typeof ZPageLabels>;

/**
 * The few fixed words a host adds around generated content, written in the package's language by the writing stage.
 * They end up inside course content, so they must be in the course's language, never in the host's interface language.
 */
export const ZPackageLabels = z.object({
  source: z.string().min(1),
  note: z.string().min(1),
  tip: z.string().min(1),
  warning: z.string().min(1),
  sectionCheck: z.string().includes('{section}'),
  finalQuiz: z.string().includes('{course}'),
  practice: z.string().includes('{course}'),
  outcomes: z.string().min(1),
  /** Absent in packages built before pages; the host then uses the English ones. */
  pages: ZPageLabels.optional()
});

export type PackageLabels = z.infer<typeof ZPackageLabels>;

export const ENGLISH_PACKAGE_LABELS: PackageLabels = {
  source: 'Source',
  note: 'Note',
  tip: 'Tip',
  warning: 'Warning',
  sectionCheck: 'Check: {section}',
  finalQuiz: '{course}: final quiz',
  practice: '{course}: practise in your account',
  outcomes: "You'll be able to:",
  pages: {
    practice: {
      title: 'Key terms game',
      matchInstruction: 'Match each term to its meaning.',
      check: 'Check',
      retry: 'Try again',
      next: 'Next',
      restart: 'Start over',
      result: '{correct} of {total} correct',
      round: '{n} / {total}'
    },
    recap: {
      title: 'Course recap',
      previous: 'Previous',
      next: 'Next',
      slide: '{n} / {total}',
      youCanNow: 'You can now:',
      keyTerms: 'Key terms',
      outcomes: 'What you can do now'
    },
    reference: {
      title: 'Quick reference',
      filter: 'Filter',
      terms: 'Key terms',
      procedures: 'Procedures',
      figures: 'Figures',
      taughtIn: 'Lesson: {lesson}',
      noMatches: 'No matches',
      showAll: 'Show all ({n})'
    },
    map: {
      title: 'Course map',
      hint: 'Select a lesson to see what it covers.',
      objectives: 'In this lesson',
      keyTerms: 'Key terms',
      lessons: 'Lessons: {n}'
    },
    dashboard: { measure: 'Show' },
    tryit: {
      hint: 'Pick a choice for each condition to see what happens.',
      outcome: 'What happens',
      silent: "The lesson doesn't say.",
      cases: 'Every case the lesson gives'
    },
    challenge: {
      hint: "Change the numbers to see how the lesson's result is worked out.",
      goals: 'Goals',
      reached: '{n} of {total} reached',
      goalOne: 'Change {input} to make {total}.',
      goalTwo: 'Change {input} and {other} to make {total}.',
      showMe: 'Show me',
      done: 'Reached',
      reset: 'Back to the example'
    },
    parts: {
      hint: 'Step through the parts one at a time, or pick any part.',
      previous: 'Previous',
      next: 'Next',
      restart: 'Start again',
      step: 'Part {n} of {total}',
      contains: 'Made up of'
    }
  }
};

/** The neutral output every host consumes: versioned courses with citations and the report that explains them. */
export const ZLearningPackage = z.object({
  version: z.literal(LEARNING_PACKAGE_VERSION),
  locale: z.string().min(2),
  labels: ZPackageLabels,
  courses: z.array(ZPackageCourse).min(1),
  report: ZBuildReport
});

export type LearningPackage = z.infer<typeof ZLearningPackage>;
export type PackageCourse = z.infer<typeof ZPackageCourse>;
export type PackageSection = z.infer<typeof ZPackageSection>;
export type PackageLesson = z.infer<typeof ZPackageLesson>;
