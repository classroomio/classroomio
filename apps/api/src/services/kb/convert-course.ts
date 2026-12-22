import type { TBlockChangeAttribution } from '@cio/utils/constants/lesson-version';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { createLessonBlock } from '@cio/core/services/block/block';
import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { loadKbPageBlocks, type LessonBlock } from '@cio/core/services/block/block-view';
import { createCourse } from '@cio/core/services/course/course';
import { createCourseSection } from '@cio/core/services/course/section';
import { createLesson } from '@cio/core/services/lesson/lesson';
import { getKbPageById, updateKbPage } from '@cio/db/queries/kb';
import { getKbPageSharePermission } from '@cio/db/queries/kb/share';
import type { TBlockCreate } from '@cio/utils/validation/block';
import type { TConvertKbPageCourseLesson, TConvertKbPageToCourse } from '@cio/utils/validation/kb';
import { isOrgTeamRole, resolveKbPageAccess } from './access';

/**
 * Builds the create payload that copies one part of a kb page into a lesson: a slice of note text, or a whole block.
 */
function toLessonBlockInput(
  part: TConvertKbPageCourseLesson['parts'][number],
  pageBlocks: Map<string, LessonBlock>
): TBlockCreate {
  if ('html' in part) {
    return { type: 'note', data: {}, content: part.html };
  }

  const block = pageBlocks.get(part.blockId);
  if (!block) {
    throw new AppError('Block not found in this page', ErrorCodes.BLOCK_NOT_FOUND, 404);
  }

  return toLessonBlockCopy(block);
}

function toLessonBlockCopy(block: LessonBlock): TBlockCreate {
  const content = block.contents[KB_PAGE_BLOCK_LOCALE] ?? undefined;

  return { type: block.type, data: block.data, content } as TBlockCreate;
}

/** Copies whole kb page blocks into a lesson, in page order. */
export async function copyKbPageBlocksToLesson(
  lessonId: string,
  blocks: LessonBlock[],
  userId: string,
  attribution: TBlockChangeAttribution = {}
) {
  for (const block of blocks) {
    await createLessonBlock(lessonId, toLessonBlockCopy(block), { actorProfileId: userId, ...attribution });
  }
}

async function createLessonFromParts(params: {
  courseId: string;
  lesson: TConvertKbPageCourseLesson;
  pageBlocks: Map<string, LessonBlock>;
  order: number;
  userId: string;
  sectionId?: string;
}) {
  const inputs = params.lesson.parts.map((part) => toLessonBlockInput(part, params.pageBlocks));
  const lesson = await createLesson(params.courseId, {
    title: params.lesson.title.trim(),
    courseId: params.courseId,
    sectionId: params.sectionId,
    order: params.order
  });

  for (const input of inputs) {
    await createLessonBlock(lesson.id, input, { actorProfileId: params.userId });
  }
}

async function getWritableWorkspaceKbPage(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage || kbPage.organizationId !== organizationId) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  const sharePermission = await getKbPageSharePermission(kbPageId, userId);
  const access = resolveKbPageAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (!access.canWrite) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  return kbPage;
}

export async function convertKbPageToCourseService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TConvertKbPageToCourse
) {
  const kbPage = await getWritableWorkspaceKbPage(organizationId, userId, roleId, kbPageId);

  if (kbPage.origin !== 'organization') {
    throw new AppError('Only workspace pages can be converted to courses', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (kbPage.isTemplate) {
    throw new AppError('Templates cannot be converted to courses', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (kbPage.convertedCourseId) {
    throw new AppError('This page was already converted to a course', ErrorCodes.KB_PAGE_ALREADY_CONVERTED, 409);
  }

  const totalLessons =
    data.unsectionedLessons.length + data.sections.reduce((count, section) => count + section.lessons.length, 0);

  if (totalLessons === 0) {
    throw new AppError('Add at least one lesson before creating a course', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const blocks = await loadKbPageBlocks(kbPageId);
  const pageBlocks = new Map(blocks.map((block) => [block.id, block]));

  const { course } = await createCourse(userId, {
    title: data.courseTitle.trim(),
    description: '',
    type: 'SELF_PACED',
    organizationId
  });

  let lessonOrder = 0;

  for (const lesson of data.unsectionedLessons) {
    await createLessonFromParts({ courseId: course.id, lesson, pageBlocks, order: lessonOrder, userId });
    lessonOrder += 1;
  }

  for (const [sectionIndex, section] of data.sections.entries()) {
    const createdSection = await createCourseSection(course.id, {
      title: section.title.trim(),
      courseId: course.id,
      order: sectionIndex
    });

    for (const [lessonIndex, lesson] of section.lessons.entries()) {
      await createLessonFromParts({
        courseId: course.id,
        lesson,
        pageBlocks,
        order: lessonIndex,
        userId,
        sectionId: createdSection.id
      });
    }
  }

  await updateKbPage(kbPageId, {
    convertedCourseId: course.id,
    updatedAt: new Date().toISOString()
  });

  return {
    courseId: course.id,
    courseSlug: course.slug,
    lessonCount: totalLessons,
    sectionCount: data.sections.length
  };
}
