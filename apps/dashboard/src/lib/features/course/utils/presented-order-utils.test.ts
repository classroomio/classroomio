import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/functions/translations', () => ({
  t: { get: (key: string, params?: { number?: number }) => `${key}:${params?.number}` }
}));

import {
  getAttemptResultsOrder,
  getSeenAsBadges,
  getSubmissionPresentedOrder,
  getWrittenQuestionNumbers,
  mergeAnswerKeys
} from './presented-order-utils';

const questions = [
  { id: 1, order: 1, exerciseSectionId: 'b' },
  { id: 2, order: 2, exerciseSectionId: 'a' },
  { id: 3, order: 3, exerciseSectionId: 'a' },
  { id: 4, order: 4, exerciseSectionId: null },
  { id: 5, order: 5, exerciseSectionId: 'a', deletedAt: '2026-12-01' }
];

describe('getSubmissionPresentedOrder', () => {
  it('returns null when the submission has no recorded order', () => {
    expect(getSubmissionPresentedOrder({})).toBeNull();
    expect(getSubmissionPresentedOrder({ presentedOrder: { questions: [] } })).toBeNull();
    expect(getSubmissionPresentedOrder(null)).toBeNull();
  });

  it('reads the recorded order', () => {
    expect(getSubmissionPresentedOrder({ presentedOrder: { questions: [3, 1], options: {} } })).toEqual({
      questions: [3, 1],
      options: {}
    });
  });
});

describe('getSeenAsBadges', () => {
  it('labels each question with the position the student saw it in, within its section', () => {
    expect(getSeenAsBadges(questions.slice(0, 3), { questions: [3, 1, 2], options: {} })).toEqual({
      '3': 'course.navItem.lessons.exercises.all_exercises.seen_as:1',
      '1': 'course.navItem.lessons.exercises.all_exercises.seen_as:1',
      '2': 'course.navItem.lessons.exercises.all_exercises.seen_as:3'
    });
  });

  it('keeps recorded positions across the exercise when it has no sections, leaving gaps for deleted questions', () => {
    const flatQuestions = [
      { id: 1, order: 1, exerciseSectionId: null },
      { id: 3, order: 3, exerciseSectionId: null }
    ];

    expect(getSeenAsBadges(flatQuestions, { questions: [1, 2, 3], options: {} })).toEqual({
      '1': 'course.navItem.lessons.exercises.all_exercises.seen_as:1',
      '3': 'course.navItem.lessons.exercises.all_exercises.seen_as:3'
    });
  });

  it('keeps recorded positions when the first seen in a section was deleted and offsets are recorded', () => {
    const sectionQuestions = [
      { id: 2, order: 2, exerciseSectionId: 'a' },
      { id: 3, order: 3, exerciseSectionId: 'a' }
    ];

    expect(getSeenAsBadges(sectionQuestions, { questions: [1, 2, 3], options: {}, sectionOffsets: { a: 0 } })).toEqual({
      '2': 'course.navItem.lessons.exercises.all_exercises.seen_as:2',
      '3': 'course.navItem.lessons.exercises.all_exercises.seen_as:3'
    });
  });

  it('keeps the position a question was seen in after it moves to another section', () => {
    const sectionQuestions = [
      { id: 3, order: 1, exerciseSectionId: 'b' },
      { id: 2, order: 2, exerciseSectionId: 'b' },
      { id: 4, order: 3, exerciseSectionId: 'b' }
    ];
    const order = { questions: [1, 2, 3, 4], options: {}, sectionOffsets: { a: 0, b: 2 } };

    expect(getSeenAsBadges(sectionQuestions, order)).toEqual({
      '2': 'course.navItem.lessons.exercises.all_exercises.seen_as:2',
      '3': 'course.navItem.lessons.exercises.all_exercises.seen_as:1',
      '4': 'course.navItem.lessons.exercises.all_exercises.seen_as:2'
    });
  });

  it('keeps recorded positions for unsectioned questions the editor groups under a generated section', () => {
    const groupedQuestions = [{ id: 4, order: 4, exerciseSectionId: 'generated-untitled-section' }];
    const order = { questions: [1, 2, 3, 4], options: {}, sectionOffsets: { a: 0, '': 2 } };

    expect(getSeenAsBadges(groupedQuestions, order)).toEqual({
      '4': 'course.navItem.lessons.exercises.all_exercises.seen_as:2'
    });
  });

  it('keeps section positions after every section was removed from the exercise', () => {
    const flatQuestions = [{ id: 4, order: 4, exerciseSectionId: null }];
    const order = { questions: [1, 2, 3, 4], options: {}, sectionOffsets: { a: 0, b: 2 } };

    expect(getSeenAsBadges(flatQuestions, order)).toEqual({
      '4': 'course.navItem.lessons.exercises.all_exercises.seen_as:2'
    });
  });

  it('numbers from the first remaining question when offsets are absent', () => {
    const sectionQuestions = [
      { id: 2, order: 2, exerciseSectionId: 'a' },
      { id: 3, order: 3, exerciseSectionId: 'a' }
    ];

    expect(getSeenAsBadges(sectionQuestions, { questions: [1, 2, 3], options: {} })).toEqual({
      '2': 'course.navItem.lessons.exercises.all_exercises.seen_as:1',
      '3': 'course.navItem.lessons.exercises.all_exercises.seen_as:2'
    });
  });

  it('gives no label to a question added after the attempt', () => {
    const flatQuestions = [
      { id: 1, order: 1, exerciseSectionId: null },
      { id: 4, order: 4, exerciseSectionId: null }
    ];

    expect(getSeenAsBadges(flatQuestions, { questions: [1, 2, 3], options: {} })).toEqual({
      '1': 'course.navItem.lessons.exercises.all_exercises.seen_as:1'
    });
  });

  it('returns no labels without a recorded order', () => {
    expect(getSeenAsBadges(questions, null)).toEqual({});
  });
});

