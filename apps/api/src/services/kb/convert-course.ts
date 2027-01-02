import type { TBlockChangeAttribution } from '@cio/utils/constants/lesson-version';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { createLessonBlock } from '@cio/core/services/block/block';
import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { loadKbPageBlocks, type LessonBlock } from '@cio/core/services/block/block-view';
import { createCourse, deleteCourse } from '@cio/core/services/course/course';
import { createCourseSection } from '@cio/core/services/course/section';
import { createLesson, deleteLessonService } from '@cio/core/services/lesson/lesson';
import { deleteCourseSection } from '@cio/db/queries/course';
import {
  claimKbPageConvertedCourse,
  getKbPageById,
  getKbPageFingerprints,
  listKbPageDescendants,
  upsertKbPageCitation,
  type KbPageFingerprint,
  type KbPageListRow
} from '@cio/db/queries/kb';
import { getKbPageSharePermission } from '@cio/db/queries/kb/share';
import { ROLE } from '@cio/utils/constants/roles';
import type { TBlockCreate } from '@cio/utils/validation/block';
import type {
  TConvertKbPageCourseLesson,
  TConvertKbPageCourseLessonPart,
  TConvertKbPageToCourse
} from '@cio/utils/validation/kb';
import { resolveKbPageAccess } from './access';
import { htmlToPlainText } from './plain-text';

const COURSE_DESCRIPTION_LENGTH = 280;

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

const NOTE_MEDIA_PATTERN = /<(img|iframe|video|audio|table)\b/i;

function noteHasContent(html: string) {
  return htmlToPlainText(html) !== '' || NOTE_MEDIA_PATTERN.test(html);
}

/** A page has content worth a lesson when it holds any media or interactive block, or a Note with text or media. */
function kbPageBlocksHaveContent(blocks: LessonBlock[]) {
  return blocks.some((block) => block.type !== 'note' || noteHasContent(block.contents[KB_PAGE_BLOCK_LOCALE] ?? ''));
}

function canCreateCourses(roleId: number) {
  return roleId === ROLE.ADMIN;
}

