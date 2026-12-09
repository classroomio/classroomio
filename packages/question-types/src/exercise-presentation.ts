import { isShuffleSafe } from './option-shuffle-safety';
import {
  compareWrittenQuestionOrder,
  getSlotOrders,
  isOptionShuffleQuestionType,
  type PresentedOrder
} from './presented-order';
import { QUESTION_TYPE_KEY } from './question-type-keys';
import { QUESTION_TYPE_ID_TO_KEY } from './question-type-registry';
import { shuffled, type RandomSource } from './seeded-random';

export type PresentableOption = {
  id?: number | string | null;
  label?: string | null;
  isCorrect?: boolean | null;
};

export type PresentableQuestion = {
  id?: number | string | null;
  title?: string | null;
  order?: number | null;
  exerciseSectionId?: string | null;
  questionTypeId: number;
  settings?: Record<string, unknown> | null;
  options?: PresentableOption[] | null;
};

export type PresentableExercise<Q extends PresentableQuestion> = {
  questions?: Q[] | null;
  sections?: Array<{ id: string; questions?: Q[] | null }> | null;
};

export type ExercisePresentationSettings = {
  randomizeQuestionOrder: boolean;
  randomizeOptionOrder: boolean;
  random?: RandomSource;
};

/** Settings keys that hold or reveal a question's correct answer. */
export const ANSWER_KEY_SETTING_KEYS = [
  'correctValue',
  'tolerance',
  'acceptedAnswers',
  'correctAnswers',
  'distractors',
  'items',
  'pairs',
  'hotspots'
] as const;

export type QuestionAnswerKey = {
  questionId: number;
  correctOptionIds: number[];
  /** Option ids in the written order. For ORDERING this is the correct order. */
  optionOrder: number[];
  settings: Record<string, unknown>;
};

export type ExerciseAnswerKey = { questions: QuestionAnswerKey[] };

const QUESTION_REFERENCE_PATTERNS = [
  /\b(previous|preceding|prior|earlier|last)\s+(question|answer|response|item|problem|exercise|task)s?\b/,
  /\babove\b/,
  /\bquestions?\s*(?:no\.?|number|#)?\s*\d+\b/
];

/** True when a question's text points at another question, e.g. "Using your answer to the previous question". */
export function isQuestionReferential(title: string | null | undefined): boolean {
  const text = String(title ?? '')
    .replace(/<[^>]*>/g, ' ')
    .toLowerCase();

  return QUESTION_REFERENCE_PATTERNS.some((pattern) => pattern.test(text));
}

/** The word bank chips a student picks from: every correct answer plus every distractor, blanks left out. */
export function buildWordBankChipLabels(correctAnswers: unknown, distractors: unknown): string[] {
  const toLabels = (value: unknown) =>
    Array.isArray(value) ? value.map((entry) => String(entry ?? '').trim()).filter(Boolean) : [];

  return [...toLabels(correctAnswers), ...toLabels(distractors)];
}

function questionKeyOf(question: PresentableQuestion) {
  return QUESTION_TYPE_ID_TO_KEY[question.questionTypeId];
}

function toQuestionId(question: { id?: number | string | null }): number | null {
  const id = Number(question.id);

  return question.id != null && Number.isInteger(id) ? id : null;
}

function sameSequence<T>(left: readonly T[], right: readonly T[], keyOf: (item: T) => unknown): boolean {
  return left.length === right.length && left.every((item, index) => keyOf(item) === keyOf(right[index]));
}

/** Shuffles until the result differs from the input, falling back to a rotation. */
function scramble<T>(items: readonly T[], random: RandomSource, keyOf: (item: T) => unknown): T[] {
  if (items.length < 2) return [...items];

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = shuffled(items, random);
    if (!sameSequence(candidate, items, keyOf)) return candidate;
  }

  return [...items.slice(1), items[0]];
}

function buildReferenceBlocks<Q extends PresentableQuestion>(questions: Q[]): { lead: Q[] | null; blocks: Q[][] } {
  const blocks: Q[][] = [];
  for (const question of questions) {
    const previousBlock = blocks[blocks.length - 1];
    if (previousBlock && isQuestionReferential(question.title)) {
      previousBlock.push(question);
    } else {
      blocks.push([question]);
    }
  }

  const leadsWithReference = questions.length > 0 && isQuestionReferential(questions[0].title);
  const lead = leadsWithReference ? (blocks.shift() ?? null) : null;

  return { lead, blocks };
}

function shuffleQuestionsWithinSections<Q extends PresentableQuestion>(written: Q[], random: RandomSource): Q[] {
  const slotsBySection = new Map<string, number[]>();
  written.forEach((question, index) => {
    const sectionKey = question.exerciseSectionId ?? '';
    slotsBySection.set(sectionKey, [...(slotsBySection.get(sectionKey) ?? []), index]);
  });

  const displayed = [...written];
  for (const slots of slotsBySection.values()) {
    const { lead, blocks } = buildReferenceBlocks(slots.map((slot) => written[slot]));
    const arranged = [...(lead ?? []), ...shuffled(blocks, random).flat()];
    slots.forEach((slot, index) => {
      displayed[slot] = arranged[index];
    });
  }

  return displayed;
}

function withoutAnswerKeySettings(settings: Record<string, unknown>): Record<string, unknown> {
  const studentSettings = { ...settings };
  for (const key of ANSWER_KEY_SETTING_KEYS) {
    delete studentSettings[key];
  }

  return studentSettings;
}

