import {
  listOrgCourseIdsAmong,
  listSitePostIdsAmong,
  replaceSiteBlockItems,
  replaceSiteBlockPostItems
} from '@cio/db/queries/site';
import { SITE_PICKED_ITEMS_MAX } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { requireSite, requireSitePage } from './context';
import { listDocumentBlocks } from './draft';

export const PICKABLE_BLOCK_TYPES = new Set<string>(['course-grid']);

/**
 * Throws SITE_COURSE_NOT_FOUND (422) unless every course id belongs to the org.
 */
export async function assertOrgOwnsCourses(orgId: string, courseIds: string[]): Promise<void> {
  const ownedCourseIds = new Set(await listOrgCourseIdsAmong(orgId, courseIds));

  if (courseIds.every((courseId) => ownedCourseIds.has(courseId))) return;

  throw new AppError('One or more courses were not found', ErrorCodes.SITE_COURSE_NOT_FOUND, 422, 'courseIds');
}

/**
 * Replaces the hand-picked courses of a data block. Every course must belong to the caller's org,
 * and the block must exist in the page draft.
 */
export async function replaceSiteBlockItemsService(
  orgId: string,
  pageId: string,
  blockId: string,
  courseIds: string[]
) {
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);
  const block = listDocumentBlocks(page.draftDocument).find((candidate) => candidate.id === blockId);

  if (!block || !PICKABLE_BLOCK_TYPES.has(block.type)) {
    throw new AppError('Block not found on this page', ErrorCodes.SITE_BLOCK_NOT_FOUND, 404);
  }

  const uniqueCourseIds = [...new Set(courseIds)].slice(0, SITE_PICKED_ITEMS_MAX);
  await assertOrgOwnsCourses(orgId, uniqueCourseIds);

  const items = await replaceSiteBlockItems(pageId, blockId, uniqueCourseIds);

  return { blockId, courseIds: items.map((item) => item.courseId).filter((courseId) => courseId !== null) };
}

/**
 * Replaces the hand-picked posts of a Posts block. Every post must belong to the caller's site, and the block must
 * exist in the page draft.
 */
export async function replaceSiteBlockPostItemsService(
  orgId: string,
  pageId: string,
  blockId: string,
  postIds: string[]
) {
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);
  const block = listDocumentBlocks(page.draftDocument).find((candidate) => candidate.id === blockId);

  if (!block || block.type !== 'posts') {
    throw new AppError('Block not found on this page', ErrorCodes.SITE_BLOCK_NOT_FOUND, 404);
  }

  const uniquePostIds = [...new Set(postIds)].slice(0, SITE_PICKED_ITEMS_MAX);
  const ownedPostIds = new Set(await listSitePostIdsAmong(site.id, uniquePostIds));

  if (uniquePostIds.some((postId) => !ownedPostIds.has(postId))) {
    throw new AppError('One or more posts were not found', ErrorCodes.SITE_POST_NOT_FOUND, 422, 'postIds');
  }

  const items = await replaceSiteBlockPostItems(pageId, blockId, uniquePostIds);

  return { blockId, postIds: items.flatMap((item) => (item.postId ? [item.postId] : [])) };
}
