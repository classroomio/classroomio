import { describe, expect, it } from 'vitest';

import { ZCreateLessonBlockToolInput, ZUpdateLessonBlockToolInput } from './tools/course-lessons';

const COURSE_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';
const LESSON_ID = '4f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e12';
const BLOCK_ID = '5f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e13';
const HTML = { name: 'quiz.html', html: '<!doctype html><p>Quiz</p>', immediateInteraction: true };

describe('HTML block tools', () => {
  it('pass immediate interaction through add_lesson_block', () => {
    const input = ZCreateLessonBlockToolInput.parse({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      block: { type: 'html', html: HTML }
    });

    expect(input.block).toMatchObject({ html: HTML });
  });

  it('pass immediate interaction through update_lesson_block', () => {
    const input = ZUpdateLessonBlockToolInput.parse({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      blockId: BLOCK_ID,
      expectedVersion: 1,
      html: HTML
    });

    expect(input.html).toEqual(HTML);
  });
});
