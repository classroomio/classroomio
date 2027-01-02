import type {
  TPublicApiLandingHelpSiteLinkResponse,
  TPublicApiLandingHeroVideoResponse,
  TPublicApiSetFeaturedCourses,
  TPublicApiSetFeaturedLearningPaths,
  TPublicApiSetLandingHelpSiteLink,
  TPublicApiSetLandingHeroVideo
} from '@cio/utils/validation/public-api';
import { toPublicApiHeroVideo } from '@cio/utils/validation/media';

import { getCourseById } from '@cio/db/queries/course';
import { setOrganizationLandingHelpSiteLink, setOrganizationLandingHeroVideo } from '@cio/db/queries/organization';
import { buildHeroVideoFromInput } from '@api/services/assets/hero-video';
import { reorderOrgCourses } from '@api/services/organization';
import { reorderOrgLearningPaths } from '@api/services/learning-path';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { assertCourseBelongsToOrganization, assertOrgAdmin } from '@api/services/v1/shared';

/**
 * Mirrors `POST /organization/courses/reorder` (`orgAdminMiddleware`, `ZCourseReorder`): the actor must be an org admin.
 * Only courses the dashboard picker offers (published, active, not a template) can be featured.
 */
export async function setPublicApiFeaturedCoursesService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiSetFeaturedCourses
) {
  await assertOrgAdmin(orgId, actorId);

  for (const courseId of payload.courseIds) {
    await assertCourseBelongsToOrganization(orgId, courseId);

    const [course] = await getCourseById(courseId);
    if (!course?.isPublished || course.status !== 'ACTIVE' || course.isTemplate) {
      throw new AppError(`Course ${courseId} is not published`, ErrorCodes.VALIDATION_ERROR, 400, 'courseIds');
    }

    if (course.isPrivate) {
      throw new AppError(`Course ${courseId} is private`, ErrorCodes.VALIDATION_ERROR, 400, 'courseIds');
    }
  }

  await reorderOrgCourses(
    orgId,
    payload.courseIds.map((id, order) => ({ id, order }))
  );

  return { courseIds: payload.courseIds };
}

/**
 * Mirrors `POST /organization/learning-paths/reorder` (`orgAdminMiddleware`, `ZLearningPathReorder`): the actor must be an org admin.
 * Only published, active, non-private paths of the organization can be featured.
 */
export async function setPublicApiFeaturedLearningPathsService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiSetFeaturedLearningPaths
) {
  await assertOrgAdmin(orgId, actorId);

  const orders = payload.learningPathIds.map((id, order) => ({ id, order }));

  return reorderOrgLearningPaths(orgId, orders);
}

/**
 * Mirrors the hero video field of the dashboard landing page editor (`PUT /organization`, `orgAdminMiddleware`):
 * the actor must be an org admin. A library video must belong to the organization.
 */
export async function setPublicApiLandingHeroVideoService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiSetLandingHeroVideo
): Promise<TPublicApiLandingHeroVideoResponse> {
  await assertOrgAdmin(orgId, actorId);

  const video = await buildHeroVideoFromInput(payload.video, orgId);
  const updated = await setOrganizationLandingHeroVideo(orgId, video);
  if (!updated) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return { video: toPublicApiHeroVideo(video) };
}

/**
 * Mirrors the help site link control in the dashboard landing page editor (`PUT /organization`, `orgAdminMiddleware`):
 * the actor must be an org admin.
 */
export async function setPublicApiLandingHelpSiteLinkService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiSetLandingHelpSiteLink
): Promise<TPublicApiLandingHelpSiteLinkResponse> {
  await assertOrgAdmin(orgId, actorId);

  const updated = await setOrganizationLandingHelpSiteLink(orgId, payload);
  if (!updated) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return { helpSiteLink: payload };
}
