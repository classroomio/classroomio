import { getLatestCourseBuildSummary } from '@cio/core/services/course-builder/build';
import { retryLatestCourseBuild } from '@api/services/course-build';
import { assertAutomationActor, assertOrgAdmin } from '../shared';

/** Mirrors `GET /organization/course-build/latest` (`orgAdminMiddleware`): the organization's latest build, or null. */
export async function getPublicApiCourseBuildService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);

  return getLatestCourseBuildSummary(orgId);
}

/**
 * Mirrors `POST /organization/course-build/retry` (`orgAdminMiddleware`): starts a build with the latest build's scope.
 * The build service raises 404 when there is no build and 409 when one is running or already created courses.
 */
export async function retryPublicApiCourseBuildService(orgId: string, actorId: string | null) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);

  const job = await retryLatestCourseBuild(orgId, actorId);

  return { id: job.id };
}
