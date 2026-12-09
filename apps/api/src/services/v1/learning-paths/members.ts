import type {
  TPublicApiLearningPathMemberParam,
  TPublicApiLearningPathParam,
  TPublicApiPathMembersQuery
} from '@cio/utils/validation/public-api';
import {
  getPathAnalyticsService,
  getPathMemberDetailService,
  listPathMembersService
} from '@api/services/learning-path/member-management';
import { exportPathReportCsvService, getPathReportService } from '@api/services/learning-path/report';

import { assertLearningPathBelongsToOrganization, requireV1Actor, resolveV1OrgRoles } from './learning-path';

/** Paged path roster with how each member was enrolled and their next due date; tutors and admins only. */
export async function listPublicApiLearningPathMembersService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  query: TPublicApiPathMembersQuery
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return listPathMembersService(path.id, resolvedActorId, orgRoles, query);
}

/** One member with per-course progress, due and unlock dates in path order; tutors and admins only. */
export async function getPublicApiLearningPathMemberService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathMemberParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return getPathMemberDetailService(path.id, params.profileId, resolvedActorId, orgRoles);
}

/** Funnel, overdue and blocked counts per course; tutors and admins only. */
export async function getPublicApiLearningPathAnalyticsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return getPathAnalyticsService(path.id, resolvedActorId, orgRoles);
}

/** One row per student and course: status, completion, due date, overdue, blocked, enrolment source. */
export async function getPublicApiLearningPathReportService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return getPathReportService(path.id, resolvedActorId, orgRoles);
}

/** The path report as a CSV file, the same table as the dashboard export; tutors and admins only. */
export async function exportPublicApiLearningPathReportService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);

  return exportPathReportCsvService(path.id, resolvedActorId, orgRoles);
}