async function getConvertibleKbPage(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  if (!canCreateCourses(roleId)) {
    throw new AppError('Only organization admins can create courses', ErrorCodes.FORBIDDEN, 403);
  }

  const kbPage = await getKbPageById(kbPageId);

  if (!kbPage || kbPage.organizationId !== organizationId) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const sharePermission = await getKbPageSharePermission(kbPageId, userId);
  const access = resolveKbPageAccess({ kbPage, organizationId, userId, roleId, sharePermission });

  if (!access.canWrite) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (kbPage.origin !== 'organization') {
    throw new AppError('Only workspace pages can be converted to courses', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (kbPage.isTemplate) {
    throw new AppError('Templates cannot be converted to courses', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return kbPage;
}

/**
 * The sub-pages of a page that the caller may read, below the page. A sub-page the caller cannot read hides its whole
 * branch, as it does in the sidebar.
 */
async function listConvertibleSubPages(
  kbPage: KbPageListRow,
  organizationId: string,
  userId: string,
  roleId: number
): Promise<KbPageListRow[]> {
  const descendants = await listKbPageDescendants(kbPage.id);
  const reachable = new Set([kbPage.id]);
  const subPages: KbPageListRow[] = [];

  for (const descendant of descendants) {
    if (!descendant.parentId || !reachable.has(descendant.parentId)) continue;
    if (descendant.organizationId !== organizationId || descendant.origin !== 'organization') continue;
    if (descendant.isTemplate) continue;

    const sharePermission = await getKbPageSharePermission(descendant.id, userId);
    const access = resolveKbPageAccess({ kbPage: descendant, organizationId, userId, roleId, sharePermission });
    if (!access.canRead) continue;

    reachable.add(descendant.id);
    subPages.push(descendant);
  }

  return subPages;
}

function toOutlineSourcePage(kbPage: KbPageListRow, blocks: LessonBlock[], fingerprint: KbPageFingerprint | undefined) {
  return {
    id: kbPage.id,
    parentId: kbPage.parentId,
    title: kbPage.title,
    icon: kbPage.icon,
    sortOrder: kbPage.sortOrder,
    hasContent: kbPageBlocksHaveContent(blocks),
    blockTypes: blocks.map((block) => block.type),
    syncedFrom: fingerprint?.source?.provider ?? null
  };
}

/**
 * The page tree a conversion starts from: the page and every sub-page the caller may read, each with the block
 * types it would copy. The dashboard builds the course outline preview from it.
 */
export async function getKbPageCourseOutlineSourceService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const kbPage = await getConvertibleKbPage(organizationId, userId, roleId, kbPageId);
  const subPages = await listConvertibleSubPages(kbPage, organizationId, userId, roleId);
  const allPages = [kbPage, ...subPages];
  const fingerprints = await getKbPageFingerprints(
    allPages.map((page) => page.id),
    KB_PAGE_BLOCK_LOCALE
  );
  const pages = [];

  for (const page of allPages) {
    const blocks = await loadKbPageBlocks(page.id);
    pages.push(toOutlineSourcePage(page, blocks, fingerprints.get(page.id)));
  }

  const [root, ...descendants] = pages;

  return {
    convertedCourseId: kbPage.convertedCourseId,
    root,
    pages: descendants
  };
}

interface PlannedLesson {
  title: string;
  inputs: TBlockCreate[];
  citedKbPageIds: string[];
}

function planLesson(
  lesson: TConvertKbPageCourseLesson,
  rootKbPageId: string,
  blocksByKbPage: Map<string, LessonBlock[]>
): PlannedLesson {
  const rootBlocks = new Map((blocksByKbPage.get(rootKbPageId) ?? []).map((block) => [block.id, block]));
  const citedKbPageIds = new Set<string>();
  const inputs: TBlockCreate[] = [];

  for (const part of lesson.parts) {
    inputs.push(...toLessonBlockInputs(part, rootKbPageId, rootBlocks, blocksByKbPage));
    citedKbPageIds.add('kbPageId' in part ? part.kbPageId : rootKbPageId);
  }

  return { title: lesson.title.trim(), inputs, citedKbPageIds: [...citedKbPageIds] };
}

/**
 * Builds the create payloads that copy one part of the outline into a lesson: a slice of the page's Note text, one of
 * its blocks, or every block of a page in the tree.
 */
function toLessonBlockInputs(
  part: TConvertKbPageCourseLessonPart,
  rootKbPageId: string,
  rootBlocks: Map<string, LessonBlock>,
  blocksByKbPage: Map<string, LessonBlock[]>
): TBlockCreate[] {
  if ('html' in part) {
    return [{ type: 'note', data: {}, content: part.html }];
  }

  if ('kbPageId' in part) {
    const blocks = blocksByKbPage.get(part.kbPageId);
    if (!blocks) {
      throw new AppError('Page not found in this page tree', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
    }

    return blocks.map(toLessonBlockCopy);
  }

  const block = rootBlocks.get(part.blockId);
  if (!block) {
    throw new AppError(`Block not found in page ${rootKbPageId}`, ErrorCodes.BLOCK_NOT_FOUND, 404);
  }

  return [toLessonBlockCopy(block)];
}

function referencedKbPageIds(data: TConvertKbPageToCourse) {
  const lessons = [...data.unsectionedLessons, ...data.sections.flatMap((section) => section.lessons)];
  const ids = lessons.flatMap((lesson) => lesson.parts.flatMap((part) => ('kbPageId' in part ? [part.kbPageId] : [])));

  return new Set(ids);
}

/**
 * Loads the blocks of the root page and every page the outline copies, and checks each page is in the tree. The
 * versions are read before the blocks, so an edit in between makes the lesson look outdated rather than current.
 */
async function loadOutlineBlocks(
  kbPage: KbPageListRow,
  data: TConvertKbPageToCourse,
  organizationId: string,
  userId: string,
  roleId: number
) {
  const referenced = referencedKbPageIds(data);
  referenced.delete(kbPage.id);

  if (referenced.size > 0) {
    const subPages = await listConvertibleSubPages(kbPage, organizationId, userId, roleId);
    const subPageIds = new Set(subPages.map((page) => page.id));
    const outsideTree = [...referenced].some((id) => !subPageIds.has(id));

    if (outsideTree) {
      throw new AppError('Page not found in this page tree', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
    }
  }

  const kbPageIds = [kbPage.id, ...referenced];
  const fingerprints = await getKbPageFingerprints(kbPageIds, KB_PAGE_BLOCK_LOCALE);
  const blocksByKbPage = new Map<string, LessonBlock[]>();

  for (const kbPageId of kbPageIds) {
    const blocks = await loadKbPageBlocks(kbPageId);
    blocksByKbPage.set(kbPageId, blocks);
  }

  return { blocksByKbPage, fingerprints };
}

function buildCourseDescription(plainText: string) {
  const text = plainText.trim();
  if (text.length <= COURSE_DESCRIPTION_LENGTH) return text;

  const cut = text.slice(0, COURSE_DESCRIPTION_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');

  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface CreatedCourseContent {
  lessonIds: string[];
  sectionIds: string[];
}

/** Removes everything a failed conversion created, so no half-built course is left behind. */
async function removeConvertedCourse(courseId: string, created: CreatedCourseContent) {
  for (const lessonId of created.lessonIds) {
    await deleteLessonService(lessonId);
  }

  for (const sectionId of created.sectionIds) {
    await deleteCourseSection(sectionId);
  }

  await deleteCourse(courseId);
}

/**
 * Creates a course from a page and its sub-pages, following the outline the author reviewed. Every lesson records a
 * citation of each page it copies, so drift alerts and lesson counts follow the course. If any step fails, everything
 * created so far is removed.
 */
export async function convertKbPageToCourseService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TConvertKbPageToCourse
) {
  const kbPage = await getConvertibleKbPage(organizationId, userId, roleId, kbPageId);

  if (kbPage.convertedCourseId) {
    throw new AppError('This page was already converted to a course', ErrorCodes.KB_PAGE_ALREADY_CONVERTED, 409);
  }

  const totalLessons =
    data.unsectionedLessons.length + data.sections.reduce((count, section) => count + section.lessons.length, 0);

  if (totalLessons === 0) {
    throw new AppError('Add at least one lesson before creating a course', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const { blocksByKbPage, fingerprints } = await loadOutlineBlocks(kbPage, data, organizationId, userId, roleId);
  const unsectionedLessons = data.unsectionedLessons.map((lesson) => planLesson(lesson, kbPage.id, blocksByKbPage));
  const sections = data.sections.map((section) => {
    const lessons = section.lessons.map((lesson) => planLesson(lesson, kbPage.id, blocksByKbPage));

    return { title: section.title.trim(), lessons };
  });

  const description = escapeHtml(buildCourseDescription(kbPage.plainText));
  const { course } = await createCourse(userId, {
    title: data.courseTitle.trim(),
    description,
    type: 'SELF_PACED',
    organizationId,
    ...(kbPage.coverImageUrl ? { bannerImage: kbPage.coverImageUrl } : {})
  });

  const created: CreatedCourseContent = { lessonIds: [], sectionIds: [] };

  const createPlannedLesson = async (lesson: PlannedLesson, order: number, sectionId?: string) => {
    const createdLesson = await createLesson(
      course.id,
      { title: lesson.title, courseId: course.id, sectionId, order },
      { actorProfileId: userId }
    );
    created.lessonIds.push(createdLesson.id);

    for (const input of lesson.inputs) {
      await createLessonBlock(createdLesson.id, input, { actorProfileId: userId });
    }

    for (const citedKbPageId of lesson.citedKbPageIds) {
      await upsertKbPageCitation({
        organizationId,
        kbPageId: citedKbPageId,
        lessonId: createdLesson.id,
        citedBy: userId,
        fingerprint: fingerprints.get(citedKbPageId)!
      });
    }
  };

  try {
    for (const [lessonIndex, lesson] of unsectionedLessons.entries()) {
      await createPlannedLesson(lesson, lessonIndex);
    }

    for (const [sectionIndex, section] of sections.entries()) {
      const createdSection = await createCourseSection(course.id, {
        title: section.title,
        courseId: course.id,
        order: sectionIndex
      });
      created.sectionIds.push(createdSection.id);

      for (const [lessonIndex, lesson] of section.lessons.entries()) {
        await createPlannedLesson(lesson, lessonIndex, createdSection.id);
      }
    }

    const claimed = await claimKbPageConvertedCourse(kbPageId, course.id);
    if (!claimed) {
      throw new AppError('This page was already converted to a course', ErrorCodes.KB_PAGE_ALREADY_CONVERTED, 409);
    }
  } catch (error) {
    await removeConvertedCourse(course.id, created).catch((cleanupError) => {
      console.error('convertKbPageToCourseService cleanup error:', cleanupError);
    });
    throw error;
  }

  return {
    courseId: course.id,
    courseSlug: course.slug,
    lessonCount: totalLessons,
    sectionCount: data.sections.length
  };
}
