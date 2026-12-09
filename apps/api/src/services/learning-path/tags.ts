import { AppError, ErrorCodes, throwAsInternal } from '@api/utils/errors';
import { getLearningPathTagsByPathIds, replaceLearningPathTagAssignments } from '@cio/db/queries/learning-path';
import { getTagsByIds } from '@cio/db/queries/tag';
import type { TSetLearningPathTags } from '@cio/utils/validation/learning-path';

import { assertCanManageLearningPath, resolveLearningPath } from './learning-path';

/** Replaces a path's tags with the given org tags and returns them. Tags from another org are rejected. */
export async function setLearningPathTagsService(
  pathId: string,
  payload: TSetLearningPathTags,
  userId: string,
  orgRoles?: Record<string, number>
) {
  try {
    const path = await resolveLearningPath(pathId);
    await assertCanManageLearningPath(path, userId, orgRoles);

    const uniqueTagIds = [...new Set(payload.tagIds)];

    if (uniqueTagIds.length > 0) {
      const validTags = await getTagsByIds(path.organizationId, uniqueTagIds);

      if (validTags.length !== uniqueTagIds.length) {
        throw new AppError('One or more tags are invalid', ErrorCodes.VALIDATION_ERROR, 400, 'tagIds');
      }
    }

    await replaceLearningPathTagAssignments(path.id, uniqueTagIds);
    const tagsByPath = await getLearningPathTagsByPathIds([path.id]);

    return tagsByPath.get(path.id) ?? [];
  } catch (error) {
    throwAsInternal(error, 'Failed to set learning path tags');
  }
}
