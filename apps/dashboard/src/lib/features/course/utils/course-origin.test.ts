import { describe, expect, it } from 'vitest';

import { getCourseOriginKind, getNextCourseOrigin } from './course-origin';
import type { CourseOrigin } from './types';

const appUrl = (path: string) => new URL(path, 'https://app.example.com');

describe('getCourseOriginKind', () => {
  it('treats admin learning path pages as a learning path origin', () => {
    expect(getCourseOriginKind('/paths/path-1')).toBe('learning-path');
    expect(getCourseOriginKind('/paths/path-1/people')).toBe('learning-path');
  });

  it('does not treat the learner path mirror as an origin', () => {
    expect(getCourseOriginKind('/paths/path-1/courses/course-1/lessons')).toBeNull();
    expect(getCourseOriginKind('/paths/path-1/courses')).toBeNull();
  });

  it('treats cohort pages as a cohort origin', () => {
    expect(getCourseOriginKind('/cohorts/cohort-1/courses')).toBe('cohort');
  });

  it('ignores other pages', () => {
    expect(getCourseOriginKind('/org/acme/courses')).toBeNull();
    expect(getCourseOriginKind('/courses/course-1')).toBeNull();
  });
});

describe('getNextCourseOrigin', () => {
  const pathOrigin: CourseOrigin = { courseId: 'course-1', kind: 'learning-path', href: '/paths/path-1' };

  it('records the learning path a course was opened from', () => {
    expect(getNextCourseOrigin('course-1', appUrl('/paths/path-1'), null)).toEqual(pathOrigin);
  });

  it('records the cohort page, keeping its query string', () => {
    expect(getNextCourseOrigin('course-1', appUrl('/cohorts/cohort-1/courses?view=list'), null)).toEqual({
      courseId: 'course-1',
      kind: 'cohort',
      href: '/cohorts/cohort-1/courses?view=list'
    });
  });

  it('keeps the origin while moving between pages of the same course', () => {
    expect(getNextCourseOrigin('course-1', appUrl('/courses/course-1/lessons'), pathOrigin)).toBe(pathOrigin);
  });

  it('keeps the origin across a full page reload', () => {
    expect(getNextCourseOrigin('course-1', null, pathOrigin)).toBe(pathOrigin);
  });

  it('forgets the origin when another course is opened from elsewhere', () => {
    expect(getNextCourseOrigin('course-2', appUrl('/courses/course-1/settings'), pathOrigin)).toBeNull();
  });

  it('forgets the origin when the course is opened from the course list', () => {
    expect(getNextCourseOrigin('course-1', appUrl('/org/acme/courses'), pathOrigin)).toBeNull();
  });

  it('does not reuse an origin recorded for another course', () => {
    expect(getNextCourseOrigin('course-2', null, pathOrigin)).toBeNull();
  });
});
