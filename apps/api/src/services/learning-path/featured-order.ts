import { db } from '@cio/db/drizzle';
import {
  getOrgLearningPathOrderCandidates,
  lockOrgLearningPathOrder,
  setOrgLearningPathDisplayOrder
} from '@cio/db/queries/learning-path';
import type { TLearningPathReorder } from '@cio/utils/validation/learning-path';

import { AppError, ErrorCodes } from '@api/utils/errors';

/**
 * Sets which learning paths an organization's landing page and public catalog show first, and in what order.
 * Every path must belong to the organization and be published, active and not private; the rest lose their position.
 * @param orgId Organization whose landing page is being curated
 * @param orders Path ids with their positions; an empty list clears the curation
 */
export async function reorderOrgLearningPaths(orgId: string, orders: TLearningPathReorder['learningPaths']) {
  await db.transaction(async (tx) => {
    await lockOrgLearningPathOrder(orgId, tx);

    const pathIds = orders.map(({ id }) => id);
    const candidates = await getOrgLearningPathOrderCandidates(orgId, pathIds, tx);
    const candidatesById = new Map(candidates.map((candidate) => [candidate.id, candidate]));

    for (const pathId of pathIds) {
      const candidate = candidatesById.get(pathId);
      if (!candidate) {
        throw new AppError(
          `Learning path ${pathId} not found`,
          ErrorCodes.LEARNING_PATH_NOT_FOUND,
          404,
          'learningPathIds'
        );
      }

      if (!candidate.isPublished || candidate.status !== 'ACTIVE') {
        throw new AppError(
          `Learning path ${pathId} is not published`,
          ErrorCodes.VALIDATION_ERROR,
          400,
          'learningPathIds'
        );
      }

      if (candidate.isPrivate) {
        throw new AppError(`Learning path ${pathId} is private`, ErrorCodes.VALIDATION_ERROR, 400, 'learningPathIds');
      }
    }

    await setOrgLearningPathDisplayOrder(orgId, orders, tx);
  });

  return { learningPathIds: [...orders].sort((a, b) => a.order - b.order).map(({ id }) => id) };
}
