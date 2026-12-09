import type { TPublicApiLearningPathParam } from '@cio/utils/validation/public-api';

import { getPathAnalyticsService } from '@api/services/learning-path/member-management';

import { resolveManagedLearningPath } from './members';

/** The path's analytics: summary, per-course funnel, stuck items and students; tutors and admins only. */
export async function getPublicApiLearningPathAnalyticsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return getPathAnalyticsService(managed.path.id, managed.actorId, managed.orgRoles);
}
