import { describe, expect, it } from 'vitest';

import { clampQuestionTimeSeconds, QUESTION_TIME_MAX_SECONDS } from '../src/constants/question-time';

describe('clampQuestionTimeSeconds', () => {
  it('treats a missing, zero, negative or non-finite time as no time', () => {
    expect(clampQuestionTimeSeconds(undefined)).toBeNull();
    expect(clampQuestionTimeSeconds(null)).toBeNull();
    expect(clampQuestionTimeSeconds(0)).toBeNull();
    expect(clampQuestionTimeSeconds(-4)).toBeNull();
    expect(clampQuestionTimeSeconds(Number.NaN)).toBeNull();
    expect(clampQuestionTimeSeconds(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('keeps whole seconds inside the range', () => {
    expect(clampQuestionTimeSeconds(48)).toBe(48);
    expect(clampQuestionTimeSeconds(QUESTION_TIME_MAX_SECONDS)).toBe(QUESTION_TIME_MAX_SECONDS);
  });

  it('caps a time at one hour', () => {
    expect(clampQuestionTimeSeconds(QUESTION_TIME_MAX_SECONDS + 1)).toBe(QUESTION_TIME_MAX_SECONDS);
    expect(clampQuestionTimeSeconds(86_400)).toBe(QUESTION_TIME_MAX_SECONDS);
  });

  it('rounds a fraction and never stores a recorded time as zero', () => {
    expect(clampQuestionTimeSeconds(12.6)).toBe(13);
    expect(clampQuestionTimeSeconds(0.2)).toBe(1);
  });
});
