import { beforeEach, describe, expect, it, vi } from 'vitest';

import { noteContentByLocale } from '@cio/core/services/block/legacy-content';
import { discardBuiltCourse, publishImportDraft } from '@cio/core/services/course-builder/publish';
import { HTML_BLOCK_MAX_HEIGHT, ZBlockCreate } from '@cio/utils/validation/block';
import { ZCourseImportDraftLesson, ZCourseImportDraftLessonWithBlocks } from '@cio/utils/validation/course-import';

const course = vi.hoisted(() => ({
  pages: new Map<string, string[]>(),
  fail: false,
  discarded: [] as string[],
  deleted: [] as string[]
}));

vi.mock('@cio/db/drizzle', () => {
  const query = {
    from: () => query,
    innerJoin: () => query,
    leftJoin: () => query,
    where: async () => []
  };

  return { db: { selectDistinct: () => query } };
});
vi.mock('@cio/core/services/lesson/lesson', () => ({
  listLessons: vi.fn(async () => [...course.pages.keys()].map((id) => ({ id })))
}));
vi.mock('@cio/core/services/block/block-view', () => ({
  loadBlocksForLessons: vi.fn(
    async (lessonIds: string[]) =>
      new Map(
        lessonIds.map((lessonId) => [
          lessonId,
          [
            { type: 'note', data: {} },
            ...(course.pages.get(lessonId) ?? []).map((assetId) => ({ type: 'html', data: { assetId } }))
          ]
        ])
      )
  )
}));
vi.mock('@cio/core/services/block/html-page', () => ({
  discardHtmlPage: vi.fn(async (assetId: string) => {
    course.discarded.push(assetId);
  })
}));
vi.mock('@cio/core/services/course/course', () => ({
  createCourse: vi.fn(async () => ({ course: { id: 'course-new' } })),
  deleteCourse: vi.fn(async (courseId: string) => {
    course.deleted.push(courseId);
  })
}));
vi.mock('@cio/core/services/course-import/course-import', () => ({
  createCourseImportDraftService: vi.fn(async () => ({ id: 'draft-1' })),
  publishCourseImportDraftToExistingCourseService: vi.fn(async (_orgId: string, _draftId: string, input: any) => {
    if (input.syncMode === 'replace') course.pages.clear();
    course.pages.set('lesson-new', ['page-new']);
    if (course.fail) throw new Error('block write failed');
  })
}));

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

  it('takes an HTML page as its markup and an iframe height within the block limits', () => {
    const page = { name: 'Practice', html: '<!doctype html><p>Match</p>', height: 600 };
    const parse = (block: unknown) => ZCourseImportDraftLessonWithBlocks.safeParse({ ...LESSON, blocks: [block] });

    expect(parse({ type: 'html', page }).success).toBe(true);
    expect(parse({ type: 'html', page: { ...page, height: HTML_BLOCK_MAX_HEIGHT + 1 } }).success).toBe(false);
    expect(parse({ type: 'html', page: { ...page, html: '' } }).success).toBe(false);
  });

  it('keeps blocks out of the public draft lesson', () => {
    const lesson = ZCourseImportDraftLesson.parse({ ...LESSON, blocks: BLOCKS });

    expect(lesson).not.toHaveProperty('blocks');
  });
});

describe('practice pages of a course the builder publishes', () => {
  const publish = (existingCourseId: string | null) =>
    publishImportDraft({
      organizationId: 'org-1',
      profileId: 'profile-1',
      draft: { course: { title: 'Charts', description: 'Read charts.' } } as never,
      sourceArtifacts: [],
      idempotencyKey: 'course-build:row-1',
      createdVia: 'onboarding',
      existingCourseId
    });

  beforeEach(() => {
    course.pages = new Map([['lesson-old', ['page-old']]]);
    course.fail = false;
    course.discarded = [];
    course.deleted = [];
  });

  it('deletes the pages a retried publish replaced, and keeps the new ones', async () => {
    await publish('course-1');

    expect(course.discarded).toEqual(['page-old']);
    expect(course.pages).toEqual(new Map([['lesson-new', ['page-new']]]));
  });

  it('deletes every page the course shows when the publish fails, and still fails', async () => {
    course.fail = true;

    await expect(publish('course-1')).rejects.toThrow('block write failed');
    expect(course.discarded.sort()).toEqual(['page-new', 'page-old']);
  });

  it('deletes only the pages of a new course whose first publish fails', async () => {
    course.pages.clear();
    course.fail = true;

    await expect(publish(null)).rejects.toThrow('block write failed');
    expect(course.discarded).toEqual(['page-new']);
  });

  it('deletes a discarded course with its pages', async () => {
    await discardBuiltCourse('org-1', 'course-1');

    expect(course.discarded).toEqual(['page-old']);
    expect(course.deleted).toEqual(['course-1']);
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
