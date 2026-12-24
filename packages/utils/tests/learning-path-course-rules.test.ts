import { describe, expect, it } from 'vitest';

import {
  computePathCourseDueAt,
  getPathCourseDueState,
  isPathCourseRequirementMet,
  nextPathCourseReminder,
  reminderBaselineKind,
  resolvePathCourseRequirement,
  resolveRequiredPassThreshold,
  sequentialUnlockStates,
  type TPathCourseRequirementFacts,
  type TPathReminderSettings
} from '../src/functions/learning-path-course-rules';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const noProgress: TPathCourseRequirementFacts = {
  isCourseComplete: false,
  progressPercent: 0,
  requiredExercisePassed: false,
  opened: false
};

describe('isPathCourseRequirementMet', () => {
  it('uses recorded course completion by default', () => {
    expect(isPathCourseRequirementMet({ kind: 'course_completion' }, noProgress)).toBe(false);
    expect(isPathCourseRequirementMet({ kind: 'course_completion' }, { ...noProgress, isCourseComplete: true })).toBe(
      true
    );
  });

  it('meets a progress requirement at the threshold, not below', () => {
    const requirement = { kind: 'progress' as const, minProgressPercent: 60 };

    expect(isPathCourseRequirementMet(requirement, { ...noProgress, progressPercent: 59 })).toBe(false);
    expect(isPathCourseRequirementMet(requirement, { ...noProgress, progressPercent: 60 })).toBe(true);
  });

  it('needs both parts for progress and exercise', () => {
    const requirement = { kind: 'progress_and_exercise' as const, minProgressPercent: 50, exerciseId: 'ex' };

    expect(isPathCourseRequirementMet(requirement, { ...noProgress, progressPercent: 80 })).toBe(false);
    expect(isPathCourseRequirementMet(requirement, { ...noProgress, requiredExercisePassed: true })).toBe(false);
    expect(
      isPathCourseRequirementMet(requirement, { ...noProgress, progressPercent: 80, requiredExercisePassed: true })
    ).toBe(true);
  });

  it('counts a no-requirement course once opened', () => {
    expect(isPathCourseRequirementMet({ kind: 'none' }, noProgress)).toBe(false);
    expect(isPathCourseRequirementMet({ kind: 'none' }, { ...noProgress, opened: true })).toBe(true);
  });
});

describe('resolvePathCourseRequirement', () => {
  it('falls back to course completion when the required exercise is gone', () => {
    expect(resolvePathCourseRequirement({ kind: 'exercise', exerciseId: 'gone' }, false)).toEqual({
      requirement: { kind: 'course_completion' },
      needsAttention: true
    });
  });

  it('keeps requirements that need no exercise', () => {
    expect(resolvePathCourseRequirement({ kind: 'progress', minProgressPercent: 40 }, false)).toEqual({
      requirement: { kind: 'progress', minProgressPercent: 40 },
      needsAttention: false
    });
  });

  it('prefers the path pass mark over the exercise pass mark', () => {
    expect(resolveRequiredPassThreshold({ kind: 'exercise', passThreshold: 70 }, 90)).toBe(70);
    expect(resolveRequiredPassThreshold({ kind: 'exercise' }, 90)).toBe(90);
    expect(resolveRequiredPassThreshold({ kind: 'exercise' }, null)).toBe(100);
  });
});

describe('sequentialUnlockStates', () => {
  it('opens a slot once every slot before it is met', () => {
    expect(sequentialUnlockStates([true, false, false], true)).toEqual([true, true, false]);
    expect(sequentialUnlockStates([false, true, true], true)).toEqual([true, false, false]);
  });

  it('opens everything without sequential unlock', () => {
    expect(sequentialUnlockStates([false, false], false)).toEqual([true, true]);
  });
});

describe('computePathCourseDueAt', () => {
  const activeSince = '2026-01-01T00:00:00.000Z';

  it('gives learners who joined a week apart due dates a week apart', () => {
    const settings = { dueKind: 'relative_to_enrolment' as const, dueDate: null, dueDays: 30, activeSince };

    const first = computePathCourseDueAt(settings, { enrolledAt: '2026-02-01T00:00:00.000Z', unlockedAt: null });
    const second = computePathCourseDueAt(settings, { enrolledAt: '2026-02-08T00:00:00.000Z', unlockedAt: null });

    expect(first).toBe('2026-03-03T00:00:00.000Z');
    expect(new Date(second!).getTime() - new Date(first!).getTime()).toBe(7 * DAY_MS);
  });

  it('never starts a relative due date before the slot became available', () => {
    const settings = {
      dueKind: 'relative_to_enrolment' as const,
      dueDate: null,
      dueDays: 10,
      activeSince: '2026-05-01T00:00:00.000Z'
    };

    expect(computePathCourseDueAt(settings, { enrolledAt: '2025-01-01T00:00:00.000Z', unlockedAt: null })).toBe(
      '2026-05-11T00:00:00.000Z'
    );
  });

  it('has no unlock-relative due date while locked', () => {
    const settings = { dueKind: 'relative_to_unlock' as const, dueDate: null, dueDays: 5, activeSince };

    expect(computePathCourseDueAt(settings, { enrolledAt: activeSince, unlockedAt: null })).toBeNull();
    expect(computePathCourseDueAt(settings, { enrolledAt: activeSince, unlockedAt: '2026-03-01T00:00:00.000Z' })).toBe(
      '2026-03-06T00:00:00.000Z'
    );
  });

  it('uses the calendar date for absolute due dates', () => {
    expect(
      computePathCourseDueAt(
        { dueKind: 'absolute', dueDate: '2026-06-30T17:00:00.000Z', dueDays: null, activeSince },
        { enrolledAt: activeSince, unlockedAt: null }
      )
    ).toBe('2026-06-30T17:00:00.000Z');
  });
});

