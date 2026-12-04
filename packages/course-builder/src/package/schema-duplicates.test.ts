import { describe, expect, it } from 'vitest';

import { ZQuizQuestion } from './schema';

function single(options: Array<{ label: string; correct: boolean }>) {
  return {
    type: 'single',
    prompt: 'How often?',
    points: 1,
    options,
    supportBlockIds: ['b1'],
    bloom: 'remember'
  };
}

describe('ZQuizQuestion duplicate labels', () => {
  it('accepts distinct labels with one correct and two wrong options', () => {
    const parsed = ZQuizQuestion.safeParse(
      single([
        { label: 'Enable alerts', correct: true },
        { label: 'An hour', correct: false },
        { label: 'A day', correct: false }
      ])
    );

    expect(parsed.success).toBe(true);
  });

  it('rejects a label shared by the correct and a wrong option', () => {
    const parsed = ZQuizQuestion.safeParse(
      single([
        { label: 'Enable alerts', correct: true },
        { label: 'Enable alerts', correct: false },
        { label: 'An hour', correct: false }
      ])
    );

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.message.includes('its own label'))).toBe(true);
    }
  });

  it('rejects labels that differ only in whitespace', () => {
    const parsed = ZQuizQuestion.safeParse(
      single([
        { label: 'Enable alerts', correct: true },
        { label: 'Enable  alerts', correct: false },
        { label: 'An hour', correct: false }
      ])
    );

    expect(parsed.success).toBe(false);
  });

  it('rejects duplicate labels in multiple-answer questions', () => {
    const parsed = ZQuizQuestion.safeParse({
      type: 'multiple',
      prompt: 'Which hold?',
      points: 1,
      options: [
        { label: 'An hour', correct: true },
        { label: 'A day', correct: true },
        { label: 'A day', correct: false }
      ],
      supportBlockIds: ['b1'],
      bloom: 'remember'
    });

    expect(parsed.success).toBe(false);
  });

  it('rejects duplicate labels in true/false questions', () => {
    const parsed = ZQuizQuestion.safeParse({
      type: 'true-false',
      prompt: 'Meters report every 15 minutes.',
      points: 1,
      options: [
        { label: 'True', correct: true },
        { label: 'True', correct: false }
      ],
      answer: true,
      supportBlockIds: ['b1'],
      bloom: 'remember'
    });

    expect(parsed.success).toBe(false);
  });

  it('accepts a true/false question with distinct labels', () => {
    const parsed = ZQuizQuestion.safeParse({
      type: 'true-false',
      prompt: 'Meters report every 15 minutes.',
      points: 1,
      options: [
        { label: 'True', correct: true },
        { label: 'False', correct: false }
      ],
      answer: true,
      supportBlockIds: ['b1'],
      bloom: 'remember'
    });

    expect(parsed.success).toBe(true);
  });
});
