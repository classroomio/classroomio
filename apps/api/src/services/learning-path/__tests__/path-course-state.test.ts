import { describe, expect, it } from 'vitest';
import type { TCourseCompletionStats, TLearningPathCourseDetail } from '@cio/db/queries/learning-path';
import {
  isPathCourseDone,
  isPathCourseUnlocked,
  orderUnlockStates,
  toPathCourseState
} from '@cio/core/services/learning-path/path-course-state';

const pathCourse = { id: 'pc-1', courseId: 'course-1', order: 1 } as TLearningPathCourseDetail;

function stats(input: { total: number; completed: number; isRecordedComplete?: boolean }): TCourseCompletionStats {
  const isRecordedComplete = input.isRecordedComplete ?? false;

  return {
    totalLessons: input.total,
    completedLessons: input.completed,
    totalExercises: 0,
    completedExercises: 0,
    totalActivities: 0,
    completedActivities: 0,
    isRecordedComplete,
    isComplete: isRecordedComplete || input.total === 0
  };
}

describe('orderUnlockStates', () => {
  it('opens every course when the path can be taken in any order', () => {
    expect(orderUnlockStates([false, false, false], false)).toEqual([true, true, true]);
  });

  it('opens courses up to and including the first one that does not clear the order', () => {
    expect(orderUnlockStates([true, false, true, false], true)).toEqual([true, true, false, false]);
  });

  it('lets a course that clears the order, such as an empty one, open the next', () => {
    expect(orderUnlockStates([true, true, false], true)).toEqual([true, true, true]);
  });
});

describe('isPathCourseUnlocked', () => {
  it('opens a course the order allows', () => {
    expect(isPathCourseUnlocked({ orderUnlocked: true, hasNonPathGrant: false, isRecordedComplete: false })).toBe(true);
  });

  it('opens a course held outside learning paths, or already completed, whatever the order', () => {
    expect(isPathCourseUnlocked({ orderUnlocked: false, hasNonPathGrant: true, isRecordedComplete: false })).toBe(true);
    expect(isPathCourseUnlocked({ orderUnlocked: false, hasNonPathGrant: false, isRecordedComplete: true })).toBe(true);
  });

  it('keeps every other course locked', () => {
    expect(isPathCourseUnlocked({ orderUnlocked: false, hasNonPathGrant: false, isRecordedComplete: false })).toBe(
      false
    );
  });
});

describe('isPathCourseDone', () => {
  it('counts a recorded completion', () => {
    expect(isPathCourseDone({ isRecordedComplete: true, hasNoRequiredItems: false, isUnlocked: false })).toBe(true);
  });

  it('counts an empty course only once the learner reaches it', () => {
    expect(isPathCourseDone({ isRecordedComplete: false, hasNoRequiredItems: true, isUnlocked: false })).toBe(false);
    expect(isPathCourseDone({ isRecordedComplete: false, hasNoRequiredItems: true, isUnlocked: true })).toBe(true);
  });

  it('never counts unfinished work as done', () => {
    expect(isPathCourseDone({ isRecordedComplete: false, hasNoRequiredItems: false, isUnlocked: true })).toBe(false);
  });
});

describe('toPathCourseState', () => {
  it('reports a locked empty course as locked at 0%', () => {
    expect(toPathCourseState(pathCourse, stats({ total: 0, completed: 0 }), false)).toMatchObject({
      isDone: false,
      progressPercent: 0,
      status: 'LOCKED'
    });
  });

  it('reports a reached empty course as completed at 100%', () => {
    expect(toPathCourseState(pathCourse, stats({ total: 0, completed: 0 }), true)).toMatchObject({
      isDone: true,
      progressPercent: 100,
      status: 'COMPLETED'
    });
  });

  it('reports live progress on a course with content', () => {
    expect(toPathCourseState(pathCourse, stats({ total: 4, completed: 1 }), true)).toMatchObject({
      isDone: false,
      progressPercent: 25,
      status: 'IN_PROGRESS'
    });
    expect(toPathCourseState(pathCourse, stats({ total: 4, completed: 0 }), true)).toMatchObject({
      status: 'NOT_STARTED'
    });
  });

  it('reports a recorded completion as completed even with live progress below 100%', () => {
    expect(
      toPathCourseState(pathCourse, stats({ total: 4, completed: 3, isRecordedComplete: true }), true)
    ).toMatchObject({ isDone: true, progressPercent: 75, status: 'COMPLETED' });
  });
});
