import { emitCohortMemberWebhookEvent, emitOrganizationMemberWebhookEvent } from '@cio/core/services/webhook/emit';
import type { TOrganizationmember } from '@cio/db/types';
import type { TCohortMember } from '@cio/db/queries/cohort';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { isUniqueConstraintViolation } from '@cio/utils/errors';
import {
  type TCreateCohort,
  type TUpdateCohort,
  type TAddCourseToCohort,
  type TAddCohortMembers,
  type TUpdateCohortMember,
  type TCreateCohortNewsfeed,
  type TUpdateCohortNewsfeed,
  type TUpdateCohortReaction,
  type TCreateCohortNewsfeedComment
} from '@cio/utils/validation/cohort';
import {
  addCourseToCohort,
  addCohortMember,
  countCohortNewsfeedComments,
  countCohortsByOrgForProfile,
  countCoursesByCohort,
  createCohortWithCreatorMembership,
  createCohortNewsfeed as createCohortNewsfeedQuery,
  createCohortNewsfeedComment as createCohortNewsfeedCommentQuery,
  deleteCohort as deleteCohortQuery,
  deleteCohortNewsfeed as deleteCohortNewsfeedQuery,
  deleteCohortNewsfeedComment as deleteCohortNewsfeedCommentQuery,
  getEnrolledCohortsByProfile,
  getCohortById,
  getCohortMemberByEmail,
  getCohortMemberById,
  findCohortMemberRowByProfileId,
  getCohortMemberByProfileId,
  getCohortMembers,
  getCohortNewsfeed,
  getCohortNewsfeedById,
  getCohortNewsfeedCommentById,
  getCohortNewsfeedComments,
  getCohortsByOrgForProfile,
  getCoursesByCohort,
  getCohortMemberRole,
  insertCohortMemberIfAbsent,
  isCohortCourse,
  isCohortMember,
  isOrgAdminByCohortId,
  listCohortEnrollmentMembers,
  removeCourseFromCohort,
  removeCohortMember,
  updateCohort as updateCohortQuery,
  updateCohortMember as updateCohortMemberQuery,
  updateCohortNewsfeed as updateCohortNewsfeedQuery,
  updateCohortNewsfeedReaction,
  getPaginatedCohortPeople,
  type PaginatedCohortPeopleOptions,
  type TCohortListFilters,
  type TCohortListPage
} from '@cio/db/queries/cohort';
import {
  createCohortCourseGroup,
  deleteGroupById,
  getCohortCourseLink,
  listCohortCourseLinks,
  moveLinkEnrollmentsToDirect
} from '@cio/db/queries/cohort';
import { getCourseById } from '@cio/db/queries/course/course';
import { getAddableOrgCourses, getCourseOrgInfo } from '@cio/db/queries/course';
import { getGroupMemberByGroupAndProfile, insertGroupMembersOnConflictDoNothing } from '@cio/db/queries/group';
import { grantCourseAccess, revokeCohortGrants } from '@cio/db/queries/learning-path';
import { recordDirectCourseGrantsBulk } from '@api/services/course/enrollment-grants';
import { getProfileByEmail, getProfileById } from '@cio/db/queries/auth';
import {
  getOrgMembersByProfileIds,
  getOrganizationMemberIdByOrgAndProfile,
  hasLapsedStudentInvite,
  insertOrganizationMembersOnConflictDoNothing,
  listActiveOrganizationRoles,
  selectOrganizationMemberByOrgAndNormalizedEmail,
  updateOrganizationMemberById
} from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import type { TAddableCoursesQuery } from '@cio/utils/validation/course';
import { assertCourseAllowsDirectStudentAdd, filterOutPathOnlyCourseIds } from '@api/services/course/path-gate';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { assertStudentCapacityOrThrow, notifyStudentMilestone } from '../organization/student-limit';
import type { StudentMilestoneNotification } from '../organization/student-limit';
import type { TGroupmember } from '@cio/db/types';
import type { TEventSource } from '@cio/core/services/posthog';
import { captureLearnersEnrolled } from '@api/services/product-events';
import { shiftCohortCourseSchedule } from './schedule';
import { listCohortCourseGroups, staffGroupIds } from './course-groups';

type CohortMemberEnrollment = {
  profileId: string;
  email: string | null;
  roleId: number;
};

function isCohortStaffRole(roleId: number) {
  return roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
}

type CohortStudentEnrollment = {
  enrolled: number;
  milestone: StudentMilestoneNotification | null;
  enrolledMembers: TGroupmember[];
  createdOrganizationMembers: TOrganizationmember[];
};

const NO_COHORT_STUDENT_ENROLLMENT: CohortStudentEnrollment = {
  enrolled: 0,
  milestone: null,
  enrolledMembers: [],
  createdOrganizationMembers: []
};

