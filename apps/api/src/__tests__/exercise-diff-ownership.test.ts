import { describe, expect, it } from 'vitest';

import { computeExerciseDiff } from '@cio/core/services/exercise/utils';

const OWNED_QUESTION_ID = 10;
const OWNED_OPTION_ID = 100;
const FOREIGN_QUESTION_ID = 900;
const FOREIGN_OPTION_ID = 9000;
const DELETED_AT = '2026-12-01T00:00:00.000Z';

const currentQuestions = [
  {
    id: OWNED_QUESTION_ID,
    exerciseId: 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e',
    title: 'Owned question',
    points: 1,
    order: 0,
    questionTypeId: 2,
    options: [{ id: OWNED_OPTION_ID, questionId: OWNED_QUESTION_ID, label: 'Owned option', isCorrect: true }]
  }
];

describe('computeExerciseDiff ownership', () => {
  it('deletes questions and options that belong to the exercise', () => {
    const diff = computeExerciseDiff(currentQuestions, [
      {
        id: OWNED_QUESTION_ID,
        question: 'Owned question',
        points: 1,
        questionTypeId: 2,
        options: [{ id: OWNED_OPTION_ID, label: 'Owned option', isCorrect: true, deletedAt: DELETED_AT }]
      }
    ]);

    expect(diff.options.deletedIds).toEqual([OWNED_OPTION_ID]);
    expect(
      computeExerciseDiff(currentQuestions, [
        { id: OWNED_QUESTION_ID, question: 'Owned question', points: 1, deletedAt: DELETED_AT }
      ]).questions.deletedIds
    ).toEqual([OWNED_QUESTION_ID]);
  });

  it('never deletes a question or option id from another exercise', () => {
    const diff = computeExerciseDiff(currentQuestions, [
      { id: FOREIGN_QUESTION_ID, question: 'Foreign question', points: 1, deletedAt: DELETED_AT },
      {
        id: OWNED_QUESTION_ID,
        question: 'Owned question',
        points: 1,
        questionTypeId: 2,
        options: [
          { id: OWNED_OPTION_ID, label: 'Owned option', isCorrect: true },
          { id: FOREIGN_OPTION_ID, label: 'Foreign option', isCorrect: false, deletedAt: DELETED_AT }
        ]
      }
    ]);

    expect(diff.questions.deletedIds).toEqual([]);
    expect(diff.options.deletedIds).toEqual([]);
  });
});
