import { describe, expect, it } from 'vitest';

import {
  applyPresentedOrder,
  getSeenPositions,
  getSlotOrders,
  isShuffleSafe,
  normalizePresentedOrder,
  parsePresentedOrder,
  QUESTION_TYPE_IDS
} from '../src';

const questions = [
  {
    id: 1,
    order: 1,
    questionTypeId: QUESTION_TYPE_IDS.RADIO,
    options: [{ id: 11 }, { id: 12 }, { id: 13 }]
  },
  { id: 2, order: 2, questionTypeId: QUESTION_TYPE_IDS.CHECKBOX, options: [{ id: 21 }, { id: 22 }] },
  { id: 3, order: 3, questionTypeId: QUESTION_TYPE_IDS.ORDERING, options: [{ id: 31 }, { id: 32 }] }
];

describe('parsePresentedOrder', () => {
  it('returns null without a usable record', () => {
    expect(parsePresentedOrder(null)).toBeNull();
    expect(parsePresentedOrder({ questions: [] })).toBeNull();
    expect(parsePresentedOrder([3, 1])).toBeNull();
  });

  it('reads question and option ids, coercing numeric strings', () => {
    expect(parsePresentedOrder({ questions: ['3', 1, 'x'], options: { '1': [13, '11'], '2': 'bad' } })).toEqual({
      questions: [3, 1],
      options: { '1': [13, 11] }
    });
  });
});

describe('normalizePresentedOrder', () => {
  it('drops unknown and repeated ids and appends missing ones in written order', () => {
    expect(normalizePresentedOrder({ questions: [3, 99, 3, 1], options: {} }, questions)).toEqual({
      questions: [3, 1, 2],
      options: {}
    });
  });

  it('keeps option orders only for single and multiple choice questions', () => {
    const order = { questions: [2, 1, 3], options: { '1': [13, 77], '3': [32, 31], '42': [1] } };

    expect(normalizePresentedOrder(order, questions)).toEqual({
      questions: [2, 1, 3],
      options: { '1': [13, 11, 12] }
    });
  });

  it('moves section starts to match the ids that were kept', () => {
    const order = { questions: [99, 3, 98, 1, 2], options: {}, sectionOffsets: { a: 0, gone: 2, b: 3 } };

    expect(normalizePresentedOrder(order, questions)).toEqual({
      questions: [3, 1, 2],
      options: {},
      sectionOffsets: { a: 0, b: 1 }
    });
  });

  it('returns null when nothing in the record belongs to the exercise', () => {
    expect(normalizePresentedOrder({ questions: [98, 99], options: {} }, questions)).toBeNull();
    expect(normalizePresentedOrder(null, questions)).toBeNull();
  });
});

describe('applyPresentedOrder', () => {
  it('keeps the given order without a record', () => {
    expect(applyPresentedOrder(questions, null).map((question) => question.id)).toEqual([1, 2, 3]);
  });

  it('arranges questions and options as recorded and renumbers order by slot', () => {
    const arranged = applyPresentedOrder(questions, { questions: [3, 1, 2], options: { '1': [13, 11, 12] } });

    expect(arranged.map((question) => question.id)).toEqual([3, 1, 2]);
    expect(arranged.map((question) => question.order)).toEqual([1, 2, 3]);
    expect(arranged[1].options?.map((option) => option.id)).toEqual([13, 11, 12]);
  });

  it('appends questions added after the attempt and ignores ids that no longer exist', () => {
    const arranged = applyPresentedOrder([...questions, { id: 4, order: 4, questionTypeId: 3 }], {
      questions: [9, 2, 1],
      options: {}
    });

    expect(arranged.map((question) => question.id)).toEqual([2, 1, 3, 4]);
  });
});

describe('getSlotOrders', () => {
  it('reuses distinct order values in ascending order', () => {
    expect(
      getSlotOrders([
        { id: 1, order: 30 },
        { id: 2, order: 10 },
        { id: 3, order: 20 }
      ])
    ).toEqual([10, 20, 30]);
  });

  it('numbers 1 to n when an order is missing or repeated', () => {
    expect(
      getSlotOrders([
        { id: 1, order: null },
        { id: 2, order: 5 }
      ])
    ).toEqual([1, 2]);
    expect(
      getSlotOrders([
        { id: 1, order: 0 },
        { id: 2, order: 0 },
        { id: 3, order: 0 }
      ])
    ).toEqual([1, 2, 3]);
  });

  it('keeps a recorded arrangement through a sort by order when orders were all zero', () => {
    const unnumbered = [1, 2, 3].map((id) => ({ id, order: 0 }));

    const arranged = applyPresentedOrder(unnumbered, { questions: [3, 1, 2], options: {} });
    const resorted = [...arranged].sort((left, right) => (left.order ?? 0) - (right.order ?? 0));

    expect(resorted.map((item) => item.id)).toEqual([3, 1, 2]);
  });
});

describe('getSeenPositions', () => {
  it('maps question ids to the position the student saw', () => {
    expect(getSeenPositions(questions, { questions: [3, 1, 2], options: {} })).toEqual({ '3': 1, '1': 2, '2': 3 });
  });

  it('reports recorded positions and leaves out questions absent from the record', () => {
    expect(getSeenPositions(questions.slice(0, 2), { questions: [3, 2, 1], options: {} })).toEqual({ '2': 2, '1': 3 });
    expect(getSeenPositions([...questions, { id: 4, order: 4 }], { questions: [3, 2, 1], options: {} })).toEqual({
      '3': 1,
      '2': 2,
      '1': 3
    });
  });

  it('returns an empty map without a record', () => {
    expect(getSeenPositions(questions, null)).toEqual({});
  });
});

describe('isShuffleSafe', () => {
  it('allows ordinary option sets', () => {
    expect(isShuffleSafe({ options: [{ label: 'Paris' }, { label: 'Lyon' }] })).toBe(true);
  });

  it('refuses a single option, position-referential options and numeric ranges', () => {
    expect(isShuffleSafe({ options: [{ label: 'Only' }] })).toBe(false);
    expect(isShuffleSafe({ options: [{ label: 'Red' }, { label: 'All of these' }] })).toBe(false);
    expect(isShuffleSafe({ options: [{ label: '1 to 5' }, { label: '6 to 10' }] })).toBe(false);
  });

  it('refuses a lone "Both of the above" and localized position references', () => {
    expect(isShuffleSafe({ options: [{ label: 'Red' }, { label: 'Blue' }, { label: 'Both of the above' }] })).toBe(
      false
    );
    expect(isShuffleSafe({ options: [{ label: 'Roma' }, { label: 'Milano' }, { label: 'Tutte le precedenti' }] })).toBe(
      false
    );
    expect(isShuffleSafe({ options: [{ label: 'Paris' }, { label: 'Todas las anteriores' }] })).toBe(false);
  });

  it('refuses partially enumerated option sets', () => {
    expect(isShuffleSafe({ options: [{ label: '1. Roma' }, { label: '2. Milano' }, { label: 'Nessuna' }] })).toBe(
      false
    );
  });
});
