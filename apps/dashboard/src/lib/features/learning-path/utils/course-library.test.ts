import { describe, expect, it } from 'vitest';
import type { EnrolledCourse } from '$features/lms/utils/types';
import { toCourseLibraryItem } from './course-library';

function feedCourse(overrides: Partial<EnrolledCourse> = {}): EnrolledCourse {
  return {
    id: 'course-1',
    title: 'Excel basics',
    description: null,
    logo: '',
    type: 'SELF_PACED',
    lessonCount: 10,
    exerciseCount: 2,
    progressRate: 0,
    progress: 0,
    completedItems: 0,
    totalItems: 12,
    isComplete: false,
    lastProgressAt: null,
    ...overrides
  } as EnrolledCourse;
}

describe('toCourseLibraryItem', () => {
  it('maps an untouched feed course to a not-started card', () => {
    expect(toCourseLibraryItem(feedCourse())).toEqual({
      id: 'course-1',
      title: 'Excel basics',
      description: '',
      coverImage: undefined,
      status: 'NOT_STARTED',
      progressPercent: 0,
      progressRate: 0,
      partOfPath: null,
      href: '/courses/course-1/lessons?next=true',
      lessonCount: 10,
      exerciseCount: 2,
      courseType: 'SELF_PACED'
    });
  });

  it('uses the feed progress for a course in progress', () => {
    const item = toCourseLibraryItem(feedCourse({ progress: 42, progressRate: 4, logo: 'https://cdn.test/excel.png' }));

    expect(item).toMatchObject({
      status: 'IN_PROGRESS',
      progressPercent: 42,
      progressRate: 4,
      coverImage: 'https://cdn.test/excel.png'
    });
  });

  it('keeps a fully progressed course in progress, since the feed only lists unfinished courses', () => {
    expect(toCourseLibraryItem(feedCourse({ progress: 100 })).status).toBe('IN_PROGRESS');
  });
});