/** Copy of a question with its answer key removed and, for ORDERING and WORD_BANK, its pieces pre-scrambled. */
export function stripQuestionAnswerKey<Q extends PresentableQuestion>(
  question: Q,
  random: RandomSource = Math.random
): Q {
  const key = questionKeyOf(question);
  const settings = question.settings ?? {};
  const studentSettings = withoutAnswerKeySettings(settings);
  let options = [...(question.options ?? [])];

  if (key === QUESTION_TYPE_KEY.ORDERING) {
    options = scramble(options, random, (option) => option.id);
    const items = Array.isArray(settings.items) ? settings.items : [];
    if (options.length > 0) {
      studentSettings.items = options.map((option) => String(option.label ?? ''));
    } else if (items.length > 0) {
      studentSettings.items = scramble(items, random, (item) => item);
    }
  }

  if (key === QUESTION_TYPE_KEY.WORD_BANK) {
    studentSettings.bank = shuffled(buildWordBankChipLabels(settings.correctAnswers, settings.distractors), random);
  }

  return {
    ...question,
    settings: studentSettings,
    options: options.map((option) => ({ ...option, isCorrect: false }))
  };
}

function canShuffleOptions(question: PresentableQuestion): boolean {
  return isOptionShuffleQuestionType(question.questionTypeId) && isShuffleSafe({ options: question.options ?? [] });
}

function optionIdsOf(question: PresentableQuestion): number[] {
  return (question.options ?? []).map(toQuestionId).filter((id): id is number => id !== null);
}

/**
 * Builds the copy of an exercise an enrolled student takes: questions shuffled inside their section and options
 * shuffled when the switches are on, ORDERING always scrambled, and the answer key removed. `order` is renumbered to
 * the displayed position. `presentedOrder` records the shuffle, or is null when both switches are off.
 */
export function presentExercise<Q extends PresentableQuestion, E extends PresentableExercise<Q>>(
  exercise: E,
  settings: ExercisePresentationSettings
): { exercise: E; presentedOrder: PresentedOrder | null } {
  const random = settings.random ?? Math.random;
  const written = [...(exercise.questions ?? [])].sort(compareWrittenQuestionOrder);
  const arranged = settings.randomizeQuestionOrder ? shuffleQuestionsWithinSections(written, random) : written;
  const slotOrders = getSlotOrders(written);

  const presentedOptions: Record<string, number[]> = {};
  const questions = arranged.map((question, index) => {
    const shufflesOptions = settings.randomizeOptionOrder && canShuffleOptions(question);
    const withOptionOrder = shufflesOptions
      ? { ...question, options: shuffled(question.options ?? [], random) }
      : question;
    const questionId = toQuestionId(question);
    if (shufflesOptions && questionId !== null) {
      presentedOptions[String(questionId)] = optionIdsOf(withOptionOrder);
    }

    const studentQuestion = stripQuestionAnswerKey(withOptionOrder, random);

    return { ...studentQuestion, order: slotOrders[index] };
  });

  const sections = exercise.sections?.map((section) => ({
    ...section,
    questions: questions.filter((question) => question.exerciseSectionId === section.id)
  }));

  const isShuffled = settings.randomizeQuestionOrder || settings.randomizeOptionOrder;
  const presentedOrder = isShuffled
    ? {
        questions: questions.map(toQuestionId).filter((id): id is number => id !== null),
        options: presentedOptions
      }
    : null;

  return { exercise: { ...exercise, questions, sections }, presentedOrder };
}

/** Collects each question's answer key, for returning to a student with their own submissions. */
export function extractExerciseAnswerKey(questions: readonly PresentableQuestion[]): ExerciseAnswerKey {
  const answerKeys = [...questions].sort(compareWrittenQuestionOrder).flatMap((question): QuestionAnswerKey[] => {
    const questionId = toQuestionId(question);
    if (questionId === null) return [];

    const settings = question.settings ?? {};
    const keySettings = Object.fromEntries(
      ANSWER_KEY_SETTING_KEYS.filter((key) => key in settings).map((key) => [key, settings[key]])
    );
    const correctOptionIds = (question.options ?? [])
      .filter((option) => option.isCorrect === true)
      .map(toQuestionId)
      .filter((id): id is number => id !== null);
    const optionOrder = optionIdsOf(question);

    return [{ questionId, correctOptionIds, optionOrder, settings: keySettings }];
  });

  return { questions: answerKeys };
}

function sortOptionsByIds<O extends PresentableOption>(options: readonly O[], ids: readonly number[]): O[] {
  const rankById = new Map(ids.map((id, index) => [id, index]));

  return [...options].sort(
    (left, right) =>
      (rankById.get(toQuestionId(left) ?? NaN) ?? ids.length) - (rankById.get(toQuestionId(right) ?? NaN) ?? ids.length)
  );
}

/**
 * Puts the answer key back on a student's copy of the questions, for the results screen. Options return to their
 * written order, so apply a recorded `presentedOrder` afterwards to show them as the student saw them.
 */
export function applyExerciseAnswerKey<Q extends PresentableQuestion>(
  questions: readonly Q[],
  answerKey: ExerciseAnswerKey | null | undefined
): Q[] {
  if (!answerKey) return [...questions];

  const keyByQuestionId = new Map(answerKey.questions.map((entry) => [entry.questionId, entry]));

  return questions.map((question) => {
    const entry = keyByQuestionId.get(toQuestionId(question) ?? NaN);
    if (!entry) return question;

    const correctOptionIds = new Set(entry.correctOptionIds);
    const optionsWithKey = (question.options ?? []).map((option) => ({
      ...option,
      isCorrect: correctOptionIds.has(toQuestionId(option) ?? NaN)
    }));
    const options = sortOptionsByIds(optionsWithKey, entry.optionOrder);
    const settings: Record<string, unknown> = { ...question.settings, ...entry.settings };
    delete settings.bank;

    return { ...question, options, settings };
  });
}
