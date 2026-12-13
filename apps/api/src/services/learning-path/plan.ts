import { orgHasLearningPathsEnabled } from '@cio/core/services/organization/plan-features';
import { AppError, ErrorCodes } from '@api/utils/errors';

/**
 * Blocks building or changing a learning path when the org's plan does not include learning paths.
 * Reading, deleting, removing a course and learner access stay open so a downgraded org does not strand its learners.
 * Throws 403 UPGRADE_REQUIRED.
 */
export async function assertLearningPathsEnabled(orgId: string): Promise<void> {
  if (!(await orgHasLearningPathsEnabled(orgId))) {
    throw new AppError('Learning paths require the Growth plan or higher', ErrorCodes.UPGRADE_REQUIRED, 403);
  }
}