async function announceCohortStudentEnrollment(
  organizationId: string,
  source: TEventSource,
  enrollment: CohortStudentEnrollment
) {
  captureLearnersEnrolled(enrollment.enrolledMembers, 'cohort', source);

  for (const createdMember of enrollment.createdOrganizationMembers) {
    await emitOrganizationMemberWebhookEvent('organization.member.added', organizationId, createdMember);
  }

  if (enrollment.milestone) {
    notifyStudentMilestone(enrollment.milestone).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }
}

/**
 * Enrolls cohort STUDENT members into the groups of the given (non-path-only)
 * courses with COHORT grants. Inside a caller's transaction it returns the
 * enrollment for the caller to announce after commit; standalone, it
 * announces it here after commit.
 */
async function enrollCohortStudentsInGroups(
  organizationId: string,
  groupIds: string[],
  members: CohortMemberEnrollment[],
  courseIds: string[],
  cohortId: string,
  source: TEventSource,
  dbClient?: DbOrTxClient
): Promise<CohortStudentEnrollment> {
  const { allowedCourseIds } = await filterOutPathOnlyCourseIds(courseIds, dbClient ?? db);

  if (allowedCourseIds.length === 0) {
    return NO_COHORT_STUDENT_ENROLLMENT;
  }

  const studentMembers = members.filter((member) => member.profileId && member.roleId === ROLE.STUDENT);
  const uniqueGroupIds = [...new Set(groupIds)];

  if (studentMembers.length === 0 || uniqueGroupIds.length === 0) {
    return NO_COHORT_STUDENT_ENROLLMENT;
  }

  const studentProfileIds = studentMembers
    .map((member) => member.profileId)
    .filter((profileId): profileId is string => Boolean(profileId));
  const existingMembers = await getOrgMembersByProfileIds(organizationId, studentProfileIds, dbClient ?? db);
  const existingMemberProfileIds = new Set(existingMembers.map((member) => member.profileId));
  const newStudentProfileIds = new Set(
    studentProfileIds.filter((profileId) => !existingMemberProfileIds.has(profileId))
  );

  const organizationMemberRows = studentMembers.map((member) => ({
    organizationId,
    roleId: ROLE.STUDENT,
    profileId: member.profileId,
    email: member.email?.trim() || undefined,
    verified: true
  }));

  const groupMemberRows = uniqueGroupIds.flatMap((groupId) =>
    studentMembers.map((member) => ({
      groupId,
      roleId: ROLE.STUDENT,
      profileId: member.profileId,
      email: member.email?.trim() || undefined
    }))
  );

  let studentMilestoneNotification: StudentMilestoneNotification | null = null;
  let createdOrganizationMembers: TOrganizationmember[] = [];

  let enrolledMembers: TGroupmember[] = [];

  const run = async (tx: DbOrTxClient) => {
    studentMilestoneNotification = await assertStudentCapacityOrThrow(organizationId, newStudentProfileIds.size, tx, {
      deferNotification: true
    });
    createdOrganizationMembers = await insertOrganizationMembersOnConflictDoNothing(organizationMemberRows, tx);
    enrolledMembers = await insertGroupMembersOnConflictDoNothing(groupMemberRows, tx);
    await recordDirectCourseGrantsBulk(
      {
        groupIds: uniqueGroupIds,
        profileIds: studentProfileIds,
        courseIds: allowedCourseIds,
        source: 'COHORT',
        cohortId
      },
      tx
    );
  };

  if (dbClient && dbClient !== db) {
    await run(dbClient);
  } else {
    await db.transaction(run);
  }

  const enrollment: CohortStudentEnrollment = {
    enrolled: groupMemberRows.length,
    milestone: studentMilestoneNotification,
    enrolledMembers,
    createdOrganizationMembers
  };

  if (dbClient && dbClient !== db) {
    return enrollment;
  }

  await announceCohortStudentEnrollment(organizationId, source, enrollment);

  return { ...enrollment, milestone: null };
}

/**
 * Gives a cohort student the org membership their access needs. A pending student row for their email is linked
 * to their account, as accepting its invite would. A pending team invite is refused: linking it would make them staff.
 */
async function ensureCohortStudentOrgMembership(
  organizationId: string,
  student: { profileId: string; email: string | null },
  tx: DbOrTxClient
): Promise<{
  studentMilestoneNotification: StudentMilestoneNotification | null;
  createdOrgMember: TOrganizationmember | null;
}> {
  if (await getOrganizationMemberIdByOrgAndProfile(organizationId, student.profileId, tx)) {
    return { studentMilestoneNotification: null, createdOrgMember: null };
  }

  const email =
    student.email?.toLowerCase().trim() || (await getProfileById(student.profileId, tx))?.email?.toLowerCase().trim();
  const rowForEmail = email ? await selectOrganizationMemberByOrgAndNormalizedEmail(tx, organizationId, email) : null;

  if (rowForEmail) {
    if (rowForEmail.profileId) {
      throw new AppError(`${email} belongs to another account in this organization`, ErrorCodes.CONFLICT, 409);
    }
    if (rowForEmail.roleId !== ROLE.STUDENT) {
      throw new AppError(
        `${email} has a pending team invite. Cancel it, or wait until it is accepted, before adding them as a student`,
        ErrorCodes.CONFLICT,
        409
      );
    }

    const studentMilestoneNotification = (await hasLapsedStudentInvite(organizationId, rowForEmail.id, tx))
      ? await assertStudentCapacityOrThrow(organizationId, 1, tx, { deferNotification: true })
      : null;
    await updateOrganizationMemberById(tx, rowForEmail.id, { profileId: student.profileId, verified: true });

    return { studentMilestoneNotification, createdOrgMember: null };
  }

  const studentMilestoneNotification = await assertStudentCapacityOrThrow(organizationId, 1, tx, {
    deferNotification: true
  });
  const [createdOrgMember] = await insertOrganizationMembersOnConflictDoNothing(
    [{ organizationId, roleId: ROLE.STUDENT, profileId: student.profileId, email, verified: true }],
    tx
  );

  return { studentMilestoneNotification, createdOrgMember: createdOrgMember ?? null };
}

