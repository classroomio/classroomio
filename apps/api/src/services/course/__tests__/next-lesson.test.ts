import { describe, expect, it } from 'vitest';

import { nextLessonsByCourse } from '../next-lesson';

describe('nextLessonsByCourse', () => {
  it('returns the first incomplete lesson with its position among all lessons', () => {
    const next = nextLessonsByCourse([
      { courseId: 'a', lessonId: 'a1', isComplete: true },
      { courseId: 'a', lessonId: 'a2', isComplete: true },
      { courseId: 'a', lessonId: 'a3', isComplete: false },
      { courseId: 'a', lessonId: 'a4', isComplete: false },
      { courseId: 'b', lessonId: 'b1', isComplete: false }
    ]);

    expect(next.get('a')).toEqual({ id: 'a3', position: 3 });
    expect(next.get('b')).toEqual({ id: 'b1', position: 1 });
  });

  it('skips completed lessons that come after an incomplete one', () => {
    const next = nextLessonsByCourse([
      { courseId: 'a', lessonId: 'a1', isComplete: true },
      { courseId: 'a', lessonId: 'a2', isComplete: false },
      { courseId: 'a', lessonId: 'a3', isComplete: true }
    ]);

    expect(next.get('a')).toEqual({ id: 'a2', position: 2 });
  });

  it('leaves out courses with every lesson complete', () => {
    const next = nextLessonsByCourse([{ courseId: 'a', lessonId: 'a1', isComplete: true }]);

    expect(next.has('a')).toBe(false);
  });
});
