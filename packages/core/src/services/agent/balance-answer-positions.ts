import { QUESTION_TYPE_IDS, hashSeed, isShuffleSafe, mulberry32, shuffleInPlace } from '@cio/question-types';

/**
 * Balances which option position holds the correct answer across a batch of
 * AI-generated questions, so an exercise never ends up with "B is always the
 * answer". LLMs cannot produce a uniform distribution on instruction alone —
 * this enforces it deterministically at persist time.
 *
 * - RADIO (single correct): each question's correct option is relocated to a
 *   target position drawn from a balanced-then-shuffled assignment, so the
 *   correct position is spread as evenly as possible across the batch (and not
 *   in a predictable A,B,C,D cycle).
 * - CHECKBOX (multiple correct): options are shuffled so the correct set does
 *   not cluster at the top. Round-robin balancing does not apply because the
 *   number of correct answers varies per question.
 *
 * Questions are left untouched when reordering would be unsafe or meaningless:
 * non-RADIO/CHECKBOX types, fewer than two options, a malformed correct-count,
 * position-referential options ("all of the above"), or naturally-ordered
 * option sets (numeric values/ranges).
 *
 * The shuffle is seeded from the batch content, so the result is deterministic
 * and unit-testable — no `Math.random`.
 */

const RADIO_ID = QUESTION_TYPE_IDS.RADIO;
const CHECKBOX_ID = QUESTION_TYPE_IDS.CHECKBOX;

export interface BalanceableOption {
  label: string;
  isCorrect: boolean;
}

type WithOptions = { questionTypeId: number; options: BalanceableOption[] };

function correctCount(options: BalanceableOption[]): number {
  return options.reduce((total, option) => total + (option.isCorrect ? 1 : 0), 0);
}

// Move the single correct option to `targetIndex`, preserving distractor order.
function relocateCorrect(options: BalanceableOption[], targetIndex: number): BalanceableOption[] {
  const correctIndex = options.findIndex((option) => option.isCorrect);
  const correct = options[correctIndex];
  const rest = options.filter((_, i) => i !== correctIndex);
  rest.splice(targetIndex, 0, correct);

  return rest;
}

export function balanceCorrectAnswerPositions<Q extends WithOptions>(questions: Q[]): Q[] {
  if (questions.length === 0) return questions;

  const seedSource = questions.map((question) => question.options.map((option) => option.label).join('|')).join('||');
  const random = mulberry32(hashSeed(seedSource));

  // RADIO: assign balanced target positions per option-count group so the
  // correct index is spread evenly even when questions have different option
  // counts. Built before any mutation so consumption of `random` is stable.
  const radioTargets = new Map<number, number>();
  const radioGroups = new Map<number, number[]>();
  questions.forEach((question, index) => {
    if (question.questionTypeId !== RADIO_ID) return;
    if (!isShuffleSafe(question) || correctCount(question.options) !== 1) return;

    const group = radioGroups.get(question.options.length) ?? [];
    group.push(index);
    radioGroups.set(question.options.length, group);
  });

  for (const [optionCount, indexes] of radioGroups) {
    const targets = indexes.map((_, position) => position % optionCount);
    shuffleInPlace(targets, random);
    indexes.forEach((questionIndex, position) => radioTargets.set(questionIndex, targets[position]));
  }

  return questions.map((question, index) => {
    if (question.questionTypeId === RADIO_ID && radioTargets.has(index)) {
      return { ...question, options: relocateCorrect(question.options, radioTargets.get(index)!) };
    }

    if (question.questionTypeId === CHECKBOX_ID && isShuffleSafe(question)) {
      const correct = correctCount(question.options);
      if (correct > 0 && correct < question.options.length) {
        const shuffled = [...question.options];
        shuffleInPlace(shuffled, random);

        return { ...question, options: shuffled };
      }
    }

    return question;
  });
}