async function enrollCohortStaffInCourseGroups(
  organizationId: string,
  groupIds: string[],
  members: CohortMemberEnrollment[],
  dbClient: DbOrTxClient
) {
  const cohortStaff = members.filter((member) => member.profileId && isCohortStaffRole(member.roleId));
  const uniqueGroupIds = [...new Set(groupIds)];

  if (uniqueGroupIds.length === 0 || cohortStaff.length === 0) {
    return;
  }

  const profileIds = cohortStaff.map((member) => member.profileId);
  const organizationRoles = await listActiveOrganizationRoles(organizationId, profileIds, dbClient);
  const organizationStaffIds = new Set(
    organizationRoles.filter((member) => isCohortStaffRole(member.roleId)).map((member) => member.profileId)
  );
  const staff = cohortStaff.filter((member) => organizationStaffIds.has(member.profileId));

  if (staff.length === 0) {
    return;
  }

  const membershipRows = uniqueGroupIds.flatMap((groupId) =>
    staff.map((member) => ({
      groupId,
      roleId: member.roleId,
      profileId: member.profileId,
      email: member.email ?? undefined
    }))
  );

  await insertGroupMembersOnConflictDoNothing(membershipRows, dbClient);
}

// ─── Cohort CRUD ─────────────────────────────────────────────────────────────

export async function createCohort(organizationId: string, profileId: string, data: TCreateCohort) {
  try {
    const description = data.description?.trim() || `A cohort for ${data.name}`;

    return createCohortWithCreatorMembership(
      {
        organizationId,
        createdByProfileId: profileId,
        name: data.name,
        description,
        coverImage: data.coverImage
      },
      profileId
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create cohort',
      ErrorCodes.COHORT_CREATE_FAILED,
      500
    );
  }
}

export async function getCohort(cohortId: string) {
  try {
    const cohort = await getCohortById(cohortId);
    if (!cohort) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }
    return cohort;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to get cohort',
      ErrorCodes.COHORT_NOT_FOUND,
      500
    );
  }
}

export async function listOrgCohorts(organizationId: string, profileId: string) {
  try {
    return getCohortsByOrgForProfile(organizationId, profileId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohorts',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function listOrgCohortsPage(
  organizationId: string,
  profileId: string,
  query: TCohortListPage & TCohortListFilters
) {
  const { page, limit, ...filters } = query;
  const [items, total] = await Promise.all([
    getCohortsByOrgForProfile(organizationId, profileId, { page, limit }, filters),
    countCohortsByOrgForProfile(organizationId, profileId, filters)
  ]);

  return { items, total };
}

export async function updateCohort(cohortId: string, data: TUpdateCohort) {
  try {
    const updated = await updateCohortQuery(cohortId, data);
    if (!updated) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }
    return updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update cohort',
      ErrorCodes.COHORT_UPDATE_FAILED,
      500
    );
  }
}

/**
 * Deletes a cohort. Students who reached its courses through it stay enrolled in those courses (moved to each course's
 * Direct group) with their progress, as when a course is unlinked.
 */
export async function deleteCohort(cohortId: string) {
  try {
    const deleted = await db.transaction(async (tx) => {
      const links = await listCohortCourseLinks(cohortId, tx);
      const removed = await deleteCohortQuery(cohortId, tx);
      for (const link of links) {
        await releaseLinkEnrollments(link.groupId, link.directGroupId, tx);
      }

      return removed;
    });
    if (!deleted) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete cohort',
      ErrorCodes.COHORT_DELETE_FAILED,
      500
    );
  }
}

// ─── Cohort Members ──────────────────────────────────────────────────────────

