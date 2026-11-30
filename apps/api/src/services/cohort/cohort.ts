import { emitCohortMemberWebhookEvent, emitOrganizationMemberWebhookEvent } from '@cio/core/services/webhook/emit';
import type { TOrganizationmember } from '@cio/db/types';
import type { TCohortMember } from '@cio/db/queries/cohort';
import { AppError, ErrorCodes } from '@api/utils/errors';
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
  getCohortsByOrg,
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
  listCohortStudentEnrollments,
  moveLinkEnrollmentsToDirect
} from '@cio/db/queries/cohort';
import { getCourseById } from '@cio/db/queries/course/course';
import { insertGroupMembersOnConflictDoNothing } from '@cio/db/queries/group';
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
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { assertStudentCapacityOrThrow, notifyStudentMilestone } from '../organization/student-limit';
import type { StudentMilestoneNotification } from '../organization/student-limit';
import type { TGroupmember } from '@cio/db/types';
import type { TEventSource } from '@cio/core/services/posthog';
import { captureLearnersEnrolled } from '@api/services/product-events';
import { deleteMember } from '@api/services/course/people';
import { shiftCohortCourseSchedule } from './schedule';

type CohortMemberEnrollment = {
  profileId: string;
  email: string | null;
  roleId: number;
};

type CohortCourseGroup = {
  courseId: string;
  groupId: string;
  directGroupId: string | null;
};

/** Cohort staff teach the course itself, so they join its Direct group as well as each cohort link group. */
function staffGroupIds(courseGroups: CohortCourseGroup[]): string[] {
  return courseGroups.flatMap((courseGroup) =>
    courseGroup.directGroupId ? [courseGroup.groupId, courseGroup.directGroupId] : [courseGroup.groupId]
  );
}

function isCohortStaffRole(roleId: number) {
  return roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
}

/**
 * The enrollment group of each of the cohort's course links. A link made before links owned a group gets one here,
 * so its cohort's learners stop landing in the course's Direct group.
 */
async function listCohortCourseGroups(cohortId: string, dbClient: DbOrTxClient = db): Promise<CohortCourseGroup[]> {
  const cohort = await getCohortById(cohortId);
  const links = await listCohortCourseLinks(cohortId, dbClient);
  const groups: CohortCourseGroup[] = [];

  for (const link of links) {
    const groupId =
      link.groupId ??
      (await createCohortCourseGroup(
        { id: link.id, organizationId: link.organizationId, name: cohort?.name ?? 'Cohort' },
        dbClient
      ));
    groups.push({ courseId: link.courseId, groupId, directGroupId: link.directGroupId });
  }

  return groups;
}

async function enrollCohortStudentsInGroups(
  organizationId: string,
  groupIds: string[],
  members: CohortMemberEnrollment[],
  source: TEventSource
) {
  const studentMembers = members.filter((member) => member.profileId && member.roleId === ROLE.STUDENT);
  const uniqueGroupIds = [...new Set(groupIds)];

  if (studentMembers.length === 0 || uniqueGroupIds.length === 0) {
    return 0;
  }

  const studentProfileIds = studentMembers
    .map((member) => member.profileId)
    .filter((profileId): profileId is string => Boolean(profileId));
  const existingMembers = await getOrgMembersByProfileIds(organizationId, studentProfileIds);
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

  const enrolledMembers = await db.transaction(async (tx) => {
    studentMilestoneNotification = await assertStudentCapacityOrThrow(organizationId, newStudentProfileIds.size, tx, {
      deferNotification: true
    });
    createdOrganizationMembers = await insertOrganizationMembersOnConflictDoNothing(organizationMemberRows, tx);

    return insertGroupMembersOnConflictDoNothing(groupMemberRows, tx);
  });

  captureLearnersEnrolled(enrolledMembers, 'cohort', source);

  for (const createdMember of createdOrganizationMembers) {
    await emitOrganizationMemberWebhookEvent('organization.member.added', organizationId, createdMember);
  }

  if (studentMilestoneNotification) {
    notifyStudentMilestone(studentMilestoneNotification).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }

  return groupMemberRows.length;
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
  const results = await addCohortMembersSettled(cohortId, data, 'dashboard', actorProfileId);

  const added = results
    .filter((r) => r.status === 'fulfilled')
    .map((r) => (r as PromiseFulfilledResult<unknown>).value);
  const errors = results
    .filter((r) => r.status === 'rejected')
    .map((r) => (r as PromiseRejectedResult).reason?.message || 'Unknown error');

  return { added, errors };
}

