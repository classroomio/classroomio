import { describe, expect, it } from 'vitest';

import { applyPresentedOrder, getPresentedOrder, getSeenPositions } from './presented-order-utils';

const questions = [
  { id: 1, options: [{ id: 11 }, { id: 12 }, { id: 13 }] },
  { id: 2, options: [{ id: 21 }, { id: 22 }] },
  { id: 3 }
];

describe('getPresentedOrder', () => {
  it('returns null when the submission has no recorded order', () => {
    expect(getPresentedOrder({ id: 'a' })).toBeNull();
    expect(getPresentedOrder({ presentedOrder: { questions: [] } })).toBeNull();
    expect(getPresentedOrder(null)).toBeNull();
  });

  it('reads the recorded order', () => {
    expect(getPresentedOrder({ presentedOrder: { questions: [3, 1, 2] } })).toEqual({
      questions: [3, 1, 2],
      options: undefined
    });
  });
});

describe('applyPresentedOrder', () => {
  it('keeps authored order when there is no record', () => {
    expect(applyPresentedOrder(questions, null).map((question) => question.id)).toEqual([1, 2, 3]);
  });

  it('arranges questions and options as recorded', () => {
    const arranged = applyPresentedOrder(questions, { questions: [3, 1, 2], options: { '1': [13, 11, 12] } });

    expect(arranged.map((question) => question.id)).toEqual([3, 1, 2]);
    expect(arranged[1].options?.map((option) => option.id)).toEqual([13, 11, 12]);
  });

  it('appends questions added after the submission in authored order', () => {
    const arranged = applyPresentedOrder([...questions, { id: 4 }], { questions: [3, 2, 1] });

    expect(arranged.map((question) => question.id)).toEqual([3, 2, 1, 4]);
  });

  it('ignores recorded ids that no longer exist', () => {
    const arranged = applyPresentedOrder(questions, { questions: [9, 2, 1, 3] });

    expect(arranged.map((question) => question.id)).toEqual([2, 1, 3]);
  });
});

describe('getSeenPositions', () => {
  it('maps question ids to the position the student saw', () => {
    expect(getSeenPositions(questions, { questions: [3, 1, 2] })).toEqual({ '3': 1, '1': 2, '2': 3 });
  });

  it('returns an empty map without a record', () => {
    expect(getSeenPositions(questions, null)).toEqual({});
  });
});
