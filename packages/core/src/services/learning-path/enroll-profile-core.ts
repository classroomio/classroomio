import type { DbOrTxClient } from '@cio/db/drizzle';
import { lockAccountRoot } from '@cio/db/queries/limits';
import {
  addMemberSource,
  enrollBulkMember,
  enrollMember,
  enrollRuleMember,
  initializeMemberCourseProgress,
  listLearningPathCourses,
  ensureLearningPathCourseGrants,
  lockLearningPathMemberSources,
  lockOrgLearningPathMembers
} from '@cio/db/queries/learning-path';
import {
  createOrganizationMember,
  getOrganizationMemberIdByOrgAndProfile,
  getUserOrgRolesMap
} from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import type { TLearningPathMember, TLearningPathMemberSourceKind } from '@cio/db/types';
import { env } from '../../config/env';
import type { StudentSeatRequest } from '../organization/student-capacity';

/** Seat check run before a student joins the org; people already holding a learner seat in the account take none. */
export type AssertStudentCapacity = (
  organizationId: string,
  request: StudentSeatRequest,
  tx: DbOrTxClient
) => Promise<unknown>;

/**
 * True on a self-hosted install when the profile is an admin or tutor of some organization. Single-org
 * self-hosted installs never give a team member a student membership; cloud tenancy allows both (admin of one
 * org, student of another), so this is always false in the cloud.
 */
export async function isSelfHostedTeamMemberElsewhere(profileId: string, tx: DbOrTxClient): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED !== 'true') return false;

  const orgRoles = await getUserOrgRolesMap(profileId, tx);

  return Object.values(orgRoles).some((roleId) => roleId === ROLE.ADMIN || roleId === ROLE.TUTOR);
}

export interface EnrollCorePath {
  id: string;
  sequentialUnlock: boolean;
  organizationId: string;
}

export class EnrollmentRuleRemovedError extends Error {
  readonly ruleId: string;

  constructor(ruleId: string) {
    super(`Enrollment rule ${ruleId} is no longer live`);
    this.name = 'EnrollmentRuleRemovedError';
    this.ruleId = ruleId;
  }
}

export interface EnrollCoreInput {
  profileId: string;
  email?: string | null;
  roleId: number;
  grantedByProfileId?: string;
  /** How the member got in; defaults to an admin adding them directly. */
  source?: TLearningPathMemberSourceKind;
  /** Required with `source: 'RULE'`. */
  ruleId?: string;
}

/**
 * Core enrollment primitive shared by the API sync path, the queued
 * bulk-enroll worker and enrollment rules. Ensures org membership (skipping org team members only
 * on self-hosted installs), upserts the path member, records how they got in, initializes progress
 * cache, and always grants path courses to STUDENT members. Tutors get the
 * path membership and progress cache but no course grants.
 *
 * Quota enforcement is injected so the API can fire milestone notifications
 * while the worker uses a silent locked check.
 */
export async function enrollProfileCore(
  path: EnrollCorePath,
  input: EnrollCoreInput & { source: 'RULE' },
  tx: DbOrTxClient,
  assertCapacity: AssertStudentCapacity
): Promise<TLearningPathMember | null>;
export async function enrollProfileCore(
  path: EnrollCorePath,
  input: EnrollCoreInput,
  tx: DbOrTxClient,
  assertCapacity: AssertStudentCapacity
): Promise<TLearningPathMember>;
export async function enrollProfileCore(
  path: EnrollCorePath,
  input: EnrollCoreInput,
  tx: DbOrTxClient,
  assertCapacity: AssertStudentCapacity,
  options: { enqueuedAt: string }
): Promise<TLearningPathMember | null>;
export async function enrollProfileCore(
  path: EnrollCorePath,
  input: EnrollCoreInput,
  tx: DbOrTxClient,
  assertCapacity: AssertStudentCapacity,
  options?: { enqueuedAt?: string }
): Promise<TLearningPathMember | null> {
  await lockAccountRoot(path.organizationId, tx);
  await lockOrgLearningPathMembers(path.organizationId, tx);
  await lockLearningPathMemberSources(path.id, input.profileId, tx);

  const memberData = {
    learningPathId: path.id,
    profileId: input.profileId,
    email: input.email ?? null,
    roleId: input.roleId,
    status: 'NOT_STARTED' as const
  };
  let member: TLearningPathMember | null;

  if (options?.enqueuedAt) {
    member = await enrollBulkMember(memberData, options.enqueuedAt, tx);
  } else if (input.source === 'RULE') {
    member = await enrollRuleMember(memberData, tx);
  } else {
    member = await enrollMember(memberData, tx);
  }

  // A removal that landed after the bulk enqueue stands: report, don't resurrect.
  if (!member) {
    return null;
  }

  const sourceLive = await addMemberSource(
    { memberId: member.id, source: input.source ?? 'DIRECT', ruleId: input.ruleId },
    tx
  );

  if (sourceLive === false) {
    throw new EnrollmentRuleRemovedError(input.ruleId ?? '');
  }

  if (member.roleId === ROLE.STUDENT) {
    const orgMemberId = await getOrganizationMemberIdByOrgAndProfile(path.organizationId, input.profileId, tx);

    if (!orgMemberId) {
      const isTeamMemberElsewhere = await isSelfHostedTeamMemberElsewhere(input.profileId, tx);

      if (!isTeamMemberElsewhere) {
        const seatCandidates = [{ profileId: input.profileId }];
        await assertCapacity(path.organizationId, seatCandidates, tx);
        await createOrganizationMember(
          {
            organizationId: path.organizationId,
            roleId: ROLE.STUDENT,
            profileId: input.profileId,
            verified: true
          },
          tx
        );
      }
    }
  }

  const courses = await listLearningPathCourses(path.id, tx, { includeHidden: true });

  await initializeMemberCourseProgress(
    member.id,
    courses.map((course) => ({ id: course.id, order: course.order })),
    path.sequentialUnlock,
    tx
  );

  if (member.roleId === ROLE.STUDENT) {
    const courseIds = courses.map((course) => course.courseId);
    await ensureLearningPathCourseGrants(path.id, input.profileId, input.grantedByProfileId, tx, courseIds);
  }

  return member;
}
