import type {
  TPublicApiAddLearningPathMembers,
  TPublicApiAddPathMembers,
  TPublicApiLearningPathBulkEnrollmentParam,
  TPublicApiLearningPathBulkEnrollmentQuery,
  TPublicApiLearningPathMemberParam,
  TPublicApiLearningPathParam,
  TPublicApiPathBulkEnrollmentStatus,
  TPublicApiPathMembersQuery,
  TPublicApiUpdateLearningPathMemberRole
} from '@cio/utils/validation/public-api';
import type { JobEnvelope } from '@cio/jobs';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';

import { getMemberById } from '@cio/db/queries/learning-path';
import { assertCanManageLearningPath, getBulkPathEnrollmentStatus } from '@api/services/learning-path/learning-path';
import {
  type TAddPathMembersResult,
  addPathMembersService,
  getPathMemberDetailService,
  listPathMembersService,
  removePathMemberService,
  updatePathMemberRoleService
} from '@api/services/learning-path/member-management';
import { exportPathReportCsvService, getPathReportService } from '@api/services/learning-path/report';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { assertLearningPathBelongsToOrganization, requireV1Actor, resolveV1OrgRoles } from './learning-path';

/** Resolves the key creator, their org role and the org's path, and checks they can manage it. */
export async function resolveManagedLearningPath(orgId: string, actorId: string | null, pathId: string) {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, pathId);
  await assertCanManageLearningPath(path, resolvedActorId, orgRoles);

  return { actorId: resolvedActorId, orgRoles, path };
}

/** The path member with this id; 404 unless it is an active member of this path. */
async function getActivePathMember(path: TLearningPath, memberId: string): Promise<TLearningPathMember> {
  const member = await getMemberById(memberId);

  if (!member || member.learningPathId !== path.id || member.removedAt) {
    throw new AppError('Learning path member not found', ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND, 404);
  }

  return member;
}

/**
 * Paged path roster (page, limit, search, roleId, status, overdue, source, ruleId) with how each member was
 * enrolled and their next due date; tutors and admins only.
 */
export async function listPublicApiLearningPathMembersService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  query: TPublicApiPathMembersQuery
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return listPathMembersService(managed.path.id, managed.actorId, managed.orgRoles, {
    page: query.page,
    limit: query.limit,
    search: query.search,
    roleId: query.roleId,
    status: query.status,
    overdue: query.overdue,
    source: query.source,
    ruleId: query.ruleId
  });
}

function toPublicAddMembersResult(result: TAddPathMembersResult): TPublicApiAddPathMembers {
  if (result.mode === 'queued') {
    return {
      mode: 'queued',
      requested: result.requested,
      members: [],
      jobId: result.jobId,
      enrolled: null,
      invited: null,
      failed: null,
      skippedStaffInviteEmails: null
    };
  }

  return {
    mode: 'completed',
    requested: result.requested,
    members: result.members,
    jobId: null,
    enrolled: result.enrolled ?? null,
    invited: result.invited ?? null,
    failed: result.failed ?? null,
    skippedStaffInviteEmails: result.skippedStaffInviteEmails ?? null
  };
}

/**
 * Enrolls or invites people into the path. Batches above the bulk threshold come back with mode `queued` and a job id.
 * Both modes share one shape. Tutor roles need an org admin.
 */
export async function addPublicApiLearningPathMembersService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiAddLearningPathMembers
): Promise<TPublicApiAddPathMembers> {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const result = await addPathMembersService(managed.path.id, payload, managed.actorId, managed.orgRoles);

  return toPublicAddMembersResult(result);
}

/** One active member with how they were enrolled and per-course progress, due and unlock dates; tutors and admins only. */
export async function getPublicApiLearningPathMemberService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathMemberParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const member = await getActivePathMember(managed.path, params.memberId);

  return getPathMemberDetailService(managed.path.id, member.profileId, managed.actorId, managed.orgRoles);
}

/** Switches an active member between student and tutor; any change touching the tutor role needs an org admin. */
export async function updatePublicApiLearningPathMemberRoleService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathMemberParam,
  payload: TPublicApiUpdateLearningPathMemberRole
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const member = await getActivePathMember(managed.path, params.memberId);

  return updatePathMemberRoleService(managed.path.id, member.id, payload.roleId, managed.actorId, managed.orgRoles);
}

/** Removes an active member and revokes the course access only the path granted. Removing a tutor needs an org admin. */
export async function removePublicApiLearningPathMemberService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathMemberParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const member = await getActivePathMember(managed.path, params.memberId);

  return removePathMemberService(managed.path.id, member.id, managed.actorId, managed.orgRoles);
}

/** Status of a queued member add; 404 unless the job belongs to this path and organization. */
export async function getPublicApiLearningPathBulkEnrollmentService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathBulkEnrollmentParam,
  query: TPublicApiLearningPathBulkEnrollmentQuery
): Promise<TPublicApiPathBulkEnrollmentStatus> {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const envelope = await getBulkPathEnrollmentStatus(
    managed.path.id,
    params.jobId,
    managed.actorId,
    managed.orgRoles,
    query.pollCount
  );

  return toPublicBulkEnrollmentStatus(envelope);
}

function toPublicBulkEnrollmentStatus(envelope: JobEnvelope): TPublicApiPathBulkEnrollmentStatus {
  const { job } = envelope;
  const result = job.result as TPublicApiPathBulkEnrollmentStatus['job']['result'];
  const error = job.error ? { code: job.error.code, message: job.error.message } : null;

  return {
    job: {
      id: job.id,
      status: job.status,
      progressPercent: job.progressPercent,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      result: result ?? null,
      error
    },
    nextPollMs: envelope.nextPollMs
  };
}

/** One row per student and visible course: status, completion, due date, overdue, blocked, enrollment source. */
export async function getPublicApiLearningPathReportService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return getPathReportService(managed.path.id, managed.actorId, managed.orgRoles);
}

/** The path report as a CSV file, the same table as the dashboard export; tutors and admins only. */
export async function exportPublicApiLearningPathReportService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return exportPathReportCsvService(managed.path.id, managed.actorId, managed.orgRoles);
}