/** One settled result per `data.members` entry, in request order. */
export async function addCohortMembersSettled(
  cohortId: string,
  data: TAddCohortMembers,
  source: TEventSource = 'dashboard',
  actorProfileId: string | null = null
) {
  try {
    const cohort = await getCohortById(cohortId);
    if (!cohort) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    const courseGroups = await listCohortCourseGroups(cohortId);
    const courseGroupIds = courseGroups.map((courseGroup) => courseGroup.groupId);
    const cohortStaffGroupIds = staffGroupIds(courseGroups);

    return await Promise.allSettled(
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
            const validCourseGroupIds = courseGroupIds.filter((groupId): groupId is string => Boolean(groupId));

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
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to add cohort members',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function removeCohortMemberService(
  cohortId: string,
  memberId: string,
  actorProfileId: string | null = null
) {
  try {
    const deleted = await removeCohortMember(cohortId, memberId);
    if (!deleted) {
      throw new AppError('Cohort member not found', ErrorCodes.COHORT_MEMBER_NOT_FOUND, 404);
    }

    if (deleted.profileId && deleted.roleId === ROLE.STUDENT) {
      const enrollments = await listCohortStudentEnrollments(cohortId, deleted.profileId);

      for (const enrollment of enrollments) {
        await deleteMember(enrollment.courseId, enrollment.groupMemberId, {
          actorProfileId,
          reason: 'cohort_member_removed'
        });
      }
    }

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

export async function updateCohortMemberService(cohortId: string, memberId: string, data: TUpdateCohortMember) {
  try {
    const existing = await getCohortMemberById(cohortId, memberId);
    if (!existing) {
      throw new AppError('Cohort member not found', ErrorCodes.COHORT_MEMBER_NOT_FOUND, 404);
    }

    const wasStaff = isCohortStaffRole(existing.roleId);
    const willBeStaff = isCohortStaffRole(data.roleId);
    const promotingToStaff = Boolean(existing.profileId) && !wasStaff && willBeStaff;
    const demotingToStudent = Boolean(existing.profileId) && wasStaff && data.roleId === ROLE.STUDENT;
    const cohort = promotingToStaff || demotingToStudent ? await getCohortById(cohortId) : null;
    if ((promotingToStaff || demotingToStudent) && !cohort) {
      throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    const courseGroups = promotingToStaff ? await listCohortCourseGroups(cohortId) : [];
    let studentMilestoneNotification: StudentMilestoneNotification | null = null;
    let createdOrgMembers: TOrganizationmember[] = [];

    const updated = await db.transaction(async (tx) => {
      const member = await updateCohortMemberQuery(cohortId, memberId, { roleId: data.roleId }, tx);
      if (!member) {
        throw new AppError('Cohort member not found', ErrorCodes.COHORT_MEMBER_NOT_FOUND, 404);
      }

      // A cohort student needs an org membership for access; a staff member may not have one.
      if (cohort && demotingToStudent && existing.profileId) {
        const orgMembership = await ensureCohortStudentOrgMembership(
          cohort.organizationId,
          { profileId: existing.profileId, email: existing.email },
          tx
        );
        studentMilestoneNotification = orgMembership.studentMilestoneNotification;
        createdOrgMembers = orgMembership.createdOrgMember ? [orgMembership.createdOrgMember] : [];
      }

      if (cohort && existing.profileId && !wasStaff && willBeStaff) {
        await enrollCohortStaffInCourseGroups(
          cohort.organizationId,
          staffGroupIds(courseGroups),
          [
            {
              profileId: existing.profileId,
              email: existing.email,
              roleId: member.roleId
            }
          ],
          tx
        );
      }

      return member;
    });

    if (studentMilestoneNotification) {
      notifyStudentMilestone(studentMilestoneNotification).catch((error) => {
        console.error('notifyStudentMilestone error:', error);
      });
    }

    for (const createdOrgMember of cohort ? createdOrgMembers : []) {
      await emitOrganizationMemberWebhookEvent('organization.member.added', cohort!.organizationId, createdOrgMember);
    }

    return updated;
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

async function seesOnlyPublishedCohortCourses(cohortId: string, profileId: string) {
  const roleId = await getCohortMemberRole(cohortId, profileId);

  return roleId === ROLE.STUDENT;
}

export async function listCohortCoursesPage(cohortId: string, profileId: string, page: TCohortListPage) {
  const onlyPublished = await seesOnlyPublishedCohortCourses(cohortId, profileId);
  const [items, total] = await Promise.all([
    getCoursesByCohort(cohortId, onlyPublished, page),
    countCoursesByCohort(cohortId, onlyPublished)
  ]);

  return { items, total };
}

export async function listCohortCourses(cohortId: string, profileId: string) {
  try {
    const onlyPublished = await seesOnlyPublishedCohortCourses(cohortId, profileId);

    return getCoursesByCohort(cohortId, onlyPublished);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list cohort courses',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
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

    const alreadyAdded = await isCohortCourse(cohortId, data.courseId);
    if (alreadyAdded) {
      throw new AppError('Course is already in this cohort', ErrorCodes.COURSE_ALREADY_IN_COHORT, 409);
    }

    const [course] = await getCourseById(data.courseId);
    if (!course) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    const organizationId = cohort.organizationId;
    const { result, students, courseGroupIds } = await db.transaction(async (tx) => {
      const linked = await addCourseToCohort(
        cohortId,
        data.courseId,
        { startsAt: data.startsAt ?? null, endsAt: data.endsAt ?? null },
        tx
      );
      const linkGroupId = await createCohortCourseGroup({ id: linked.id, organizationId, name: cohort.name }, tx);
      const members = await listCohortEnrollmentMembers(cohortId, tx);
      const staff = members.flatMap((member) => {
        if (!member.profileId || (member.roleId !== ROLE.ADMIN && member.roleId !== ROLE.TUTOR)) {
          return [];
        }

        return [
          {
            profileId: member.profileId,
            email: member.email,
            roleId: member.roleId
          }
        ];
      });
      const enrolledStudents = members.flatMap((member) => {
        if (!member.profileId || member.roleId !== ROLE.STUDENT) {
          return [];
        }

        return [
          {
            profileId: member.profileId,
            email: member.email,
            roleId: member.roleId
          }
        ];
      });

      const staffGroups = course.groupId ? [linkGroupId, course.groupId] : [linkGroupId];
      await enrollCohortStaffInCourseGroups(organizationId, staffGroups, staff, tx);

      if (data.copyScheduleFromCohortId) {
        await shiftCohortCourseSchedule(
          cohortId,
          data.courseId,
          { fromCohortId: data.copyScheduleFromCohortId, shiftDays: data.shiftDays },
          tx
        );
      }

      return { result: { ...linked, groupId: linkGroupId }, students: enrolledStudents, courseGroupIds: [linkGroupId] };
    });

    if (students.length > 0 && courseGroupIds.length > 0) {
      await enrollCohortStudentsInGroups(cohort.organizationId, courseGroupIds, students, source);
    }

    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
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
