import type { DbOrTxClient } from '@cio/db/drizzle';
import type { TCourseCompletionRecord, TGroupmember } from '@cio/db/types';
import { getOrgCourseGroups, getEnrollOnlyInLearningPathCourses } from '@cio/db/queries/course';
import {
  addCohortMember,
  createCohortCourseGroup,
  getCohortById,
  getExistingCohortMembers,
  listCohortCourseLinks,
  type TCohortMember
} from '@cio/db/queries/cohort';
import { enrollUsersInCourseGroups, getGroupMemberByGroupAndProfile } from '@cio/db/queries/group';
import {
  bulkInsertDirectCourseGrants,
  getOrgLearningPathsByIds,
  grantCourseAccess
} from '@cio/db/queries/learning-path';
import { ROLE } from '@cio/utils/constants';
import { membershipKey } from '@cio/utils/functions';

import { enrollProfileCore } from '../learning-path/enroll-profile-core';

export interface TInviteEnrollmentParams {
  courseIds: string[];
  cohortIds: string[];
  pathIds: string[];
  organizationId: string;
  profileId: string;
  email: string;
  roleId: number;
  grantedByProfileId?: string;
  assertCapacity?: (organizationId: string, additional: number, tx: DbOrTxClient) => Promise<unknown>;
  ensureCompliance?: (
    courseIds: string[],
    profileIds: string[],
    tx: DbOrTxClient
  ) => Promise<{ createdRecords: TCourseCompletionRecord[] }>;
}

export interface TInviteEnrollmentResult {
  enrolledCount: number;
  skippedPathOnlyCourseIds: string[];
  enrolledPathIds: string[];
  enrolledMembers: TGroupmember[];
  complianceRecords: TCourseCompletionRecord[];
  cohortMembers: TCohortMember[];
}

/** No-op capacity check for callers that enforce the student limit themselves. */
async function defaultAssertCapacity(): Promise<void> {}

/**
 * The organization's course links of these cohorts, each with its enrollment group. A link made before links owned a
 * group gets one here, so the invitee lands in the cohort's group instead of the course's Direct group.
 */
async function listInviteCohortLinks(organizationId: string, cohortIds: string[], tx: DbOrTxClient) {
  const links: Array<{ cohortId: string; courseId: string; groupId: string; directGroupId: string | null }> = [];

  for (const cohortId of cohortIds) {
    const cohort = await getCohortById(cohortId);
    const cohortLinks = await listCohortCourseLinks(cohortId, tx);

    for (const link of cohortLinks) {
      if (link.organizationId !== organizationId) continue;

      const groupId =
        link.groupId ??
        (await createCohortCourseGroup({ id: link.id, organizationId, name: cohort?.name ?? 'Cohort' }, tx));
      links.push({ cohortId, courseId: link.courseId, groupId, directGroupId: link.directGroupId });
    }
  }

  return links;
}

/**
 * Shared invite enrollment used by the API accept flow and the SSO/token-auth
 * hooks so every entry point creates the same rows. Runs in the caller-supplied
 * transaction. Direct courses skip path-only ids (audit-trailed), cohorts
 * grant COHORT provenance to STUDENT members only, paths always grant to
 * STUDENT members via the core primitive.
 */
