import { describe, expect, it } from 'vitest';

import { ZCreateLessonBlockToolInput, ZUpdateLessonBlockToolInput } from './tools/course-lessons';

const COURSE_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';
const LESSON_ID = '4f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e12';
const BLOCK_ID = '5f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e13';
const ACCORDION = {
  items: [
    { id: 'a', title: 'What is it?', body: 'A short answer.', image: { url: 'https://example.com/a.png' } },
    {
      id: 'b',
      title: 'How does it work?',
      body: '',
      video: { type: 'youtube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }
    }
  ]
};

describe('accordion block tools', () => {
  it('pass the items through add_lesson_block', () => {
    const input = ZCreateLessonBlockToolInput.parse({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      block: { type: 'accordion', accordion: ACCORDION }
    });

    expect(input.block).toMatchObject({ type: 'accordion', accordion: ACCORDION });
  });

  it('pass the items through update_lesson_block', () => {
    const input = ZUpdateLessonBlockToolInput.parse({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      blockId: BLOCK_ID,
      expectedVersion: 1,
      accordion: ACCORDION
    });

    expect(input.accordion).toEqual(ACCORDION);
  });
});