describe('getPathCourseDueState', () => {
  const now = new Date('2026-03-10T12:00:00.000Z');

  it('counts down in hours inside the last day', () => {
    const dueAt = new Date(now.getTime() + 5 * HOUR_MS).toISOString();

    expect(getPathCourseDueState(dueAt, false, now)).toEqual({ state: 'due_soon', dueAt, hoursRemaining: 5 });
  });

  it('reports hours overdue under a day and days after', () => {
    const hoursLate = new Date(now.getTime() - 3 * HOUR_MS).toISOString();
    const daysLate = new Date(now.getTime() - 3 * DAY_MS - HOUR_MS).toISOString();

    expect(getPathCourseDueState(hoursLate, false, now)).toMatchObject({
      state: 'overdue',
      daysOverdue: 0,
      hoursOverdue: 3
    });
    expect(getPathCourseDueState(daysLate, false, now)).toMatchObject({ state: 'overdue', daysOverdue: 3 });
  });

  it('never shows a met course as due', () => {
    expect(getPathCourseDueState('2020-01-01T00:00:00.000Z', true, now)).toEqual({ state: 'met' });
  });
});

describe('nextPathCourseReminder', () => {
  const settings: TPathReminderSettings = {
    reminderDaysBefore: [7, 1],
    overdueReminderEveryDays: 7,
    overdueReminderLimit: 2
  };
  const dueAt = '2026-03-20T00:00:00.000Z';
  const fresh = { dueAt, lastReminderKind: null, lastReminderSentAt: null, overdueReminderCount: 0 };

  it('sends each due-soon reminder once', () => {
    const sixDaysBefore = new Date(new Date(dueAt).getTime() - 6 * DAY_MS);

    expect(nextPathCourseReminder(fresh, settings, sixDaysBefore)).toEqual({ kind: 'due_soon', daysBefore: 7 });
    expect(nextPathCourseReminder({ ...fresh, lastReminderKind: 'due_soon:7' }, settings, sixDaysBefore)).toBeNull();
  });

  it('sends the one-day reminder after the seven-day one', () => {
    const twelveHoursBefore = new Date(new Date(dueAt).getTime() - 12 * HOUR_MS);

    expect(nextPathCourseReminder({ ...fresh, lastReminderKind: 'due_soon:7' }, settings, twelveHoursBefore)).toEqual({
      kind: 'due_soon',
      daysBefore: 1
    });
  });

  it('waits a day after the due date, then repeats overdue reminders up to the limit', () => {
    const dueMs = new Date(dueAt).getTime();

    expect(nextPathCourseReminder(fresh, settings, new Date(dueMs + 2 * HOUR_MS))).toBeNull();
    expect(nextPathCourseReminder(fresh, settings, new Date(dueMs + DAY_MS))).toEqual({ kind: 'overdue' });

    const afterFirst = {
      ...fresh,
      lastReminderKind: 'overdue',
      lastReminderSentAt: new Date(dueMs + DAY_MS).toISOString(),
      overdueReminderCount: 1
    };

    expect(nextPathCourseReminder(afterFirst, settings, new Date(dueMs + 3 * DAY_MS))).toBeNull();
    expect(nextPathCourseReminder(afterFirst, settings, new Date(dueMs + 8 * DAY_MS))).toEqual({ kind: 'overdue' });
    expect(
      nextPathCourseReminder({ ...afterFirst, overdueReminderCount: 2 }, settings, new Date(dueMs + 30 * DAY_MS))
    ).toBeNull();
  });

  it('suppresses thresholds already reached when a due date is set', () => {
    const now = new Date(new Date(dueAt).getTime() - 2 * DAY_MS);
    const baseline = reminderBaselineKind(dueAt, settings.reminderDaysBefore, now);

    expect(baseline).toBe('due_soon:7');
    expect(nextPathCourseReminder({ ...fresh, lastReminderKind: baseline }, settings, now)).toBeNull();
    expect(reminderBaselineKind(dueAt, settings.reminderDaysBefore, new Date('2026-04-01T00:00:00.000Z'))).toBe(
      'overdue'
    );
  });
});
