import { describe, expect, it } from 'vitest';
import { QUESTION_TYPE_KEY, scoreAnswerForQuestion, type ExerciseQuestionModel } from '../src';

function buildFillBlankQuestion(title: string, acceptedAnswers: string): ExerciseQuestionModel {
  return {
    id: 1,
    title,
    questionType: QUESTION_TYPE_KEY.FILL_BLANK,
    points: 4,
    settings: { acceptedAnswers }
  };
}

function fillBlankAnswer(...values: string[]) {
  return { type: 'FILL_BLANK' as const, values };
}

describe('fill-in-the-blank scoring', () => {
  describe('single blank with several accepted alternatives', () => {
    const question = buildFillBlankQuestion(
      'Nothing above grade ____ should carry a strategic decision on its own.',
      'B, b, Grade B, grade B'
    );

    it('gives full points for any accepted alternative', () => {
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('B'))).toBe(4);
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('b'))).toBe(4);
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('Grade B'))).toBe(4);
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('  grade b  '))).toBe(4);
    });

    it('gives zero for an answer outside the alternatives', () => {
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('C'))).toBe(0);
      expect(scoreAnswerForQuestion(question, fillBlankAnswer(''))).toBe(0);
    });

    it('gives no partial credit when extra values are typed', () => {
      const feline = buildFillBlankQuestion('A ____ purrs.', 'cat, feline');

      expect(scoreAnswerForQuestion(feline, fillBlankAnswer('cat', 'dog'))).toBe(0);
    });
  });

  it('accepts a single multi-word answer', () => {
    const question = buildFillBlankQuestion('Stop training every customer ____.', 'one by one');

    expect(scoreAnswerForQuestion(question, fillBlankAnswer('one by one'))).toBe(4);
    expect(scoreAnswerForQuestion(question, fillBlankAnswer('all at once'))).toBe(0);
  });

  describe('multiple blanks', () => {
    const question = buildFillBlankQuestion('The ____ sat on the ____.', 'cat, mat');

    it('scores each blank by position', () => {
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('cat', 'mat'))).toBe(4);
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('cat', 'rug'))).toBe(2);
      expect(scoreAnswerForQuestion(question, fillBlankAnswer('mat', 'cat'))).toBe(0);
    });
  });

  it('keeps positional scoring when the title has no blank marker', () => {
    const question = buildFillBlankQuestion('Name the two primary colours', 'red, blue');

    expect(scoreAnswerForQuestion(question, fillBlankAnswer('red', 'blue'))).toBe(4);
    expect(scoreAnswerForQuestion(question, fillBlankAnswer('red'))).toBe(2);
    expect(scoreAnswerForQuestion(question, fillBlankAnswer('blue'))).toBe(0);
  });
});