export async function enrollOrganizationInviteUserCore(
  tx: DbOrTxClient,
  params: TInviteEnrollmentParams
): Promise<TInviteEnrollmentResult> {
  let enrolledCount = 0;
  let skippedPathOnlyCourseIds: string[] = [];
  const enrolledPathIds: string[] = [];
  const enrolledMembers: TGroupmember[] = [];
  const complianceRecords: TCourseCompletionRecord[] = [];
  const cohortMembers: TCohortMember[] = [];
  const assertCapacity = params.assertCapacity ?? defaultAssertCapacity;
  const ensureCompliance = params.ensureCompliance;

  if (params.courseIds.length > 0) {
    const pathOnlyCourses = await getEnrollOnlyInLearningPathCourses(params.courseIds, tx);
    skippedPathOnlyCourseIds = pathOnlyCourses.map((course) => course.id);
    const pathOnlyIds = new Set(skippedPathOnlyCourseIds);
    const directCourseIds = params.courseIds.filter((courseId) => !pathOnlyIds.has(courseId));

    if (directCourseIds.length > 0) {
      const courseGroupMappings = await getOrgCourseGroups(params.organizationId, directCourseIds, tx);
      const courseGroupIds = courseGroupMappings.map((mapping) => mapping.groupId).filter(Boolean) as string[];

      const courseMembers = await enrollUsersInCourseGroups(
        courseGroupIds,
        [{ profileId: params.profileId, email: params.email }],
        params.roleId,
        tx
      );
      enrolledMembers.push(...courseMembers);
      enrolledCount += courseMembers.length;

      if (params.roleId === ROLE.STUDENT) {
        await bulkInsertDirectCourseGrants(
          {
            groupIds: courseGroupIds,
            profileIds: [params.profileId],
            courseIds: directCourseIds,
            source: 'ORG_AUDIENCE',
            grantedByProfileId: params.grantedByProfileId
          },
          tx
        );
      }

      if (ensureCompliance) {
        const enrollment = await ensureCompliance(directCourseIds, [params.profileId], tx);
        complianceRecords.push(...enrollment.createdRecords);
      }
    }
  }

  if (params.cohortIds.length > 0) {
    const existingCohortMemberships = await getExistingCohortMembers(
      params.cohortIds.map((cohortId) => ({ cohortId, profileId: params.profileId })),
      tx
    );
    const cohortIdsToInsert = params.cohortIds.filter(
      (cohortId) => !existingCohortMemberships.has(membershipKey(cohortId, params.profileId))
    );

    for (const cohortId of cohortIdsToInsert) {
      const cohortMember = await addCohortMember(
        {
          cohortId,
          roleId: params.roleId,
          profileId: params.profileId,
          email: params.email
        },
        tx
      );
      cohortMembers.push(cohortMember);
    }

    const cohortLinks = await listInviteCohortLinks(params.organizationId, params.cohortIds, tx);
    const pathOnly = await getEnrollOnlyInLearningPathCourses(
      [...new Set(cohortLinks.map((link) => link.courseId))],
      tx
    );
    const pathOnlyIds = new Set(pathOnly.map((course) => course.id));
    skippedPathOnlyCourseIds = [...new Set([...skippedPathOnlyCourseIds, ...pathOnlyIds])];
    const allowedLinks = cohortLinks.filter((link) => !pathOnlyIds.has(link.courseId));
    const isStudent = params.roleId === ROLE.STUDENT;
    const cohortGroupIds = [
      ...new Set(
        allowedLinks.flatMap((link) =>
          isStudent || !link.directGroupId ? [link.groupId] : [link.groupId, link.directGroupId]
        )
      )
    ];

    if (cohortGroupIds.length > 0) {
      const cohortCourseMembers = await enrollUsersInCourseGroups(
        cohortGroupIds,
        [{ profileId: params.profileId, email: params.email }],
        params.roleId,
        tx
      );
      enrolledMembers.push(...cohortCourseMembers);
      enrolledCount += cohortCourseMembers.length;

      const courseIdsNeedingRecords = [...new Set(allowedLinks.map((link) => link.courseId))].filter(
        (courseId) => !params.courseIds.includes(courseId)
      );

      if (ensureCompliance && courseIdsNeedingRecords.length > 0) {
        const enrollment = await ensureCompliance(courseIdsNeedingRecords, [params.profileId], tx);
        complianceRecords.push(...enrollment.createdRecords);
      }
    }

    if (isStudent) {
      // One grant per cohort link so removing the learner from one cohort revokes only that cohort's grants.
      for (const link of allowedLinks) {
        const groupMember = await getGroupMemberByGroupAndProfile(link.groupId, params.profileId, tx);

        if (groupMember?.roleId !== ROLE.STUDENT) {
          continue;
        }

        await grantCourseAccess(
          {
            groupmemberId: groupMember.id,
            courseId: link.courseId,
            profileId: params.profileId,
            source: 'COHORT',
            cohortId: link.cohortId,
            grantedByProfileId: params.grantedByProfileId
          },
          tx
        );
      }
    }
  }

  if (params.pathIds.length > 0) {
    const paths = await getOrgLearningPathsByIds(params.organizationId, params.pathIds, tx);

    for (const path of paths) {
      await enrollProfileCore(
        { id: path.id, sequentialUnlock: path.sequentialUnlock, organizationId: path.organizationId },
        {
          profileId: params.profileId,
          email: params.email,
          roleId: ROLE.STUDENT,
          grantedByProfileId: params.grantedByProfileId
        },
        tx,
        assertCapacity
      );
      enrolledCount += 1;
      enrolledPathIds.push(path.id);
    }
  }

  return {
    enrolledCount,
    skippedPathOnlyCourseIds,
    enrolledPathIds,
    enrolledMembers,
    complianceRecords,
    cohortMembers
  };
}
