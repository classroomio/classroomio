import { describe, expect, it, vi } from 'vitest';

vi.mock('$features/ui/hero-video/utils', () => ({ previewLandingHeroVideo: () => undefined }));

import { buildDraftLearningPathDetail } from './landing-preview';
import type { LearningPathDetail } from './types';

type PathCourse = LearningPathDetail['courses'][number];

function pathCourse(courseId: string, title: string, isPublished: boolean): PathCourse {
  return {
    courseId,
    title,
    isPublished,
    description: '',
    lessonsCount: 2,
    exercisesCount: 1,
    coverImage: null,
    cost: 0,
    currency: 'USD',
    metadata: null
  } as unknown as PathCourse;
}

function pathWithCourses(courses: PathCourse[]): LearningPathDetail {
  return {
    id: 'path-1',
    publicId: 'P1234567',
    slug: 'data-foundations',
    name: 'Data Foundations',
    description: 'Path description',
    coverImage: null,
    certificate: null,
    totalStudents: 0,
    courses
  } as unknown as LearningPathDetail;
}

describe('buildDraftLearningPathDetail', () => {
  it('previews only the published courses, as the live landing page lists them', () => {
    const path = pathWithCourses([
      pathCourse('course-1', 'Spreadsheet Basics', true),
      pathCourse('course-2', 'Draft SQL', false),
      pathCourse('course-3', 'Dashboards 101', true)
    ]);

    const detail = buildDraftLearningPathDetail(path, {}, 0, 'USD');

    expect(detail.courseCount).toBe(2);
    expect(detail.series?.map((course) => course.title)).toEqual(['Spreadsheet Basics', 'Dashboards 101']);
  });
});
