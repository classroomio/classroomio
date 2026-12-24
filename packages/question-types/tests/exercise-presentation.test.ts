import { describe, expect, it } from 'vitest';

import {
  applyExerciseAnswerKey,
  applyPresentedOrder,
  extractExerciseAnswerKey,
  isQuestionReferential,
  mulberry32,
  presentExercise,
  QUESTION_TYPE_IDS,
  type PresentableQuestion
} from '../src';

type TestQuestion = PresentableQuestion & {
  id: number;
  order: number;
  options: Array<{ id: number; label: string; isCorrect: boolean }>;
};

function question(id: number, overrides: Partial<TestQuestion> = {}): TestQuestion {
  return {
    id,
    order: id,
    title: `Question ${String.fromCharCode(64 + id)}`,
    exerciseSectionId: null,
    questionTypeId: QUESTION_TYPE_IDS.TEXTAREA,
    settings: {},
    options: [],
    ...overrides
  };
}

function radio(id: number, labels: string[], correctIndex = 0, overrides: Partial<TestQuestion> = {}): TestQuestion {
  return question(id, {
    questionTypeId: QUESTION_TYPE_IDS.RADIO,
    options: labels.map((label, index) => ({ id: id * 100 + index, label, isCorrect: index === correctIndex })),
    ...overrides
  });
}

const ON = { randomizeQuestionOrder: true, randomizeOptionOrder: true };
const OFF = { randomizeQuestionOrder: false, randomizeOptionOrder: false };

function ids(items: Array<{ id?: number | string | null }>) {
  return items.map((item) => Number(item.id));
}

describe('mulberry32', () => {
  it('gives two generators with the same seed an identical sequence', () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    const firstValues = Array.from({ length: 8 }, () => first());
    const secondValues = Array.from({ length: 8 }, () => second());

    expect(firstValues).toEqual(secondValues);
  });
});

