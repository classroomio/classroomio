import { describe, expect, it } from 'vitest';

import {
  bestGradedAttempts,
  hasNewerForeignCheckpoint,
  isQuestionTimingEnabled,
  isSameCheckpoint,
  median,
  questionTimeLabel,
  summarizeQuestionTimes,
  type QuestionTimeSubmission
} from './question-time-utils';

const GRADED = 3;
const SUBMITTED = 1;
const UNGRADED = { statusId: SUBMITTED, gradingState: 'awaiting_manual' };

function attempt(
  studentId: string,
  times: Record<number, number | null>,
  overrides: Partial<QuestionTimeSubmission> = {}
): QuestionTimeSubmission {
  return {
    id: `${studentId}-${overrides.createdAt ?? 'a'}`,
    statusId: GRADED,
    gradingState: 'completed',
    total: 10,
    createdAt: '2026-12-01T10:00:00.000Z',
    groupmember: { profile: { id: studentId } },
    answers: Object.entries(times).map(([questionId, timeSpentSeconds]) => ({
      questionId: Number(questionId),
      timeSpentSeconds
    })),
    ...overrides
  };
}

describe('isQuestionTimingEnabled', () => {
  it('times questions shown one at a time', () => {
    expect(isQuestionTimingEnabled(false, 'one_question')).toBe(true);
    expect(isQuestionTimingEnabled(true, 'one_question')).toBe(true);
    expect(isQuestionTimingEnabled(false, 'all_questions')).toBe(true);
  });

  it('does not time sections that show every question at once', () => {
    expect(isQuestionTimingEnabled(true, 'all_questions')).toBe(false);
  });
});

function savedBy(ownerId: unknown, savedAt: unknown) {
  return { questionTimeCheckpointOwnerId: ownerId, questionTimeCheckpointSavedAt: savedAt };
}

describe('hasNewerForeignCheckpoint', () => {
  it('flags a checkpoint another instance saved after this one last wrote', () => {
    expect(hasNewerForeignCheckpoint(savedBy('other-tab', 200), 'this-tab', 100)).toBe(true);
  });

  it('allows writing over our own checkpoint and over an older foreign one', () => {
    expect(hasNewerForeignCheckpoint(savedBy('this-tab', 200), 'this-tab', 100)).toBe(false);
    expect(hasNewerForeignCheckpoint(savedBy('other-tab', 50), 'this-tab', 100)).toBe(false);
    expect(hasNewerForeignCheckpoint(savedBy('other-tab', 100), 'this-tab', 100)).toBe(false);
  });

  it('allows writing when the saved checkpoint has no owner or timestamp', () => {
    expect(hasNewerForeignCheckpoint(savedBy(undefined, undefined), 'this-tab', 0)).toBe(false);
    expect(hasNewerForeignCheckpoint(savedBy('other-tab', Number.NaN), 'this-tab', 0)).toBe(false);
    expect(hasNewerForeignCheckpoint(savedBy(42, 200), 'this-tab', 0)).toBe(false);
  });
});

describe('isSameCheckpoint', () => {
  it('needs both the owner and the save time to match', () => {
    expect(isSameCheckpoint(savedBy('tab-a', 200), savedBy('tab-a', 200))).toBe(true);
    expect(isSameCheckpoint(savedBy('tab-b', 200), savedBy('tab-a', 200))).toBe(false);
    expect(isSameCheckpoint(savedBy('tab-a', 201), savedBy('tab-a', 200))).toBe(false);
  });

  it('is false when either checkpoint is missing', () => {
    expect(isSameCheckpoint(null, savedBy('tab-a', 200))).toBe(false);
    expect(isSameCheckpoint(null, null)).toBe(false);
  });
});

describe('questionTimeLabel', () => {
  it('formats a recorded time compactly', () => {
    expect(questionTimeLabel(48)).toBe('48s');
    expect(questionTimeLabel(170)).toBe('2m 50s');
    expect(questionTimeLabel(45.5)).toBe('46s');
  });

  it('shows nothing when no time was recorded', () => {
    expect(questionTimeLabel(null)).toBeUndefined();
    expect(questionTimeLabel(undefined)).toBeUndefined();
    expect(questionTimeLabel(0)).toBeUndefined();
  });
});

describe('median', () => {
  it('takes the middle value, or the mean of the two middle values', () => {
    expect(median([9, 1, 5])).toBe(5);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('bestGradedAttempts', () => {
  it('keeps each student’s highest graded total, the latest on a tie, and skips ungraded attempts', () => {
    const lowScore = attempt('ana', {}, { id: 'ana-low', total: 4 });
    const highScore = attempt('ana', {}, { id: 'ana-high', total: 9 });
    const ungradedBetter = attempt('ana', {}, { id: 'ana-pending', total: 20, ...UNGRADED });
    const tieEarlier = attempt('ben', {}, { id: 'ben-early', createdAt: '2026-12-01T09:00:00.000Z' });
    const tieLater = attempt('ben', {}, { id: 'ben-late', createdAt: '2026-12-02T09:00:00.000Z' });

    const best = bestGradedAttempts([lowScore, highScore, ungradedBetter, tieEarlier, tieLater]);

    expect(best.map((submission) => submission.id).sort()).toEqual(['ana-high', 'ben-late']);
  });

  it('counts an attempt as graded when either its grading state or its status says so', () => {
    const autoGraded = attempt('ana', {}, { id: 'ana-auto', statusId: SUBMITTED, gradingState: 'completed' });
    const teacherGraded = attempt('ben', {}, { id: 'ben-manual', statusId: GRADED, gradingState: 'queued' });
    const pending = attempt('cy', {}, { id: 'cy-pending', ...UNGRADED });

    const best = bestGradedAttempts([autoGraded, teacherGraded, pending]);

    expect(best.map((submission) => submission.id).sort()).toEqual(['ana-auto', 'ben-manual']);
  });
});

describe('summarizeQuestionTimes', () => {
  it('reads the median from best graded attempts once five students have a time', () => {
    const submissions = [
      attempt('s1', { 1: 10, 2: 100 }),
      attempt('s2', { 1: 20, 2: null }),
      attempt('s3', { 1: 30, 2: 300 }),
      attempt('s4', { 1: 40 }),
      attempt('s5', { 1: 50, 2: 500 }),
      attempt('s1', { 1: 999 }, { id: 's1-worse', total: 2 })
    ];

    const summaries = summarizeQuestionTimes(submissions);

    expect(summaries.get('1')).toEqual({ timedCount: 5, medianSeconds: 30 });
    expect(summaries.get('2')).toEqual({ timedCount: 3, medianSeconds: null });
  });

  it('counts the timed students but gives no median below five', () => {
    const submissions = ['s1', 's2', 's3', 's4'].map((studentId) => attempt(studentId, { 1: 12 }));

    expect(summarizeQuestionTimes(submissions).get('1')).toEqual({ timedCount: 4, medianSeconds: null });
  });

  it('ignores ungraded attempts', () => {
    const submissions = ['s1', 's2', 's3', 's4', 's5'].map((studentId) => attempt(studentId, { 1: 12 }, UNGRADED));

    expect(summarizeQuestionTimes(submissions).size).toBe(0);
  });
});
