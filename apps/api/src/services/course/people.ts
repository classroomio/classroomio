import { ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { isUniqueConstraintViolation } from '@cio/utils/errors';
import {
  addCourseMembers,
  deleteCourseMember,
  getCourseGroupId,
  getCourseMember,
  getPaginatedCourseMembers,
  updateCourseMember
} from '@cio/db/queries/course/people';
import { getGroupMemberIdByGroupAndProfile } from '@cio/db/queries/group';
import { resetStudentCourseProgress } from '@cio/db/queries/course/reset-progress';

import type { TAddCourseMembers } from '@cio/utils/validation/course/people';
import type { TGroupmember } from '@cio/db/types';
import type { PaginatedCourseMember, PaginatedCourseMembersOptions } from '@cio/db/queries/course/people';
import { getDashboardBaseUrl } from '@cio/core/config/dashboard-url';
import { resetActivityLearnerState } from '@cio/core/services/activity/providers';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import {
  buildMemberSource,
  emitCourseMemberAddedWebhookEvent,
  emitCourseMemberRemovedWebhookEvent,
  emitCourseWebhookEvent,
  type TWebhookMemberSource
} from '@cio/core/services/webhook/emit';
import { getCourseProgress } from '@cio/db/queries/course/course';
import { getWebhookLastActiveAt } from '@cio/db/queries/webhook';
import { calcCourseProgressPercent } from '@api/utils/course-completion';
import { getCourseWithOrgData, getOrgIdByCourseId } from '@cio/db/queries/course';
import { grantCourseAccess, revokeGrantsForGroupmember } from '@cio/db/queries/learning-path';
import { getProfilesByIds } from '@cio/db/queries/auth';
import { getLatestCertificatesByCourseProfiles } from '@cio/db/queries/certificate/certificate';
import { buildEmailFromName, buildEmailBranding } from '@cio/email';
import { enqueueTransactionalEmails } from '@api/services/jobs';
import { syncCourseProgressInLearningPaths } from '@api/services/learning-path';
import { emitComplianceEnrollmentEvents, ensureComplianceEnrollmentRecordsForProfiles } from './compliance';
import { recordDirectCourseGrant } from './enrollment-grants';
import { assertCourseAllowsDirectStudentAdd } from './path-gate';
import { getCourseMemberProgressSummaries } from './member-progress';
import { getWelcomeSessionIcs } from './session-invite';
import type { TEventSource } from '@cio/core/services/posthog';
import { captureLearnersEnrolled } from '@api/services/product-events';
import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
import { getCohortCourseLink, insertCohortMemberIfAbsent } from '@cio/db/queries/cohort';
import { resolveCourseGroupScope } from './enrollment-context';

/**
 * Returns the existing membership row when the profile is already in the
 * course group, so re-adds stay idempotent instead of violating the
 * `unique_entries` constraint. Email-only entries (no profileId) skip the
 * check and follow the insert path. Returns the row without its joined
 * profile/grant fields so the shape matches a freshly created member.
 */
async function getExistingCourseMember(
  courseId: string,
  courseGroupId: string | null,
  profileId: string | undefined,
  tx: DbOrTxClient
): Promise<TGroupmember | null> {
  if (!profileId || !courseGroupId) {
    return null;
  }

  const existingId = await getGroupMemberIdByGroupAndProfile(courseGroupId, profileId, tx);

  if (!existingId) {
    return null;
  }

  const existing = await getCourseMember(courseId, existingId);

  if (!existing) {
    return null;
  }

  const {
    profile: _profile,
    enrollmentSource: _source,
    enrollmentSourcePathPublicId: _sourcePathId,
    enrollmentSourceCohortId: _sourceCohortId,
    ...member
  } = existing;

  return member;
}

/**
 * Attaches only `stage` to a page of members.
 *
 * Progress, last login and enrollment date already come from the query, but
 * `stage` names a content item in canonical course order, which is derived in
 * application code rather than SQL.
 */
async function addMemberStages(courseId: string, members: PaginatedCourseMember[]) {
  const progressSummaries = await getCourseMemberProgressSummaries(
    courseId,
    members.map((member) => ({
      profileId: member.profileId ?? '',
      roleId: member.roleId,
      createdAt: member.createdAt ?? null
    }))
  );

  return members.map((member) => {
    if (!member.profileId || member.roleId !== ROLE.STUDENT) {
      return member;
    }

    const progress = progressSummaries.get(member.profileId);
    if (!progress) {
      return member;
    }

    return { ...member, stage: progress.stage };
  });
}

/**
 * Gets one filtered, sorted page of course members for a course.
 * @param courseId Course ID
 * @param query Page, page size, search term, filters and sort
 * @returns One page of course members with profile, progress and stage data, plus pagination totals
 */
export async function listPaginatedCourseMembers(
  courseId: string,
  query: Omit<PaginatedCourseMembersOptions, 'groupIds'> & { cohortId?: string }
) {
  try {
    const { cohortId, ...options } = query;
    const groupIds = await resolveCourseGroupScope(courseId, cohortId);
    const result = await getPaginatedCourseMembers(courseId, { ...options, groupIds });
    const withStages = await addMemberStages(courseId, result.items);

    const profileIds = (withStages as Array<PaginatedCourseMember & { stage?: { kind: string } }>)
      .filter((m) => m.profileId && (m as unknown as { stage?: { kind: string } }).stage?.kind === 'certificate_earned')
      .map((m) => m.profileId!);
    const certificates = profileIds.length ? await getLatestCertificatesByCourseProfiles(courseId, profileIds) : [];
    const certByProfileId = new Map(certificates.map((c) => [c.profileId, c]));

    const items = withStages.map((member) => {
      const staged = member as unknown as PaginatedCourseMember & { stage?: { kind: string } };
      if (!staged.profileId || staged.stage?.kind !== 'certificate_earned') return member;
      const cert = certByProfileId.get(staged.profileId!);
      if (!cert) return member;
      return {
        ...member,
        certificate: {
          id: cert.id,
          verifyCode: cert.verifyCode,
          issuedAt: cert.issuedAt,
          expiresAt: cert.expiresAt,
          revokedAt: cert.revokedAt,
          revokeReason: cert.revokeReason
        }
      } as PaginatedCourseMember & { certificate?: unknown };
    });

    return {
      ...result,
      items
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list paginated course members',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Finds the profile's membership row or creates it, repairing the direct
 * student grant on either path so re-adds stay idempotent instead of
 * violating the `unique_entries` constraint.
 * @param courseId Course ID
 * @param courseGroupId Course group ID (null skips the existing-member lookup)
 * @param memberData Member data (profileId, roleId, email, name)
 * @param tx Transaction client owning the membership write and grant repair
 * @param cohortLink Cohort link to enroll through: its group holds the membership and the grant is a COHORT grant
 * @returns The member row and whether it was newly created
 */
async function findOrCreateCourseMemberWithGrant(
  courseId: string,
  courseGroupId: string | null,
  memberData: TAddCourseMembers[number],
  tx: DbOrTxClient,
  cohortLink: { groupId: string; cohortId: string } | null = null
): Promise<{ member: TGroupmember; isNewMember: boolean }> {
  const targetGroupId = cohortLink?.groupId ?? courseGroupId;
  const existingMember = await getExistingCourseMember(courseId, targetGroupId, memberData.profileId, tx);
  const member =
    existingMember ?? (await addCourseMembers(courseId, [memberData], tx, cohortLink?.groupId ?? undefined))[0];

  if (memberData.roleId === ROLE.STUDENT) {
    await grantStudentCourseAccess(courseId, member, cohortLink, tx);
  }

  return { member, isNewMember: !existingMember };
}

async function grantStudentCourseAccess(
  courseId: string,
  member: TGroupmember,
  cohortLink: { cohortId: string } | null,
  tx: DbOrTxClient
) {
  const grantInput = { groupmemberId: member.id, courseId, profileId: member.profileId };

  if (cohortLink) {
    await grantCourseAccess({ ...grantInput, source: 'COHORT', cohortId: cohortLink.cohortId }, tx);

    return;
  }

  await recordDirectCourseGrant(grantInput, { source: 'ADMIN_ADD' }, tx);
}

export type TMemberWebhookContext = { source?: TWebhookMemberSource; actorProfileId?: string | null };

async function findLastActiveAt(organizationId: string | null, profileId: string) {
  if (!organizationId) return null;

  return getWebhookLastActiveAt(organizationId, profileId);
}

async function readProgressAtRemoval(courseId: string, memberId: string) {
  try {
    const member = await getCourseMember(courseId, memberId);

    if (!member?.profileId || member.roleId !== ROLE.STUDENT) return null;

    const progress = await getCourseProgress(courseId, member.profileId);
    const percent = calcCourseProgressPercent({
      lessonsCompleted: progress.lessonsCompleted,
      totalLessons: progress.lessonsCount,
      exercisesCompleted: progress.exercisesCompleted,
      exercisesCount: progress.exercisesCount
    });

    const organizationId = await getOrgIdByCourseId(courseId);
    const lastActiveAt = await findLastActiveAt(organizationId, member.profileId);

    return { percent, completed: progress.completedAt !== null, lastActiveAt };
  } catch (error) {
    console.error('readProgressAtRemoval error:', error);

    return null;
  }
}

type TCourseOrgData = NonNullable<Awaited<ReturnType<typeof getCourseWithOrgData>>>;

/**
 * Uses the same idempotency key as Audience → Assign courses, so a student added both ways gets one email.
 */
async function sendStudentCourseWelcomes(
  courseId: string,
  courseOrgData: TCourseOrgData,
  students: TAddCourseMembers,
  delivery: { baseUrl: string; branding: ReturnType<typeof buildEmailBranding>; ics?: string }
) {
  const profileIds = students.flatMap((student) => (student.profileId ? [student.profileId] : []));
  const profiles = profileIds.length > 0 ? await getProfilesByIds(profileIds) : [];
  const emailByProfileId = new Map(profiles.map((profile) => [profile.id, profile.email]));
  const orgName = courseOrgData.orgName || 'ClassroomIO';
  const from = buildEmailFromName(`${orgName} (via ClassroomIO.com)`);

  const inputs = students.flatMap((student) => {
    const to = student.profileId ? emailByProfileId.get(student.profileId) : student.email;
    if (!to) return [];

    return [
      {
        to,
        fields: {
          orgName,
          courseName: courseOrgData.courseTitle || 'Course',
          loginUrl: delivery.baseUrl,
          customMessage: courseOrgData.welcomeEmailMessage ?? undefined,
          branding: delivery.branding
        },
        from,
        idempotencyKey: student.profileId
          ? `audience-course-welcome:${courseOrgData.groupId}:${student.profileId}`
          : `course-people-student-welcome:${courseId}:${to}`,
        ics: delivery.ics,
        preference: { organizationId: courseOrgData.orgId, recipientProfileId: student.profileId }
      }
    ];
  });

  if (inputs.length === 0) return;

  const outcomes = await enqueueTransactionalEmails('studentCourseWelcome', inputs);

  outcomes.forEach((outcome, index) => {
    if (!outcome.ok) console.error(`Failed to enqueue student welcome email to ${inputs[index].to}:`, outcome.error);
  });
}

async function sendTeacherCourseWelcomes(
  courseId: string,
  courseOrgData: TCourseOrgData,
  teachers: TAddCourseMembers,
  delivery: { inviteLink: string; branding: ReturnType<typeof buildEmailBranding> }
) {
  const orgName = courseOrgData.orgName || 'ClassroomIO';
  const from = buildEmailFromName(`${orgName} (via ClassroomIO.com)`);

  const inputs = teachers.flatMap(({ email, name }) =>
    email && name
      ? [
          {
            to: email,
            fields: {
              name,
              orgName,
              courseName: courseOrgData.courseTitle || '',
              inviteLink: delivery.inviteLink,
              branding: delivery.branding
            },
            from,
            idempotencyKey: `teacher-course-welcome:${courseId}:${email}`,
            preference: { organizationId: courseOrgData.orgId }
          }
        ]
      : []
  );

  if (inputs.length === 0) return;

  const outcomes = await enqueueTransactionalEmails('teacherCourseWelcome', inputs);

  outcomes.forEach((outcome, index) => {
    if (!outcome.ok) console.error(`Failed to enqueue welcome email to ${inputs[index].to}:`, outcome.error);
  });
}

/**
 * Adds multiple course members to a course and optionally sends welcome emails
 * @param courseId Course ID
 * @param members Array of member data
 * @returns Array of created members
 */
export async function addMembers(
  courseId: string,
  members: TAddCourseMembers,
  source: TEventSource = 'dashboard',
  context: TMemberWebhookContext = {},
  options: { sendEmail?: boolean; cohortId?: string } = {}
) {
  const { sendEmail = true, cohortId } = options;

  try {
    if (members.length === 0) {
      throw new AppError('At least one member must be provided', ErrorCodes.VALIDATION_ERROR, 400);
    }

    // Validate all members
    for (const member of members) {
      if (!member.profileId && !member.email) {
        throw new AppError(
          'Either profileId or email must be provided for each member',
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }
    }

    // Get course title and organization data for emails (simple query, no expensive joins)
    const courseOrgData = await getCourseWithOrgData(courseId);

    if (!courseOrgData) {
      throw new AppError('Course not found', ErrorCodes.NOT_FOUND, 404);
    }

    if (members.some((member) => member.roleId === ROLE.STUDENT)) {
      await assertCourseAllowsDirectStudentAdd(courseId);
    }

    const orgSiteName = courseOrgData.orgSiteName || '';
    const branding = buildEmailBranding({
      name: courseOrgData.orgName,
      avatarUrl: courseOrgData.orgAvatarUrl,
      theme: courseOrgData.orgTheme
    });

    const courseGroupId = await getCourseGroupId(courseId);

    const studentProfileIds = members
      .filter((member) => member.roleId === ROLE.STUDENT && member.profileId)
      .map((member) => member.profileId!);

    const cohortLink =
      cohortId && cohortId !== COURSE_DIRECT_COHORT_ID ? await getCohortCourseLink(cohortId, courseId) : null;
    if (cohortId && cohortId !== COURSE_DIRECT_COHORT_ID && !cohortLink?.groupId) {
      throw new AppError('This cohort is not linked to the course', ErrorCodes.COHORT_NOT_FOUND, 404);
    }

    const { addedMembers, addedInputs, complianceRecords } = await db.transaction(async (tx) => {
      const addedMembers: TGroupmember[] = [];
      const addedInputs: TAddCourseMembers = [];
      const enrollmentLink = cohortLink?.groupId
        ? { groupId: cohortLink.groupId, cohortId: cohortLink.cohortId }
        : null;

      for (const member of members) {
        const { member: addedMember, isNewMember } = await findOrCreateCourseMemberWithGrant(
          courseId,
          courseGroupId,
          member,
          tx,
          enrollmentLink
        );
        if (!isNewMember) continue;

        addedMembers.push(addedMember);
        addedInputs.push(member);
      }

      if (cohortLink) {
        for (const member of addedMembers) {
          if (member.roleId !== ROLE.STUDENT || !member.profileId) continue;

          await insertCohortMemberIfAbsent(
            {
              cohortId: cohortLink.cohortId,
              profileId: member.profileId,
              roleId: ROLE.STUDENT,
              email: member.email ?? undefined
            },
            tx
          );
        }
      }

      const { createdRecords } =
        studentProfileIds.length > 0
          ? await ensureComplianceEnrollmentRecordsForProfiles([courseId], studentProfileIds, tx)
          : { createdRecords: [] };

      return { addedMembers, addedInputs, complianceRecords: createdRecords };
    });

    if (addedMembers.some((member) => member.roleId === ROLE.STUDENT)) {
      await invalidateOrgStats(courseOrgData.orgId);
    }

    captureLearnersEnrolled(addedMembers, 'admin', source);

    for (const addedMember of addedMembers) {
      await emitCourseMemberAddedWebhookEvent(courseId, addedMember, {
        source: context.source ?? buildMemberSource('admin'),
        actorProfileId: context.actorProfileId
      });
    }

    await emitComplianceEnrollmentEvents(complianceRecords);

    if (!sendEmail) {
      return addedMembers;
    }

    const baseUrl = getDashboardBaseUrl({
      siteName: orgSiteName,
      customDomain: courseOrgData.orgCustomDomain,
      isCustomDomainVerified: courseOrgData.orgIsCustomDomainVerified
    });
    const inviteLink = `${baseUrl}/org/${orgSiteName}/courses`;

    const addedStudents = addedInputs.filter((member) => member.roleId === ROLE.STUDENT);
    const addedTeachers = addedInputs.filter((member) => member.roleId === ROLE.ADMIN || member.roleId === ROLE.TUTOR);
    const welcomeIcs = addedStudents.length > 0 ? await getWelcomeSessionIcs(courseId, cohortLink?.id) : undefined;

    await Promise.all([
      sendStudentCourseWelcomes(courseId, courseOrgData, addedStudents, { baseUrl, branding, ics: welcomeIcs }).catch(
        (emailError) => console.error('Failed to enqueue student welcome emails:', emailError)
      ),
      sendTeacherCourseWelcomes(courseId, courseOrgData, addedTeachers, { inviteLink, branding }).catch((emailError) =>
        console.error('Failed to enqueue teacher welcome emails:', emailError)
      )
    ]);

    return addedMembers;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isUniqueConstraintViolation(error)) {
      throw new AppError('Already a member of this course', ErrorCodes.CONFLICT, 409);
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to add course members',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Updates a course member
 * @param courseId Course ID
 * @param memberId Member ID
 * @param data Partial member data to update
 * @returns Updated member
 */
export async function updateMember(
  courseId: string,
  memberId: string,
  data: Partial<TGroupmember>,
  actorProfileId?: string
) {
  try {
    const existingMember = await getCourseMember(courseId, memberId);
    if (!existingMember) {
      throw new AppError('Course member not found', ErrorCodes.NOT_FOUND, 404);
    }

    const previousRoleId = existingMember.roleId;
    const nextRoleId = data.roleId ?? previousRoleId;
    const becameStudent = data.roleId !== undefined && previousRoleId !== ROLE.STUDENT && nextRoleId === ROLE.STUDENT;
    const leftStudent = data.roleId !== undefined && previousRoleId === ROLE.STUDENT && nextRoleId !== ROLE.STUDENT;
    const studentRoleChanged = becameStudent || leftStudent;

    const updated = await db.transaction(async (tx) => {
      // Only applies while the role is still the one the grant decision was
      // based on; a concurrent change surfaces as 409 instead of a stale grant.
      const expectedRoleId = data.roleId !== undefined ? previousRoleId : undefined;
      const next = await updateCourseMember(courseId, memberId, data, tx, expectedRoleId);

      if (!next) {
        const current = await getCourseMember(courseId, memberId, tx);

        if (!current) {
          throw new AppError('Course member not found', ErrorCodes.NOT_FOUND, 404);
        }

        throw new AppError(
          "This member's role changed while you were editing. Refresh and try again.",
          ErrorCodes.CONFLICT,
          409
        );
      }

      if (becameStudent) {
        await assertCourseAllowsDirectStudentAdd(courseId, tx);
        await recordDirectCourseGrant(
          { groupmemberId: next.id, courseId, profileId: next.profileId },
          { source: 'ADMIN_ADD', grantedByProfileId: actorProfileId },
          tx
        );
      }

      if (leftStudent) {
        await revokeGrantsForGroupmember(next.id, tx);
      }

      return next;
    });

    if (studentRoleChanged) {
      const statsOrgId = await getOrgIdByCourseId(courseId);
      await invalidateOrgStats(statsOrgId);
    }

    return updated;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isUniqueConstraintViolation(error)) {
      throw new AppError('Another member of this course already uses that email', ErrorCodes.CONFLICT, 409);
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update course member',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Deletes a course member
 * @param courseId Course ID
 * @param memberId Member ID
 * @returns Deleted member
 */
export async function deleteMember(
  courseId: string,
  memberId: string,
  context: { actorProfileId?: string | null; reason?: string | null } = {}
) {
  try {
    const progressBeforeRemoval = await readProgressAtRemoval(courseId, memberId);
    const deleted = await db.transaction(async (tx) => {
      const existing = await getCourseMember(courseId, memberId, tx);

      if (!existing) {
        return null;
      }

      // Defensive only: deleting the membership cascades to its grants via
      // ON DELETE CASCADE. Revoke first so a missing cascade still cannot
      // leave a live grant behind.
      await revokeGrantsForGroupmember(existing.id, tx);
      const removed = await deleteCourseMember(courseId, memberId, tx, { resetActivityLearnerState });

      return removed;
    });

    if (!deleted) {
      throw new AppError('Course member not found', ErrorCodes.NOT_FOUND, 404);
    }

    if (deleted.roleId === ROLE.STUDENT) {
      const statsOrgId = await getOrgIdByCourseId(courseId);
      await invalidateOrgStats(statsOrgId);
    }

    await emitCourseMemberRemovedWebhookEvent(courseId, deleted, {
      actorProfileId: context.actorProfileId,
      reason: context.reason,
      progressAtRemoval: progressBeforeRemoval
    });

    return deleted;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete course member',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Resets all learner progress for a course member while keeping them enrolled.
 */
export async function resetMemberCourseProgress(courseId: string, memberId: string, actorProfileId: string) {
  try {
    const member = await getCourseMember(courseId, memberId);
    if (!member || !member.profileId) {
      throw new AppError('Course member not found', ErrorCodes.NOT_FOUND, 404);
    }

    if (member.roleId !== ROLE.STUDENT) {
      throw new AppError('Only student progress can be reset', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const { summary, resetLessonIds, resetExerciseIds } = await resetStudentCourseProgress(
      {
        courseId,
        groupMemberId: memberId,
        profileId: member.profileId
      },
      { resetActivityLearnerState }
    );

    console.info('resetMemberCourseProgress', {
      actorProfileId,
      courseId,
      memberId,
      summary
    });

    const statsOrgId = await getOrgIdByCourseId(courseId);
    await invalidateOrgStats(statsOrgId);

    const profileId = member.profileId;
    const lessonResetEvents = profileId
      ? resetLessonIds.map((lessonId) =>
          emitCourseWebhookEvent(courseId, 'lesson.completion.updated', { lessonId, profileId, isComplete: false })
        )
      : [];
    const exerciseResetEvents = resetExerciseIds.map((exerciseId) =>
      emitCourseWebhookEvent(courseId, 'exercise.completion.updated', {
        exerciseId,
        memberId,
        profileId,
        isComplete: false
      })
    );

    await Promise.all([...lessonResetEvents, ...exerciseResetEvents]);

    // A teacher's reset is not learner activity, so it must not move "last activity".
    void syncCourseProgressInLearningPaths(courseId, member.profileId, undefined, { recordActivity: false }).catch(
      (syncError) => {
        console.error('Failed to sync learning path progress after resetting course progress:', syncError);
      }
    );

    return summary;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to reset course member progress',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}