describe('presentExercise', () => {
  it('records the option order of every shuffled question, even one that came out unchanged', () => {
    const keepOrder = () => 0.999;
    const { presentedOrder } = presentExercise(
      { questions: [radio(1, ['A', 'B', 'C'])] },
      { ...ON, random: keepOrder }
    );

    expect(presentedOrder?.options).toEqual({ '1': [100, 101, 102] });
  });

  it('keeps the written order and records nothing when both switches are off', () => {
    const exercise = { questions: [question(3), question(1), question(2)] };

    const { exercise: presented, presentedOrder } = presentExercise(exercise, { ...OFF, random: mulberry32(1) });

    expect(ids(presented.questions ?? [])).toEqual([1, 2, 3]);
    expect(presentedOrder).toBeNull();
  });

  it('returns every question once and renumbers order to the displayed position', () => {
    const questions = Array.from({ length: 8 }, (_, index) => question(index + 1, { order: (index + 1) * 10 }));

    const { exercise: presented, presentedOrder } = presentExercise({ questions }, { ...ON, random: mulberry32(7) });
    const presentedQuestions = presented.questions ?? [];

    expect(ids(presentedQuestions).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ids(presentedQuestions)).not.toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(presentedQuestions.map((item) => item.order)).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
    expect(presentedOrder?.questions).toEqual(ids(presentedQuestions));
  });

  it('gives different attempts different orders', () => {
    const questions = Array.from({ length: 10 }, (_, index) => question(index + 1));

    const first = presentExercise({ questions }, { ...ON, random: mulberry32(1) }).presentedOrder;
    const second = presentExercise({ questions }, { ...ON, random: mulberry32(2) }).presentedOrder;

    expect(first?.questions).not.toEqual(second?.questions);
  });

  it('shuffles questions only inside their own section and keeps section slots', () => {
    const questions = [
      question(1, { exerciseSectionId: 'a' }),
      question(2, { exerciseSectionId: 'a' }),
      question(3, { exerciseSectionId: 'a' }),
      question(4, { exerciseSectionId: 'b' }),
      question(5, { exerciseSectionId: 'b' }),
      question(6, { exerciseSectionId: 'b' })
    ];
    const sections = [
      { id: 'a', questions: questions.slice(0, 3) },
      { id: 'b', questions: questions.slice(3) }
    ];

    for (let seed = 1; seed <= 20; seed++) {
      const { exercise: presented } = presentExercise({ questions, sections }, { ...ON, random: mulberry32(seed) });
      const presentedQuestions = presented.questions ?? [];

      expect(presentedQuestions.slice(0, 3).every((item) => item.exerciseSectionId === 'a')).toBe(true);
      expect(presentedQuestions.slice(3).every((item) => item.exerciseSectionId === 'b')).toBe(true);
      expect(ids(presented.sections?.[0].questions ?? [])).toEqual(ids(presentedQuestions.slice(0, 3)));
      expect(ids(presented.sections?.[1].questions ?? [])).toEqual(ids(presentedQuestions.slice(3)));
    }
  });

  it('records questions in section display order when sections were reordered', () => {
    const questions = [
      question(1, { exerciseSectionId: 'a' }),
      question(2, { exerciseSectionId: 'a' }),
      question(3, { exerciseSectionId: 'b' }),
      question(4, { exerciseSectionId: 'b' })
    ];
    const sections = [
      { id: 'b', order: 0, questions: questions.slice(2) },
      { id: 'a', order: 1, questions: questions.slice(0, 2) }
    ];

    const { presentedOrder } = presentExercise(
      { questions, sections },
      { randomizeQuestionOrder: false, randomizeOptionOrder: true, random: mulberry32(3) }
    );

    expect(presentedOrder?.questions.slice(0, 2).sort((left, right) => left - right)).toEqual([3, 4]);
    expect(presentedOrder?.questions.slice(2).sort((left, right) => left - right)).toEqual([1, 2]);
    expect(presentedOrder?.sectionOffsets).toEqual({ b: 0, a: 2 });
  });

  it('keeps a referential section first question after the last question of the section before it', () => {
    const questions = [
      question(1, { exerciseSectionId: 'a' }),
      question(2, { exerciseSectionId: 'a' }),
      question(3, { exerciseSectionId: 'a' }),
      question(4, { exerciseSectionId: 'b', title: 'Using your answer to the previous question, double it.' }),
      question(5, { exerciseSectionId: 'b' })
    ];
    const sections = [
      { id: 'a', order: 0, questions: questions.slice(0, 3) },
      { id: 'b', order: 1, questions: questions.slice(3) }
    ];

    for (let seed = 1; seed <= 30; seed++) {
      const order = presentExercise({ questions, sections }, { ...ON, random: mulberry32(seed) }).presentedOrder
        ?.questions;

      expect(order?.[order.indexOf(3) + 1]).toBe(4);
    }
  });

  it('does not shuffle a section whose questions refer to a numbered question', () => {
    const questions = [
      question(1),
      question(2, { title: 'What is 2 + 2?' }),
      question(3, { title: 'Using Question 1, explain why.' }),
      question(4),
      question(5)
    ];

    for (let seed = 1; seed <= 30; seed++) {
      const order = ids(presentExercise({ questions }, { ...ON, random: mulberry32(seed) }).exercise.questions ?? []);

      expect(order).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it('keeps a question that refers to the previous one right after it', () => {
    const questions = [
      question(1),
      question(2, { title: 'What is 2 + 2?' }),
      question(3, { title: 'Using your answer to the previous question, double it.' }),
      question(4),
      question(5)
    ];

    for (let seed = 1; seed <= 30; seed++) {
      const order = ids(presentExercise({ questions }, { ...ON, random: mulberry32(seed) }).exercise.questions ?? []);

      expect(order[order.indexOf(2) + 1]).toBe(3);
    }
  });

  it('keeps a referential first question of a section in first place', () => {
    const questions = [question(1, { title: 'Look at the diagram above.' }), question(2), question(3), question(4)];

    for (let seed = 1; seed <= 20; seed++) {
      const order = ids(presentExercise({ questions }, { ...ON, random: mulberry32(seed) }).exercise.questions ?? []);

      expect(order[0]).toBe(1);
    }
  });

  it('shuffles safe single and multiple choice options and records them', () => {
    const questions = [radio(1, ['Paris', 'Lyon', 'Marseille', 'Nice', 'Lille', 'Brest'])];

    const { exercise: presented, presentedOrder } = presentExercise(
      { questions },
      { randomizeQuestionOrder: false, randomizeOptionOrder: true, random: mulberry32(3) }
    );
    const optionIds = ids(presented.questions?.[0].options ?? []);

    expect(optionIds.sort((a, b) => a - b)).toEqual([100, 101, 102, 103, 104, 105]);
    expect(presentedOrder?.options['1']).toEqual(ids(presented.questions?.[0].options ?? []));
    expect(presentedOrder?.options['1']).not.toEqual([100, 101, 102, 103, 104, 105]);
  });

  it('leaves options alone when the option switch is off', () => {
    const questions = [radio(1, ['Paris', 'Lyon', 'Marseille', 'Nice'])];

    const { exercise: presented, presentedOrder } = presentExercise(
      { questions },
      { randomizeQuestionOrder: true, randomizeOptionOrder: false, random: mulberry32(3) }
    );

    expect(ids(presented.questions?.[0].options ?? [])).toEqual([100, 101, 102, 103]);
    expect(presentedOrder?.options).toEqual({});
  });

  it.each([
    ['all of the above', ['Red', 'Blue', 'Green', 'All of the above']],
    ['none of the above', ['Red', 'Blue', 'None of the above', 'Green']],
    ['both of the above', ['Red', 'Blue', 'Both of the above']],
    ['both A and B', ['Red', 'Blue', 'Both A and B', 'Green']],
    ['localized position references', ['Roma', 'Milano', 'Tutte le precedenti']],
    ['numeric ranges', ['0-10', '11-20', '21-30', '31-40']]
  ])('does not shuffle options with %s', (_, labels) => {
    const questions = [radio(1, labels)];

    for (let seed = 1; seed <= 10; seed++) {
      const { exercise: presented } = presentExercise({ questions }, { ...ON, random: mulberry32(seed) });

      expect(ids(presented.questions?.[0].options ?? [])).toEqual(labels.map((_, index) => 100 + index));
    }
  });

  it('never shuffles true/false, star or thumbs options', () => {
    const questions = [
      question(1, {
        questionTypeId: QUESTION_TYPE_IDS.TRUE_FALSE,
        options: [
          { id: 10, label: 'True', isCorrect: true },
          { id: 11, label: 'False', isCorrect: false }
        ]
      }),
      question(2, {
        questionTypeId: QUESTION_TYPE_IDS.THUMBS,
        options: [
          { id: 20, label: 'Yes', isCorrect: false },
          { id: 21, label: 'No', isCorrect: false }
        ]
      })
    ];

    for (let seed = 1; seed <= 10; seed++) {
      const presented = presentExercise({ questions }, { ...ON, random: mulberry32(seed) }).exercise.questions ?? [];
      const byId = new Map(presented.map((item) => [item.id, item]));

      expect(ids(byId.get(1)?.options ?? [])).toEqual([10, 11]);
      expect(ids(byId.get(2)?.options ?? [])).toEqual([20, 21]);
    }
  });

  it('always starts an ordering question scrambled, even with both switches off', () => {
    const ordering = question(1, {
      questionTypeId: QUESTION_TYPE_IDS.ORDERING,
      options: [
        { id: 10, label: 'First', isCorrect: false },
        { id: 11, label: 'Second', isCorrect: false },
        { id: 12, label: 'Third', isCorrect: false }
      ],
      settings: { items: ['First', 'Second', 'Third'] }
    });

    for (let seed = 1; seed <= 50; seed++) {
      const { exercise: presented, presentedOrder } = presentExercise(
        { questions: [ordering] },
        { ...OFF, random: mulberry32(seed) }
      );
      const presentedQuestion = presented.questions?.[0];

      expect(ids(presentedQuestion?.options ?? [])).not.toEqual([10, 11, 12]);
      expect(presentedQuestion?.settings?.items).toEqual(presentedQuestion?.options?.map((option) => option.label));
      expect(presentedOrder).toBeNull();
    }
  });

  it('never starts an ordering question in the correct sequence, even when its options arrive scrambled', () => {
    const ordering = question(1, {
      questionTypeId: QUESTION_TYPE_IDS.ORDERING,
      options: [
        { id: 10, label: 'Second', isCorrect: false },
        { id: 11, label: 'First', isCorrect: false }
      ],
      settings: { items: ['First', 'Second'] }
    });

    for (let seed = 1; seed <= 50; seed++) {
      const presentedQuestion = presentExercise({ questions: [ordering] }, { ...OFF, random: mulberry32(seed) })
        .exercise.questions?.[0];

      expect(ids(presentedQuestion?.options ?? [])).not.toEqual([11, 10]);
      expect(presentedQuestion?.settings?.items).toEqual(['Second', 'First']);
    }
  });

  it('scrambles ordering items when the question has no options', () => {
    const ordering = question(1, {
      questionTypeId: QUESTION_TYPE_IDS.ORDERING,
      settings: { items: ['a', 'b'] }
    });

    const presented = presentExercise({ questions: [ordering] }, { ...OFF, random: mulberry32(1) }).exercise;

    expect(presented.questions?.[0].settings?.items).toEqual(['b', 'a']);
  });

  it('strips every answer key field from the student copy', () => {
    const questions = [
      radio(1, ['A', 'B', 'C']),
      question(2, {
        questionTypeId: QUESTION_TYPE_IDS.CHECKBOX,
        options: [
          { id: 20, label: 'x', isCorrect: true },
          { id: 21, label: 'y', isCorrect: true }
        ]
      }),
      question(3, {
        questionTypeId: QUESTION_TYPE_IDS.TRUE_FALSE,
        settings: { correctValue: false },
        options: [
          { id: 30, label: 'True', isCorrect: false },
          { id: 31, label: 'False', isCorrect: true }
        ]
      }),
      question(4, { questionTypeId: QUESTION_TYPE_IDS.NUMERIC, settings: { correctValue: 42, tolerance: 1 } }),
      question(5, { questionTypeId: QUESTION_TYPE_IDS.SHORT_ANSWER, settings: { acceptedAnswers: 'photosynthesis' } }),
      question(6, { questionTypeId: QUESTION_TYPE_IDS.FILL_BLANK, settings: { acceptedAnswers: 'Paris' } }),
      question(7, { questionTypeId: QUESTION_TYPE_IDS.STAR, settings: { correctValue: 4, maxStars: 5 } }),
      question(8, {
        questionTypeId: QUESTION_TYPE_IDS.WORD_BANK,
        settings: { template: 'The ___ sat on the ___', correctAnswers: ['cat', 'mat'], distractors: ['dog', ''] }
      }),
      question(9, { questionTypeId: QUESTION_TYPE_IDS.MATCHING, settings: { pairs: [{ left: 'a', right: 'b' }] } }),
      question(10, { questionTypeId: QUESTION_TYPE_IDS.HOTSPOT, settings: { hotspots: [{ x: 1, y: 2 }] } })
    ];

    const presented = presentExercise({ questions }, { ...ON, random: mulberry32(5) }).exercise.questions ?? [];
    const serialized = JSON.stringify(presented);

    expect(presented.flatMap((item) => item.options ?? []).every((option) => option.isCorrect === false)).toBe(true);
    for (const field of [
      'correctValue',
      'tolerance',
      'acceptedAnswers',
      'correctAnswers',
      'distractors',
      'pairs',
      'hotspots'
    ]) {
      expect(serialized).not.toContain(`"${field}"`);
    }

    const star = presented.find((item) => item.id === 7);
    expect(star?.settings).toEqual({ maxStars: 5 });

    const wordBank = presented.find((item) => item.id === 8);
    expect(wordBank?.settings?.template).toBe('The ___ sat on the ___');
    expect([...((wordBank?.settings?.bank as string[]) ?? [])].sort()).toEqual(['cat', 'dog', 'mat']);
  });
});

describe('isQuestionReferential', () => {
  it.each([
    'Using your answer to the previous question, explain why.',
    'Refer to the passage above.',
    'Compare with Question 3.',
    'Explain your answer to the <b>preceding question</b>.'
  ])('flags "%s"', (title) => {
    expect(isQuestionReferential(title)).toBe(true);
  });

  it.each(['What is the capital of France?', 'Select every prime number below 10.'])('ignores "%s"', (title) => {
    expect(isQuestionReferential(title)).toBe(false);
  });
});

describe('answer key', () => {
  const ordering = question(3, {
    questionTypeId: QUESTION_TYPE_IDS.ORDERING,
    options: [
      { id: 30, label: 'One', isCorrect: false },
      { id: 31, label: 'Two', isCorrect: false },
      { id: 32, label: 'Three', isCorrect: false }
    ],
    settings: { items: ['One', 'Two', 'Three'] }
  });
  const written = [
    radio(1, ['A', 'B', 'C'], 2),
    question(2, { questionTypeId: QUESTION_TYPE_IDS.NUMERIC, settings: { correctValue: 7, tolerance: 0.5 } }),
    ordering,
    question(4, {
      questionTypeId: QUESTION_TYPE_IDS.WORD_BANK,
      settings: { template: '___', correctAnswers: ['cat'], distractors: ['dog'] }
    })
  ];

  it('puts the stripped key back for the results screen', () => {
    const studentCopy =
      presentExercise({ questions: written }, { ...ON, random: mulberry32(9) }).exercise.questions ?? [];

    const restored = applyExerciseAnswerKey(studentCopy, extractExerciseAnswerKey(written));
    const byId = new Map(restored.map((item) => [item.id, item]));

    expect(byId.get(1)?.options?.find((option) => option.isCorrect)?.id).toBe(102);
    expect(byId.get(2)?.settings).toEqual({ correctValue: 7, tolerance: 0.5 });
    expect(ids(byId.get(3)?.options ?? [])).toEqual([30, 31, 32]);
    expect(byId.get(3)?.settings?.items).toEqual(['One', 'Two', 'Three']);
    expect(byId.get(4)?.settings).toEqual({ template: '___', correctAnswers: ['cat'], distractors: ['dog'] });
  });

  it('shows an attempt in the order it was taken on a copy shuffled for another attempt', () => {
    const attemptOrder = { questions: [4, 3, 2, 1], options: {} };
    const freshCopy = written.map((item) =>
      item.id === 1
        ? { ...item, options: [...(item.options ?? [])].reverse().map((option) => ({ ...option, isCorrect: false })) }
        : item
    );

    const withKey = applyExerciseAnswerKey(freshCopy, extractExerciseAnswerKey(written));
    const asTaken = applyPresentedOrder(withKey, attemptOrder);

    expect(ids(asTaken)).toEqual([4, 3, 2, 1]);
    expect(ids(asTaken.find((item) => item.id === 1)?.options ?? [])).toEqual([100, 101, 102]);
    expect(
      ids(applyPresentedOrder(withKey, { questions: [1], options: { '1': [102, 100, 101] } })[0].options ?? [])
    ).toEqual([102, 100, 101]);
  });

  it('returns the questions unchanged without a key', () => {
    expect(applyExerciseAnswerKey(written, null)).toEqual(written);
  });
});
