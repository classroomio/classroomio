import { describe, expect, it } from 'vitest';

import { getOriginalityReportPath, resolveReportReturnPath } from './routes';

describe('getOriginalityReportPath', () => {
  it('adds the exercise and return path when given', () => {
    const path = getOriginalityReportPath('course-1', 'sub-1', {
      exerciseId: 'ex-1',
      returnTo: '/courses/course-1/submissions?x=1'
    });

    expect(path).toBe(
      '/courses/course-1/submissions/sub-1/originality?exercise=ex-1&returnTo=%2Fcourses%2Fcourse-1%2Fsubmissions%3Fx%3D1'
    );
  });

  it('has no query without options', () => {
    expect(getOriginalityReportPath('course-1', 'sub-1')).toBe('/courses/course-1/submissions/sub-1/originality');
  });
});

describe('resolveReportReturnPath', () => {
  it('keeps a path inside the course', () => {
    expect(resolveReportReturnPath('course-1', '/courses/course-1/exercises/ex-1')).toBe(
      '/courses/course-1/exercises/ex-1'
    );
  });

  it('falls back to the board for other courses, external and empty paths', () => {
    expect(resolveReportReturnPath('course-1', '/courses/course-2/submissions')).toBe('/courses/course-1/submissions');
    expect(resolveReportReturnPath('course-1', 'https://evil.example/courses/course-1/')).toBe(
      '/courses/course-1/submissions'
    );
    expect(resolveReportReturnPath('course-1', null)).toBe('/courses/course-1/submissions');
  });
});