describe('getAttemptResultsOrder', () => {
  const answerKey = {
    questions: [
      { questionId: 1, correctOptionIds: [], optionOrder: [], settings: {} },
      { questionId: 2, correctOptionIds: [], optionOrder: [], settings: {} }
    ]
  };

  it('uses the order recorded on the attempt', () => {
    expect(getAttemptResultsOrder({ presentedOrder: { questions: [2, 1], options: {} } }, answerKey)).toEqual({
      questions: [2, 1],
      options: {}
    });
  });

  it('falls back to the written order of the answer key for an attempt without a recorded order', () => {
    expect(getAttemptResultsOrder({ presentedOrder: null }, answerKey)).toEqual({ questions: [1, 2], options: {} });
  });

  it('returns null when neither is known', () => {
    expect(getAttemptResultsOrder(null, null)).toBeNull();
  });
});

describe('mergeAnswerKeys', () => {
  const entry = (questionId: number, correctOptionId: number) => ({
    questionId,
    correctOptionIds: [correctOptionId],
    optionOrder: [],
    settings: {}
  });

  it('keeps entries from earlier attempts that the latest attempt skipped', () => {
    const latestKey = { questions: [entry(1, 11)] };
    const earlierKey = { questions: [entry(1, 10), entry(2, 20)] };

    expect(mergeAnswerKeys(latestKey, earlierKey)).toEqual({ questions: [entry(1, 11), entry(2, 20)] });
  });

  it('keeps the written order of the latest key', () => {
    const latestKey = { questions: [entry(1, 10), entry(2, 20), entry(3, 30)] };
    const earlierKey = { questions: [entry(1, 10), entry(3, 30)] };

    expect(mergeAnswerKeys(latestKey, earlierKey)).toEqual(latestKey);
  });

  it('puts entries only the earlier key has back in their written place', () => {
    const latestKey = { questions: [entry(2, 20), entry(4, 40)] };
    const earlierKey = { questions: [entry(1, 10), entry(2, 20), entry(3, 30), entry(4, 40)] };

    expect(mergeAnswerKeys(latestKey, earlierKey)).toEqual(earlierKey);
  });

  it('returns the only known key, or null when neither is known', () => {
    const answerKey = { questions: [entry(1, 10)] };

    expect(mergeAnswerKeys(answerKey, null)).toBe(answerKey);
    expect(mergeAnswerKeys(null, answerKey)).toBe(answerKey);
    expect(mergeAnswerKeys(null, null)).toBeNull();
  });
});

describe('getWrittenQuestionNumbers', () => {
  it('numbers questions section by section, then the ones outside any section', () => {
    const numbers = getWrittenQuestionNumbers(questions, [
      { id: 'b', order: 2 },
      { id: 'a', order: 1 }
    ]);

    expect([...numbers.entries()]).toEqual([
      ['2', 1],
      ['3', 2],
      ['1', 3],
      ['4', 4]
    ]);
  });

  it('numbers by order in a flat exercise', () => {
    expect([...getWrittenQuestionNumbers(questions, []).values()]).toEqual([1, 2, 3, 4]);
  });
});