export async function listCohortMembers(cohortId: string) {
  try {
    return getCohortMembers(cohortId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohort members',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Records COHORT provenance grants for a STUDENT profile across a cohort's courses. Tutors and admins are skipped: staff access is role-based.
 * The caller enrolls the groupmember rows; this records why, both so People
 * views can show the cohort source and permission checks can tell cohort
 * access apart from standalone access. Idempotent via the grant upsert.
 */
export async function ensureCohortCourseGrants(
  cohortId: string,
  profileId: string,
  grantedByProfileId: string | undefined,
  dbClient: DbOrTxClient,
  courseIds: string[]
): Promise<void> {
  if (courseIds.length === 0) {
    return;
  }

  const cohortMember = await getCohortMemberByProfileId(cohortId, profileId, dbClient);

  if (!cohortMember || cohortMember.roleId !== ROLE.STUDENT) {
    return;
  }

  const { allowedCourseIds } = await filterOutPathOnlyCourseIds(courseIds, dbClient);

  if (allowedCourseIds.length === 0) {
    return;
  }

  const allowedCourseIdSet = new Set(allowedCourseIds);
  const courseGroups = (await listCohortCourseGroups(cohortId, dbClient)).filter((courseGroup) =>
    allowedCourseIdSet.has(courseGroup.courseId)
  );

  for (const entry of courseGroups) {
    const groupMember = await getGroupMemberByGroupAndProfile(entry.groupId, profileId, dbClient);

    // Grants are a STUDENT ledger: a TUTOR/ADMIN row in the course group
    // already has access through its role and must not carry a COHORT grant.
    if (groupMember?.roleId === ROLE.STUDENT) {
      await grantCourseAccess(
        {
          groupmemberId: groupMember.id,
          courseId: entry.courseId,
          profileId,
          source: 'COHORT',
          cohortId,
          grantedByProfileId
        },
        dbClient
      );
    }
  }
}

export async function listPaginatedCohortPeople(cohortId: string, query: PaginatedCohortPeopleOptions) {
  try {
    const { items, total } = await getPaginatedCohortPeople(cohortId, query);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit)
      }
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohort people',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function addCohortMembers(
  cohortId: string,
  data: TAddCohortMembers,
  actorProfileId: string | null = null
) {
  const { results, skippedPathOnlyCourseIds } = await addCohortMembersWithCourseGate(
    cohortId,
    data,
    'dashboard',
    actorProfileId
  );

  const added = results
    .filter((r) => r.status === 'fulfilled')
    .map((r) => (r as PromiseFulfilledResult<unknown>).value);
  const errors = results
    .filter((r) => r.status === 'rejected')
    .map((r) => (r as PromiseRejectedResult).reason?.message || 'Unknown error');

  return { added, errors, skippedPathOnlyCourseIds };
}

/** One settled result per `data.members` entry, in request order. */
export async function addCohortMembersSettled(
  cohortId: string,
  data: TAddCohortMembers,
  source: TEventSource = 'dashboard',
  actorProfileId: string | null = null
) {
  const { results } = await addCohortMembersWithCourseGate(cohortId, data, source, actorProfileId);

  return results;
}

/**
 * Adds cohort members, enrolling students only in the cohort courses that are
 * not path-only, and reports the path-only courses it skipped.
 */
async function addCohortMembersWithCourseGate(
  cohortId: string,
  data: TAddCohortMembers,
  source: TEventSource,
  actorProfileId: string | null
) {
  try {
    const cohort = await getCohortById(cohortId);
    if (!cohort) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    const courseGroups = await listCohortCourseGroups(cohortId);
    const { allowedCourseIds, skippedPathOnlyCourseIds } = await filterOutPathOnlyCourseIds(
      courseGroups.map((courseGroup) => courseGroup.courseId)
    );
    const allowedCourseIdSet = new Set(allowedCourseIds);
    const cohortStaffGroupIds = staffGroupIds(courseGroups);
    const studentCourseGroupIds = courseGroups
      .filter((courseGroup) => allowedCourseIdSet.has(courseGroup.courseId))
      .map((courseGroup) => courseGroup.groupId);

    const results = await Promise.allSettled(
      data.members.map(async ({ profileId: providedProfileId, email, roleId }) => {
        const profile = !providedProfileId && email ? await getProfileByEmail(email) : null;
        const profileId = providedProfileId ?? profile?.id ?? null;
        const normalizedEmail = email?.toLowerCase().trim() ?? profile?.email ?? null;

        // A student already in the cohort with no org membership (added before every add created one) is
        // repaired instead of refused: re-adding them creates the missing membership.
        let studentToRepair: TCohortMember | null = null;

        if (profileId || normalizedEmail) {
          const existing = profileId
            ? await findCohortMemberRowByProfileId(cohortId, profileId)
            : await getCohortMemberByEmail(cohortId, normalizedEmail!);
          if (existing) {
            const isRepairable =
              existing.roleId === ROLE.STUDENT &&
              roleId === ROLE.STUDENT &&
              existing.profileId &&
              !(await getOrganizationMemberIdByOrgAndProfile(cohort.organizationId, existing.profileId));

            if (!isRepairable) {
              throw new AppError(
                `${email ?? profileId} is already a member of this cohort`,
                ErrorCodes.MEMBER_ALREADY_IN_COHORT,
                409
              );
            }

            studentToRepair = existing;
          }
        }

        if (!profileId && !email) {
          throw new AppError(
            'Either profileId or email must be provided for each member',
            ErrorCodes.VALIDATION_ERROR,
            400
          );
        }

        const transactionResult = await db.transaction(async (tx) => {
          let studentMilestoneNotification: StudentMilestoneNotification | null = null;
          let enrolledMembers: TGroupmember[] = [];
          let createdOrgMembers: TOrganizationmember[] = [];
          const member =
            studentToRepair ??
            (await addCohortMember(
              {
                cohortId,
                profileId,
                roleId,
                email: normalizedEmail ?? undefined
              },
              tx
            ));

          // The org membership is what grants cohort access, so it is created even when the cohort has no courses.
          if (member && member.roleId === ROLE.STUDENT && member.profileId) {
            const validCourseGroupIds = studentCourseGroupIds;

            const orgMembership = await ensureCohortStudentOrgMembership(
              cohort.organizationId,
              { profileId: member.profileId, email: normalizedEmail },
              tx
            );
            studentMilestoneNotification = orgMembership.studentMilestoneNotification;
            createdOrgMembers = orgMembership.createdOrgMember ? [orgMembership.createdOrgMember] : [];

            if (validCourseGroupIds.length > 0) {
              enrolledMembers = await insertGroupMembersOnConflictDoNothing(
                validCourseGroupIds.map((groupId) => ({
                  groupId,
                  roleId: ROLE.STUDENT,
                  profileId: member.profileId,
                  email: normalizedEmail ?? undefined
                })),
                tx
              );

              await ensureCohortCourseGrants(
                cohortId,
                member.profileId,
                actorProfileId ?? undefined,
                tx,
                allowedCourseIds
              );
            }
          }

          if (member?.profileId && (member.roleId === ROLE.ADMIN || member.roleId === ROLE.TUTOR)) {
            await enrollCohortStaffInCourseGroups(
              cohort.organizationId,
              cohortStaffGroupIds,
              [
                {
                  profileId: member.profileId,
                  email: normalizedEmail,
                  roleId: member.roleId
                }
              ],
              tx
            );
          }

          return { member, studentMilestoneNotification, enrolledMembers, createdOrgMembers };
        });

        captureLearnersEnrolled(transactionResult.enrolledMembers, 'cohort', source);

        if (transactionResult.studentMilestoneNotification) {
          notifyStudentMilestone(transactionResult.studentMilestoneNotification).catch((error) => {
            console.error('notifyStudentMilestone error:', error);
          });
        }

        for (const createdOrgMember of transactionResult.createdOrgMembers) {
          await emitOrganizationMemberWebhookEvent(
            'organization.member.added',
            cohort.organizationId,
            createdOrgMember,
            actorProfileId
          );
        }

        if (transactionResult.member && !studentToRepair) {
          await emitCohortMemberWebhookEvent(
            'cohort.member.added',
            cohort.organizationId,
            cohortId,
            transactionResult.member,
            actorProfileId
          );
        }

        return transactionResult.member;
      })
    );

    return { results, skippedPathOnlyCourseIds };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to add cohort members',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Removes a member from a cohort and revokes their COHORT grants in one
 * transaction, scoped to the cohort so another cohort's member 404s.
 */
export async function removeCohortMemberService(
  cohortId: string,
  memberId: string,
  actorProfileId: string | null = null
) {
  try {
    const deleted = await db.transaction(async (tx) => {
      const removed = await removeCohortMember(cohortId, memberId, tx);

      if (!removed) {
        throw new AppError('Cohort member not found', ErrorCodes.COHORT_MEMBER_NOT_FOUND, 404);
      }

      if (removed.profileId) {
        await revokeCohortGrants(removed.cohortId, removed.profileId, tx);
      }

      return removed;
    });

    const cohort = await getCohortById(cohortId);
    if (cohort) {
      await emitCohortMemberWebhookEvent(
        'cohort.member.removed',
        cohort.organizationId,
        cohortId,
        deleted,
        actorProfileId
      );
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to remove cohort member',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Changes a member's role, scoped to the cohort so another cohort's member
 * 404s. Course access moves with the role in the same transaction: a member
 * promoted to cohort staff joins the cohort's course groups as staff, a
 * demoted student loses their COHORT grants, and a tutor made a student is
 * enrolled in the cohort's courses like a newly added student.
 */
export async function updateCohortMemberService(cohortId: string, memberId: string, data: TUpdateCohortMember) {
  try {
    const cohort = await getCohortById(cohortId);

    if (!cohort) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    const staffCourseGroupIds = isCohortStaffRole(data.roleId)
      ? staffGroupIds(await listCohortCourseGroups(cohortId))
      : [];

    const result = await db.transaction(async (tx) => {
      const member = await getCohortMemberById(cohortId, memberId, tx);

      if (!member) {
        throw new AppError('Cohort member not found', ErrorCodes.COHORT_MEMBER_NOT_FOUND, 404);
      }

      if (member.roleId === data.roleId) {
        return { updated: member, enrollment: null, orgMembership: null };
      }

      const updated = await updateCohortMemberQuery(cohortId, memberId, { roleId: data.roleId }, tx, member.roleId);

      if (!updated) {
        throw new AppError(
          "This member's role changed while you were editing. Refresh and try again.",
          ErrorCodes.CONFLICT,
          409
        );
      }

      if (!updated.profileId) {
        return { updated, enrollment: null, orgMembership: null };
      }

      if (!isCohortStaffRole(member.roleId) && isCohortStaffRole(updated.roleId)) {
        await enrollCohortStaffInCourseGroups(
          cohort.organizationId,
          staffCourseGroupIds,
          [{ profileId: updated.profileId, email: updated.email, roleId: updated.roleId }],
          tx
        );
      }

      if (member.roleId === ROLE.STUDENT) {
        await revokeCohortGrants(cohortId, updated.profileId, tx);

        return { updated, enrollment: null, orgMembership: null };
      }

      if (data.roleId !== ROLE.STUDENT) {
        return { updated, enrollment: null, orgMembership: null };
      }

      const orgMembership = await ensureCohortStudentOrgMembership(
        cohort.organizationId,
        { profileId: updated.profileId, email: updated.email ?? null },
        tx
      );

      const linkGroups = await listCohortCourseGroups(cohortId, tx);
      const { allowedCourseIds } = await filterOutPathOnlyCourseIds(
        linkGroups.map((courseGroup) => courseGroup.courseId),
        tx
      );
      const allowedCourseIdSet = new Set(allowedCourseIds);
      const groupIds = linkGroups
        .filter((courseGroup) => allowedCourseIdSet.has(courseGroup.courseId))
        .map((courseGroup) => courseGroup.groupId);
      const student = { profileId: updated.profileId, email: updated.email ?? null, roleId: ROLE.STUDENT };

      const enrollment = await enrollCohortStudentsInGroups(
        cohort.organizationId,
        groupIds,
        [student],
        allowedCourseIds,
        cohortId,
        'dashboard',
        tx
      );

      return { updated, enrollment, orgMembership };
    });

    if (result.orgMembership?.studentMilestoneNotification) {
      notifyStudentMilestone(result.orgMembership.studentMilestoneNotification).catch((error) => {
        console.error('notifyStudentMilestone error:', error);
      });
    }

    if (result.orgMembership?.createdOrgMember) {
      await emitOrganizationMemberWebhookEvent(
        'organization.member.added',
        cohort.organizationId,
        result.orgMembership.createdOrgMember
      );
    }

    if (result.enrollment) {
      await announceCohortStudentEnrollment(cohort.organizationId, 'dashboard', result.enrollment);
    }

    return result.updated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update cohort member',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function getEnrolledCohorts(profileId: string) {
  try {
    return getEnrolledCohortsByProfile(profileId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to get enrolled cohorts',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

// ─── Cohort Courses ──────────────────────────────────────────────────────────

/** The viewer's profile id when they are a student of the cohort, whose course list is limited to their own. */
async function studentViewerOfCohort(cohortId: string, profileId: string) {
  const roleId = await getCohortMemberRole(cohortId, profileId);

  return roleId === ROLE.STUDENT ? profileId : null;
}

export async function listCohortCoursesPage(cohortId: string, profileId: string, page: TCohortListPage) {
  const studentProfileId = await studentViewerOfCohort(cohortId, profileId);
  const [items, total] = await Promise.all([
    getCoursesByCohort(cohortId, studentProfileId, page),
    countCoursesByCohort(cohortId, studentProfileId)
  ]);

  return { items, total };
}

export async function listCohortCourses(cohortId: string, profileId: string) {
  try {
    const studentProfileId = await studentViewerOfCohort(cohortId, profileId);

    return getCoursesByCohort(cohortId, studentProfileId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohort courses',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Pages the courses this cohort can still add, for the add-courses picker:
 * ACTIVE courses in the cohort's org that are not already in the cohort and
 * not path-only (the add rejects those). Org admins see every course; other
 * cohort team members see the courses they belong to.
 */
export async function listAddableCohortCoursesService(cohortId: string, actorId: string, query: TAddableCoursesQuery) {
  const cohort = await getCohortById(cohortId);

  if (!cohort) {
    throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
  }

  const isOrgAdmin = await isOrgAdminByCohortId(cohortId, actorId);
  const { items, total } = await getAddableOrgCourses({
    orgId: cohort.organizationId,
    memberProfileId: isOrgAdmin ? undefined : actorId,
    excludePathOnly: true,
    excludeCohortId: cohortId,
    search: query.search,
    page: query.page,
    limit: query.limit
  });
  const totalPages = Math.ceil(total / query.limit);

  return { items, pagination: { page: query.page, limit: query.limit, total, totalPages } };
}

export async function addCourseToCohortService(
  cohortId: string,
  data: TAddCourseToCohort,
  source: TEventSource = 'dashboard'
) {
  try {
    const cohort = await getCohortById(cohortId);
    if (!cohort) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    // Checked before the path-only gate so another org's course reads as
    // missing instead of revealing how it is configured.
    const courseOrg = await getCourseOrgInfo(data.courseId);

    if (!courseOrg || courseOrg.organizationId !== cohort.organizationId) {
      throw new AppError('Course not found in this organization', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    await assertCourseAllowsDirectStudentAdd(data.courseId);

    const [course] = await getCourseById(data.courseId);
    if (!course) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    const { added, enrollment } = await db.transaction(async (tx) => {
      const alreadyAdded = await isCohortCourse(cohortId, data.courseId, tx);

      if (alreadyAdded) {
        throw new AppError('Course is already in this cohort', ErrorCodes.COURSE_ALREADY_IN_COHORT, 409);
      }

      const linked = await addCourseToCohort(
        cohortId,
        data.courseId,
        { startsAt: data.startsAt ?? null, endsAt: data.endsAt ?? null },
        tx
      );
      const linkGroupId = await createCohortCourseGroup(
        { id: linked.id, organizationId: cohort.organizationId, name: cohort.name },
        tx
      );
      const added = { ...linked, groupId: linkGroupId };
      const members = await listCohortEnrollmentMembers(cohortId, tx);
      const enrollmentRows = members.flatMap((member) =>
        member.profileId ? [{ profileId: member.profileId, email: member.email, roleId: member.roleId }] : []
      );
      const staffRows = enrollmentRows.filter((member) => isCohortStaffRole(member.roleId));
      const studentRows = enrollmentRows.filter((member) => member.roleId === ROLE.STUDENT);
      const staffGroups = course.groupId ? [linkGroupId, course.groupId] : [linkGroupId];
      await enrollCohortStaffInCourseGroups(cohort.organizationId, staffGroups, staffRows, tx);

      if (data.copyScheduleFromCohortId) {
        await shiftCohortCourseSchedule(
          cohortId,
          data.courseId,
          { fromCohortId: data.copyScheduleFromCohortId, shiftDays: data.shiftDays },
          tx
        );
      }

      if (studentRows.length > 0) {
        const enrollment = await enrollCohortStudentsInGroups(
          cohort.organizationId,
          [linkGroupId],
          studentRows,
          [data.courseId],
          cohortId,
          source,
          tx
        );

        return { added, enrollment };
      }

      return { added, enrollment: null };
    });

    // Announced only after commit, so a rolled-back add never emails admins.
    if (enrollment) {
      await announceCohortStudentEnrollment(cohort.organizationId, source, enrollment);
    }

    return added;
  } catch (error) {
    if (error instanceof AppError) throw error;

    // Two concurrent adds of the same course: the loser hits the unique link.
    if (isUniqueConstraintViolation(error)) {
      throw new AppError('Course is already in this cohort', ErrorCodes.COURSE_ALREADY_IN_COHORT, 409);
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to add course to cohort',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Moves a cohort link's students into the course's Direct group and deletes the link group once nothing is left in it.
 * Call after the `cohort_course` row is gone, or in the same transaction that removes it.
 */
async function releaseLinkEnrollments(linkGroupId: string | null, directGroupId: string | null, tx: DbOrTxClient) {
  if (!linkGroupId || !directGroupId) return;

  const remaining = await moveLinkEnrollmentsToDirect(linkGroupId, directGroupId, tx);
  if (remaining === 0) {
    await deleteGroupById(linkGroupId, tx);
  }
}

/**
 * Unlinks a course from a cohort. The cohort's students stay enrolled in the course (moved to its Direct group) with
 * their progress; the link's schedule overrides are removed.
 */
export async function removeCourseFromCohortService(cohortId: string, courseId: string) {
  try {
    const deleted = await db.transaction(async (tx) => {
      const link = await getCohortCourseLink(cohortId, courseId, tx);
      if (!link) return null;

      const [course] = await getCourseById(courseId, tx);
      const removed = await removeCourseFromCohort(cohortId, courseId, tx);
      await releaseLinkEnrollments(link.groupId, course?.groupId ?? null, tx);

      return removed;
    });
    if (!deleted) {
      throw new AppError('Course not found in cohort', ErrorCodes.NOT_FOUND, 404);
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to remove course from cohort',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

// ─── Cohort Newsfeed ─────────────────────────────────────────────────────────

export async function listCohortNewsfeed(cohortId: string, options: { cursor?: string; limit: number }) {
  try {
    return getCohortNewsfeed(cohortId, options);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohort newsfeed',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * The cohort member row that authors content for `profileId`. An org admin who has not
 * joined the cohort yet is added to it as an admin, mirroring how course feeds treat them.
 */
async function ensureCohortAuthorMemberId(cohortId: string, profileId: string): Promise<string> {
  const existingMember = await getCohortMemberByProfileId(cohortId, profileId);
  if (existingMember) {
    return existingMember.id;
  }

  const isOrgAdmin = await isOrgAdminByCohortId(cohortId, profileId);
  if (!isOrgAdmin) {
    throw new AppError('User is not a member of this cohort', ErrorCodes.COHORT_FORBIDDEN, 403);
  }

  await insertCohortMemberIfAbsent({ cohortId, profileId, roleId: ROLE.ADMIN });

  const addedMember = await getCohortMemberByProfileId(cohortId, profileId);
  if (!addedMember) {
    throw new AppError('Failed to add you to this cohort', ErrorCodes.INTERNAL_ERROR, 500);
  }

  return addedMember.id;
}

export async function createCohortNewsfeedService(cohortId: string, profileId: string, data: TCreateCohortNewsfeed) {
  try {
    const authorMemberId = await ensureCohortAuthorMemberId(cohortId, profileId);

    return createCohortNewsfeedQuery({
      cohortId,
      authorId: authorMemberId,
      content: data.content,
      isPinned: data.isPinned ?? false
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create cohort newsfeed',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function updateCohortNewsfeedService(cohortId: string, feedId: string, data: TUpdateCohortNewsfeed) {
  try {
    const feed = await getCohortNewsfeedById(cohortId, feedId);
    if (!feed) {
      throw new AppError('Cohort newsfeed item not found', ErrorCodes.COHORT_NEWSFEED_NOT_FOUND, 404);
    }
    return updateCohortNewsfeedQuery(cohortId, feedId, data);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update cohort newsfeed',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function updateCohortNewsfeedReactionService(
  cohortId: string,
  feedId: string,
  data: TUpdateCohortReaction
) {
  try {
    const feed = await getCohortNewsfeedById(cohortId, feedId);
    if (!feed) {
      throw new AppError('Cohort newsfeed item not found', ErrorCodes.COHORT_NEWSFEED_NOT_FOUND, 404);
    }
    return updateCohortNewsfeedReaction(cohortId, feedId, data.reaction);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update cohort newsfeed reaction',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function deleteCohortNewsfeedService(cohortId: string, feedId: string) {
  try {
    const feed = await getCohortNewsfeedById(cohortId, feedId);
    if (!feed) {
      throw new AppError('Cohort newsfeed item not found', ErrorCodes.COHORT_NEWSFEED_NOT_FOUND, 404);
    }
    return deleteCohortNewsfeedQuery(cohortId, feedId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete cohort newsfeed',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

// ─── Cohort Newsfeed Comments ────────────────────────────────────────────────

async function assertCohortNewsfeedExists(cohortId: string, feedId: string) {
  const feed = await getCohortNewsfeedById(cohortId, feedId);
  if (!feed) {
    throw new AppError('Cohort newsfeed item not found', ErrorCodes.COHORT_NEWSFEED_NOT_FOUND, 404);
  }
}

export async function listCohortNewsfeedCommentsPage(cohortId: string, feedId: string, page: TCohortListPage) {
  await assertCohortNewsfeedExists(cohortId, feedId);

  const [items, total] = await Promise.all([
    getCohortNewsfeedComments(cohortId, feedId, page),
    countCohortNewsfeedComments(cohortId, feedId)
  ]);

  return { items, total };
}

export async function listCohortNewsfeedComments(cohortId: string, feedId: string) {
  try {
    await assertCohortNewsfeedExists(cohortId, feedId);

    return getCohortNewsfeedComments(cohortId, feedId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohort newsfeed comments',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function createCohortNewsfeedCommentService(
  cohortId: string,
  feedId: string,
  profileId: string,
  data: TCreateCohortNewsfeedComment
) {
  try {
    const feed = await getCohortNewsfeedById(cohortId, feedId);
    if (!feed) {
      throw new AppError('Cohort newsfeed item not found', ErrorCodes.COHORT_NEWSFEED_NOT_FOUND, 404);
    }
    const member = await getCohortMemberByProfileId(feed.cohortId!, profileId);
    if (!member) {
      throw new AppError('User is not a member of this cohort', ErrorCodes.COHORT_FORBIDDEN, 403);
    }
    return createCohortNewsfeedCommentQuery({
      cohortNewsfeedId: feedId,
      authorId: member.id,
      content: data.content
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create cohort newsfeed comment',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function deleteCohortNewsfeedCommentService(cohortId: string, feedId: string, commentId: number) {
  try {
    const comment = await getCohortNewsfeedCommentById(commentId);
    if (!comment) {
      throw new AppError('Comment not found', ErrorCodes.COHORT_NEWSFEED_COMMENT_NOT_FOUND, 404);
    }
    const feed = await getCohortNewsfeedById(cohortId, comment.cohortNewsfeedId!);
    if (!feed) {
      throw new AppError('Cohort newsfeed item not found', ErrorCodes.COHORT_NEWSFEED_NOT_FOUND, 404);
    }
    if (feed.id !== feedId) {
      throw new AppError('Comment not found', ErrorCodes.COHORT_NEWSFEED_COMMENT_NOT_FOUND, 404);
    }
    return deleteCohortNewsfeedCommentQuery(feedId, commentId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete cohort newsfeed comment',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

// ─── Auth Helpers ────────────────────────────────────────────────────────────

async function assertCohortMember(cohortId: string, profileId: string) {
  const member = await isCohortMember(cohortId, profileId);
  if (!member) {
    throw new AppError('You are not a member of this cohort', ErrorCodes.COHORT_FORBIDDEN, 403);
  }
}
