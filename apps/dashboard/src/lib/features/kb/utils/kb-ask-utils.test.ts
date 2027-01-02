import { describe, expect, it } from 'vitest';
import { canAskKb, isKbAskQuestion, splitKbAskAnswer } from './kb-ask-utils';

describe('isKbAskQuestion', () => {
  it.each([
    ['refunds?', true],
    ['How do refunds work', true],
    ['why', true],
    ['refund policy details', true],
    ['refund policy', false],
    ['onboarding', false],
    ['   ', false],
    ['showcase', false],
    ['?', false],
    [`what ${'x'.repeat(300)}?`, false]
  ])('%s -> %s', (query, expected) => {
    expect(isKbAskQuestion(query)).toBe(expected);
  });
});

describe('canAskKb', () => {
  it('accepts 2 to 300 characters', () => {
    expect(canAskKb('a')).toBe(false);
    expect(canAskKb('ab')).toBe(true);
    expect(canAskKb('x'.repeat(300))).toBe(true);
    expect(canAskKb('x'.repeat(301))).toBe(false);
  });
});

describe('splitKbAskAnswer', () => {
  it('splits text around citation markers', () => {
    expect(splitKbAskAnswer('Claim [1]. Other [2].', 2)).toEqual([
      { kind: 'text', text: 'Claim ' },
      { kind: 'cite', number: 1 },
      { kind: 'text', text: '. Other ' },
      { kind: 'cite', number: 2 },
      { kind: 'text', text: '.' }
    ]);
  });

  it('leaves markers that match no source as text', () => {
    expect(splitKbAskAnswer('See [3].', 1)).toEqual([{ kind: 'text', text: 'See [3].' }]);
  });
});
