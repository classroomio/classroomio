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
  sections?: Array<{ id: string; order?: number | null; questions?: Q[] | null }> | null;
};

export type ExercisePresentationSettings = {
  randomizeQuestionOrder: boolean;
  randomizeOptionOrder: boolean;
  random?: RandomSource;
};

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
  optionOrder: number[];
  settings: Record<string, unknown>;
};

export type ExerciseAnswerKey = { questions: QuestionAnswerKey[] };

const QUESTION_REFERENCE_PATTERNS = [
  /\b(previous|preceding|prior|earlier|last)\s+(question|answer|response|item|problem|exercise|task)s?\b/,
  /\babove\b/,
  /\bquestions?\s*(?:no\.?|number|#)?\s*\d+\b/
];

const NUMBERED_QUESTION_REFERENCE = /\bquestions?\s*(?:no\.?|number|#)?\s*(\d+)\b/;

function questionTitleText(title: string | null | undefined): string {
  return String(title ?? '')
    .replace(/<[^>]*>/g, ' ')
    .toLowerCase();
}

/** True when a question's text points at another question, e.g. "Using your answer to the previous question". */
export function isQuestionReferential(title: string | null | undefined): boolean {
  const text = questionTitleText(title);

  return QUESTION_REFERENCE_PATTERNS.some((pattern) => pattern.test(text));
}

function hasNumberedQuestionReference(title: string | null | undefined): boolean {
  return NUMBERED_QUESTION_REFERENCE.test(questionTitleText(title));
}

function refersToPreviousQuestion(title: string | null | undefined): boolean {
  return isQuestionReferential(title) && !hasNumberedQuestionReference(title);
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

/** Shuffles until the result differs from the sequence to avoid, falling back to a rotation. */
function scramble<T>(
  items: readonly T[],
  random: RandomSource,
  keyOf: (item: T) => unknown,
  avoid: readonly T[] = items
): T[] {
  if (items.length < 2) return [...items];

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = shuffled(items, random);
    if (!sameSequence(candidate, avoid, keyOf)) return candidate;
  }

  for (let rotation = 1; rotation < items.length; rotation++) {
    const candidate = [...items.slice(rotation), ...items.slice(0, rotation)];
    if (!sameSequence(candidate, avoid, keyOf)) return candidate;
  }

  return [...items];
}

function normalizeOrderingLabel(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

function orderingOptionsByItems<O extends PresentableOption>(
  options: readonly O[],
  items: readonly unknown[]
): O[] | null {
  if (options.length === 0 || items.length !== options.length) return null;

  const optionsByLabel = new Map<string, O[]>();
  for (const option of options) {
    const label = normalizeOrderingLabel(option.label);
    optionsByLabel.set(label, [...(optionsByLabel.get(label) ?? []), option]);
  }

  const ordered: O[] = [];
  for (const item of items) {
    const candidates = optionsByLabel.get(normalizeOrderingLabel(item));
    if (!candidates || candidates.length === 0) return null;

    ordered.push(candidates.shift() as O);
  }

  return ordered;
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

function sectionDisplayKeys<Q extends PresentableQuestion>(
  sections: PresentableExercise<Q>['sections'],
  written: readonly Q[]
): string[] {
  const writtenKeys: string[] = [];
  for (const question of written) {
    const sectionKey = question.exerciseSectionId ?? '';
    if (!writtenKeys.includes(sectionKey)) writtenKeys.push(sectionKey);
  }

  if (!sections || sections.length === 0) return writtenKeys;

  const sectionIds = new Set(sections.map((section) => section.id));
  const orderedSectionIds = sections
    .map((section, index) => ({ id: section.id, order: section.order ?? index, index }))
    .sort((left, right) => left.order - right.order || left.index - right.index)
    .map((section) => section.id)
    .filter((sectionId) => writtenKeys.includes(sectionId));
  const unsectionedKey = writtenKeys.includes('') ? [''] : [];
  const otherWrittenKeys = writtenKeys.filter((sectionKey) => sectionKey !== '' && !sectionIds.has(sectionKey));

  return [...orderedSectionIds, ...otherWrittenKeys, ...unsectionedKey];
}

function shuffleQuestionsWithinSections<Q extends PresentableQuestion>(
  written: Q[],
  random: RandomSource,
  displayKeys: readonly string[] = []
): Q[] {
  const slotsBySection = new Map<string, number[]>();
  written.forEach((question, index) => {
    const sectionKey = question.exerciseSectionId ?? '';
    slotsBySection.set(sectionKey, [...(slotsBySection.get(sectionKey) ?? []), index]);
  });

  const orderedKeys = displayKeys.length > 0 ? displayKeys : [...slotsBySection.keys()];
  const nextKeyByKey = new Map<string, string>();
  orderedKeys.forEach((sectionKey, index) => {
    const nextKey = orderedKeys[index + 1];
    if (nextKey !== undefined) nextKeyByKey.set(sectionKey, nextKey);
  });

  const displayed = [...written];
  for (const [sectionKey, slots] of slotsBySection.entries()) {
    const group = slots.map((slot) => written[slot]);
    const hasNumberedReference = group.some((question) => hasNumberedQuestionReference(question.title));

    let arranged: Q[];
    if (hasNumberedReference) {
      arranged = group;
    } else {
      const { lead, blocks } = buildReferenceBlocks(group);
      const nextSectionKey = nextKeyByKey.get(sectionKey);
      const nextGroup = nextSectionKey === undefined ? undefined : slotsBySection.get(nextSectionKey);
      const nextGroupQuestions = nextGroup?.map((slot) => written[slot]) ?? [];
      const pinLastBlock = nextGroupQuestions.length > 0 && refersToPreviousQuestion(nextGroupQuestions[0].title);
      const shuffledBlocks = shuffled(blocks, random);

      if (pinLastBlock && shuffledBlocks.length > 1) {
        const lastBlock = blocks[blocks.length - 1];
        const blocksBeforeLast = shuffledBlocks.filter((block) => block !== lastBlock);
        arranged = [...(lead ?? []), ...blocksBeforeLast.flat(), ...lastBlock];
      } else {
        arranged = [...(lead ?? []), ...shuffledBlocks.flat()];
      }
    }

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
    const items = Array.isArray(settings.items) ? settings.items : [];
    const correctOptions = orderingOptionsByItems(options, items) ?? options;
    options = scramble(options, random, (option) => option.id, correctOptions);
    if (options.length > 0) {
      studentSettings.items = options.map((option) => String(option.label ?? ''));
    } else if (items.length > 0) {
      studentSettings.items = scramble(items, random, (item) => item);
    }
  }

  if (key === QUESTION_TYPE_KEY.WORD_BANK) {
    studentSettings.bank = shuffled(buildWordBankChipLabels(settings.correctAnswers, settings.distractors), random);
  }

  const studentOptions = options.map((option) => ({ ...option, isCorrect: false }));

  return {
    ...question,
    settings: studentSettings,
    options: studentOptions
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
  const displayKeys = sectionDisplayKeys(exercise.sections, written);
  const arranged = settings.randomizeQuestionOrder
    ? shuffleQuestionsWithinSections(written, random, displayKeys)
    : written;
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

  const displayedQuestions = displayKeys.flatMap((sectionKey) =>
    questions.filter((question) => (question.exerciseSectionId ?? '') === sectionKey)
  );
  const displayedQuestionIds = displayedQuestions.map(toQuestionId).filter((id): id is number => id !== null);

  const sectionOffsets: Record<string, number> = {};
  let sectionOffset = 0;
  for (const sectionKey of displayKeys) {
    const sectionQuestionCount = displayedQuestions.filter(
      (question) => (question.exerciseSectionId ?? '') === sectionKey
    ).length;
    if (sectionQuestionCount > 0) sectionOffsets[sectionKey] = sectionOffset;
    sectionOffset += sectionQuestionCount;
  }

  const isShuffled = settings.randomizeQuestionOrder || settings.randomizeOptionOrder;
  const presentedOrder = !isShuffled
    ? null
    : exercise.sections && exercise.sections.length > 0
      ? { questions: displayedQuestionIds, options: presentedOptions, sectionOffsets }
      : { questions: displayedQuestionIds, options: presentedOptions };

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
