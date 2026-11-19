import { listOrgCourseIdsAmong, replaceSiteBlockItems } from '@cio/db/queries/site';
import { SITE_PICKED_ITEMS_MAX } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { requireSite, requireSitePage } from './context';
import { listDocumentBlocks } from './draft';

const PICKABLE_BLOCK_TYPES = new Set<string>(['course-grid']);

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
  const ownedCourseIds = new Set(await listOrgCourseIdsAmong(orgId, uniqueCourseIds));

  if (uniqueCourseIds.some((courseId) => !ownedCourseIds.has(courseId))) {
    throw new AppError('One or more courses were not found', ErrorCodes.SITE_COURSE_NOT_FOUND, 422, 'courseIds');
  }

  const items = await replaceSiteBlockItems(pageId, blockId, uniqueCourseIds);

  return { blockId, courseIds: items.map((item) => item.courseId).filter((courseId) => courseId !== null) };
}
