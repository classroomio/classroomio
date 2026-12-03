import { describe, expect, it } from 'vitest';

import { noteContentByLocale } from '@cio/core/services/block/legacy-content';
import { ZBlockCreate } from '@cio/utils/validation/block';
import { ZCourseImportDraftLesson, ZCourseImportDraftLessonWithBlocks } from '@cio/utils/validation/course-import';

const LESSON = { externalId: 'l1', title: 'Charts', order: 1 };
const BLOCKS = [
  { type: 'note', data: {}, content: '<p>Choose New chart.</p>' },
  { type: 'image', data: { url: 'https://cdn.acme.com/chart.png', alt: 'A chart', fit: 'contain' } },
  { type: 'video', data: { type: 'youtube', link: 'https://www.youtube.com/watch?v=abc123' } }
];

describe('draft lesson blocks', () => {
  it('lists blocks in the shape the block service creates, in the course locale', () => {
    const lesson = ZCourseImportDraftLessonWithBlocks.parse({ ...LESSON, blocks: BLOCKS });

    for (const block of lesson.blocks ?? []) {
      expect(ZBlockCreate.safeParse({ ...block, locale: 'fr' }).success).toBe(true);
    }
  });

  it('refuses block data the block registry refuses', () => {
    const result = ZCourseImportDraftLessonWithBlocks.safeParse({
      ...LESSON,
      blocks: [{ type: 'video', data: { type: 'youtube', link: 'javascript:alert(1)' } }]
    });

    expect(result.success).toBe(false);
  });

  it('keeps blocks out of the public draft lesson', () => {
    const lesson = ZCourseImportDraftLesson.parse({ ...LESSON, blocks: BLOCKS });

    expect(lesson).not.toHaveProperty('blocks');
  });
});

describe('lesson text read from note blocks', () => {
  it('joins every note block per locale in display order, skipping other blocks and empty text', () => {
    const contents = noteContentByLocale([
      { type: 'note', contents: { en: '<p>Before the image.</p>', fr: '<p>Avant l’image.</p>' } },
      { type: 'image', contents: {} },
      { type: 'note', contents: { en: '<p>After the image.</p>', fr: '' } },
      { type: 'note', contents: { de: null } }
    ]);

    expect(contents).toEqual({
      en: '<p>Before the image.</p>\n<p>After the image.</p>',
      fr: '<p>Avant l’image.</p>'
    });
  });
});
