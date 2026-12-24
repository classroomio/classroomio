import type {
  TPublicApiAddLearningPathCourses,
  TPublicApiAvailablePathCoursesQuery,
  TPublicApiLearningPathCourseParam,
  TPublicApiLearningPathParam,
  TPublicApiReorderPathCourses,
  TPublicApiUpdateLearningPathCourse
} from '@cio/utils/validation/public-api';

import {
  addCoursesToPathService,
  listAddablePathCoursesService,
  removeCourseFromPathService,
  reorderPathCoursesService,
  listPathCourseExerciseOptionsService,
  updatePathCourseService
} from '@api/services/learning-path/course-management';

import { assertLearningPathBelongsToOrganization, requireV1Actor, resolveV1OrgRoles } from './learning-path';
import { assertCanManageLearningPath } from '@api/services/learning-path/learning-path';
import { resolveManagedLearningPath } from './members';

/** Reorders an org path's courses; path tutors and org admins only. */
export async function reorderPublicApiPathCoursesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiReorderPathCourses
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);
  await assertCanManageLearningPath(path, resolvedActorId, orgRoles);

  return reorderPathCoursesService(path.id, payload.courseIds, resolvedActorId, orgRoles);
}

/** Adds courses to an org path, granting them to student members; path tutors and org admins only. */
export async function addCoursesToPublicApiLearningPathService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiAddLearningPathCourses
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);
  await assertCanManageLearningPath(path, resolvedActorId, orgRoles);

  return addCoursesToPathService(path.id, payload, resolvedActorId, orgRoles);
}

/** Removes a course from an org path (grants and progress kept); path tutors and org admins only. */
export async function removeCourseFromPublicApiPathService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCourseParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);
  await assertCanManageLearningPath(path, resolvedActorId, orgRoles);

  return removeCourseFromPathService(path.id, params.courseId, resolvedActorId, orgRoles);
}

/**
 * Pages the active org courses the path can still add, by title. Org admins see every course; a path tutor sees only
 * the courses they are a member of.
 */
export async function listPublicApiAvailablePathCoursesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  query: TPublicApiAvailablePathCoursesQuery
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return listAddablePathCoursesService(managed.path.id, managed.actorId, managed.orgRoles, query);
}

/** Sets a course's requirement, due date or visibility inside an org path; path tutors and org admins only. */
export async function updatePublicApiPathCourseService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCourseParam,
  payload: TPublicApiUpdateLearningPathCourse
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return updatePathCourseService(managed.path.id, params.courseId, payload, managed.actorId, managed.orgRoles);
}

/** Lists a path course's exercises for picking a required exercise; path tutors and org admins only. */
export async function listPublicApiPathCourseExercisesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathCourseParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return listPathCourseExerciseOptionsService(managed.path.id, params.courseId, managed.actorId, managed.orgRoles);
}
