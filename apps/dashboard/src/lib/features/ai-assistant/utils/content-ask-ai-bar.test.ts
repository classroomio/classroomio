import { ContentType } from '@cio/utils/constants/content';
import { describe, expect, it } from 'vitest';

import type { Course, CourseContentItem } from '$features/course/utils/types';
import { getStudentContentLockReason } from './content-ask-ai-bar';

function courseWithLesson(overrides: Partial<CourseContentItem>): Course {
  const lesson = {
    id: 'lesson-1',
    type: ContentType.Lesson,
    title: 'Lesson 1',
    order: 1,
    isUnlocked: true,
    accessible: true,
    lockReason: null,
    ...overrides
  } as CourseContentItem;

  return { content: { grouped: false, sections: [], items: [lesson] } } as unknown as Course;
}

describe('getStudentContentLockReason', () => {
  it('reports a path lock ahead of a teacher hold or progression', () => {
    const course = courseWithLesson({ accessible: false, isUnlocked: false, lockReason: 'path_locked' });

    expect(getStudentContentLockReason(course, 'lesson-1', ContentType.Lesson)).toBe('path_locked');
  });

  it('reports a teacher hold and a progression lock as before', () => {
    const held = courseWithLesson({ isUnlocked: false, lockReason: 'teacher_locked', accessible: false });
    const blocked = courseWithLesson({ accessible: false, lockReason: 'progression_blocked' });

    expect(getStudentContentLockReason(held, 'lesson-1', ContentType.Lesson)).toBe('teacher_locked');
    expect(getStudentContentLockReason(blocked, 'lesson-1', ContentType.Lesson)).toBe('progression_locked');
  });

  it('reports nothing for an open item', () => {
    expect(getStudentContentLockReason(courseWithLesson({}), 'lesson-1', ContentType.Lesson)).toBeNull();
  });
});
