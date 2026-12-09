import { emitCohortMemberWebhookEvent, emitOrganizationMemberWebhookEvent } from '@cio/core/services/webhook/emit';
import { listCohortCourseGroups, type CohortCourseGroup } from '@api/services/cohort/course-groups';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { parseFullnameFromInviteMetadata } from '@api/utils/org';
import {
  type AudienceImportResult,
  type ParsedImportRow,
  type TAudienceImportRowStatus,
  isImportableEmail,
  parseAudienceImportCsv
} from '@cio/utils/validation/organization';
import type {
  TAssignAudienceCourses,
  TAudienceInviteByEmail,
  TImportAudienceMembers
} from '@cio/utils/validation/organization';
import { addGroupMembers, enrollUsersInCourseGroups, getExistingGroupMembers } from '@cio/db/queries/group';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import { buildEmailFromName, buildEmailBranding } from '@cio/email';
import { enqueueTransactionalEmail, enqueueTransactionalEmails, type EnqueueOutcome } from '@api/services/jobs';
import { addCohortMembers, getCohortsByOrg, getExistingCohortMembers } from '@cio/db/queries/cohort';
import {
  createOrganizationInviteAudits,
  createOrganizationMembers,
  getActiveOrganizationInvitesByEmails,
  getOrganizationAudienceMember,
  getLatestOrganizationInviteMetadataByEmails,
  getLatestOrganizationInviteRowByOrgAndEmail,
  getOrgMembersByProfileIds,
  getOrganizationById,
  getOrganizationMembersByNormalizedEmails,
  getStudentOrganizationMemberByOrgAndEmail,
  hasActiveOrganizationInviteForEmail,
  hasLapsedStudentInvite,
  lockOrganizationInviteEmails,
  revokeActiveOrganizationInvitesByEmails,
  revokeOrganizationInvitesByIds
} from '@cio/db/queries/organization';
import { emitOrganizationInviteAuditWebhooks, recordOrganizationInviteAudits } from './invite';
import { getOrgCourseGroups, getOrgCourses, getEnrollOnlyInLearningPathCourses } from '@cio/db/queries/course';
import {
  getCourseIdsInPath,
  getExistingPathMembers,
  getOrgLearningPathsByIds,
  listLearningPaths
} from '@cio/db/queries/learning-path';
import { enrollProfileInLearningPath } from '@api/services/learning-path/member-management';
import { sendLearningPathWelcomeEmail } from '@api/services/learning-path/email';
import { scheduleLearningPathProgressSync } from '@api/services/learning-path/progress-sync-jobs';
import { updateOrganizationAudienceMember } from '@cio/db/queries/organization';

import { ROLE } from '@cio/utils/constants';
import { supersedeStudentOrgInvites } from '@cio/core/services/organization/supersede-invites';
import {
  membershipKey,
  parseCohortIdsFromInviteMetadata,
  parseCourseIdsFromInviteMetadata,
  parsePathIdsFromInviteMetadata
} from '@cio/utils/functions';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { mapWithConcurrency } from '@cio/core/services/learning-path/fanout';
import { buildOrgInviteLink, getDashboardBaseUrl } from '@cio/core/config/dashboard-url';
import { assertStudentCapacityOrThrow, getRemainingStudentSeats, notifyStudentMilestone } from './student-limit';
import type { StudentMilestoneNotification } from './student-limit';
import { ensureCohortCourseGrants } from '@api/services/cohort/cohort';
import { getProfilesByEmails } from '@cio/db/queries/auth';
import { recordDirectCourseGrantsBulk } from '@api/services/course/enrollment-grants';
import { emitComplianceEnrollmentEvents, ensureComplianceEnrollmentRecordsForProfiles } from '../course/compliance';
import { getWelcomeSessionIcs } from '../course/session-invite';
import type { TEventSource } from '@cio/core/services/posthog';
import { captureLearnerInvited, captureLearnersEnrolled } from '@api/services/product-events';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Path enrollments run one transaction per pair (org membership, path member, progress cache, course grants), so the
 * fan-out is bounded to keep large imports from exhausting the DB pool.
 */
const PATH_ENROLL_CONCURRENCY = 10;

/**
 * Courses skipped by bulk assignment because they are enroll-only in a
 * learning path. Reported so admins can assign the containing path instead.
 */
export interface TSkippedPathOnlyCourses {
  courseIds: string[];
  courseNames: string[];
}

const NO_SKIPPED_PATH_ONLY: TSkippedPathOnlyCourses = { courseIds: [], courseNames: [] };

/** Unions skipped path-only course ids and names from several assignment steps. */
function mergeSkippedPathOnly(...skipped: TSkippedPathOnlyCourses[]): TSkippedPathOnlyCourses {
  const courseIds = [...new Set(skipped.flatMap((entry) => entry.courseIds))];
  const courseNames = [...new Set(skipped.flatMap((entry) => entry.courseNames))];

  return { courseIds, courseNames };
}

/** Splits course ids into those that accept direct enrolment and the path-only ones, which are reported instead. */
async function splitPathOnlyCourses(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) {
    return { directCourseIds: [], skippedPathOnly: NO_SKIPPED_PATH_ONLY };
  }

  const pathOnlyCourses = await getEnrollOnlyInLearningPathCourses(courseIds, dbClient);
  const pathOnlyIds = new Set(pathOnlyCourses.map((course) => course.id));
  const skippedPathOnly: TSkippedPathOnlyCourses = {
    courseIds: pathOnlyCourses.map((course) => course.id),
    courseNames: pathOnlyCourses.map((course) => course.title).filter(Boolean)
  };

  return { directCourseIds: courseIds.filter((courseId) => !pathOnlyIds.has(courseId)), skippedPathOnly };
}

function countEnqueuedEmails(outcomes: EnqueueOutcome[], recipients: string[], caller: string): number {
  let sent = 0;

  outcomes.forEach((outcome, index) => {
    if (outcome.ok) {
      sent++;
      return;
    }

    console.error(`${caller} enqueue error for ${recipients[index]}:`, outcome.error);
  });

  return sent;
}

function getExpiryLabel(expiresAtIso: string): string {
  return new Date(expiresAtIso).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC'
  });
}

async function resolveCourseIdsAndNamesForImport(orgId: string, data: TImportAudienceMembers) {
  let courseIds: string[] = [];
  let courseNames: string[] = [];
  // getOrgCourses pages at 20 by default; size each lookup so no course is dropped.
  if (data.allCourses) {
    const firstPage = await getOrgCourses({ orgId });
    const courses =
      firstPage.total > firstPage.items.length ? await getOrgCourses({ orgId, limit: firstPage.total }) : firstPage;
    courseIds = courses.items.map((c) => c.id);
    courseNames = courses.items.map((c) => c.title).filter(Boolean);
  } else if (data.courseIds && data.courseIds.length > 0) {
    const courses = await getOrgCourses({ orgId, courseIds: data.courseIds, limit: data.courseIds.length });
    courseIds = courses.items.map((c) => c.id);
    courseNames = courses.items.map((c) => c.title).filter(Boolean);
  }
  return { courseIds, courseNames };
}

async function resolveCohortsForImport(orgId: string, data: TImportAudienceMembers) {
  if (data.allCohorts) {
    return getCohortsByOrg(orgId);
  }

  if (data.cohortIds && data.cohortIds.length > 0) {
    return getCohortsByOrg(orgId, data.cohortIds);
  }

  return [];
}

async function resolvePathIdsAndNamesForImport(orgId: string, data: TImportAudienceMembers) {
  let pathIds: string[] = [];
  let pathNames: string[] = [];

  if (data.allPaths) {
    const { data: paths } = await listLearningPaths(orgId);
    pathIds = paths.map((path) => path.id);
    pathNames = paths.map((path) => path.name).filter(Boolean);
  } else if (data.pathIds && data.pathIds.length > 0) {
    const paths = await getOrgLearningPathsByIds(orgId, data.pathIds);
    pathIds = paths.map((path) => path.id);
    pathNames = paths.map((path) => path.name).filter(Boolean);
  }

  return { pathIds, pathNames };
}

type TAudienceOrganization = NonNullable<Awaited<ReturnType<typeof getOrganizationById>>>;
type TAudienceCourseGroup = Awaited<ReturnType<typeof getOrgCourseGroups>>[number];
type TAudienceCohort = Awaited<ReturnType<typeof getCohortsByOrg>>[number];
type TCohortCourses = {
  courseIds: string[];
  groupIds: string[];
  cohortIdByGroupId: Map<string, string>;
  courseIdsByCohortId: Map<string, string[]>;
  skippedPathOnly: TSkippedPathOnlyCourses;
};

type TAudienceEnrolment = {
  orgId: string;
  organization: TAudienceOrganization;
  shouldSendEmail: boolean;
  source: TEventSource;
  actorProfileId: string | null;
};

/** Profile id → org member email, for the given profiles that are students of the org. */
async function getStudentEmailsByProfileId(
  orgId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, string>> {
  if (profileIds.length === 0) return new Map();

  const members = await getOrgMembersByProfileIds(orgId, [...new Set(profileIds)], dbClient);

  return new Map(
    members
      .filter((member) => member.profileId && member.roleId === ROLE.STUDENT)
      .map((member) => [member.profileId!, member.email ?? ''])
  );
}

/**
 * Looks up the courses linked to the cohorts on first use and reuses the answer after that. Path-only courses are
 * left out and reported, since a cohort cannot grant them.
 */
function lazyCohortCourses(cohortIds: string[], dbClient: DbOrTxClient = db): () => Promise<TCohortCourses> {
  let cohortCourses: Promise<TCohortCourses> | undefined;

  return () =>
    (cohortCourses ??= (async () => {
      const courseGroupsByCohort = new Map<string, CohortCourseGroup[]>();
      for (const cohortId of cohortIds) {
        courseGroupsByCohort.set(cohortId, await listCohortCourseGroups(cohortId, dbClient));
      }

      const allCourseIds = [
        ...new Set([...courseGroupsByCohort.values()].flat().map((courseGroup) => courseGroup.courseId))
      ];
      const { directCourseIds, skippedPathOnly } = await splitPathOnlyCourses(allCourseIds, dbClient);
      const directCourseIdSet = new Set(directCourseIds);
      const cohortIdByGroupId = new Map<string, string>();
      const courseIdsByCohortId = new Map<string, string[]>();

      for (const [cohortId, courseGroups] of courseGroupsByCohort) {
        const allowedGroups = courseGroups.filter((courseGroup) => directCourseIdSet.has(courseGroup.courseId));
        allowedGroups.forEach((courseGroup) => cohortIdByGroupId.set(courseGroup.groupId, cohortId));
        courseIdsByCohortId.set(
          cohortId,
          allowedGroups.map((courseGroup) => courseGroup.courseId)
        );
      }

      return {
        courseIds: directCourseIds,
        groupIds: [...cohortIdByGroupId.keys()],
        cohortIdByGroupId,
        courseIdsByCohortId,
        skippedPathOnly
      };
    })());
}

type TAudienceEnrolmentResult = { assigned: number; alreadyEnrolled: number; emailsSent: number };
type TCohortEnrolmentResult = TAudienceEnrolmentResult & { skippedPathOnly: TSkippedPathOnlyCourses };

/** Side effects (webhooks, emails, cache invalidation, analytics) queued inside a transaction and run once it commits. */
type TAfterCommit = Array<() => unknown>;

async function runAfterCommit(effects: TAfterCommit) {
  for (const effect of effects) {
    try {
      await effect();
    } catch (error) {
      console.error('audience after-commit effect error:', error);
    }
  }
}

/**
 * Writes the group memberships, direct course grants and compliance records in `tx`. Welcome emails, webhooks and
 * stats invalidation go on `afterCommit`; the returned `emailsSent` is filled in when those run. Callers drop
 * path-only courses from `courseGroups` first.
 */
async function enrollAudienceStudentProfilesInCourses(
  enrolment: TAudienceEnrolment,
  profileEmailMap: Map<string, string>,
  profileIds: string[],
  courseGroups: TAudienceCourseGroup[],
  tx: DbOrTxClient,
  afterCommit: TAfterCommit
): Promise<TAudienceEnrolmentResult> {
  const { orgId, organization, shouldSendEmail, source } = enrolment;
  const result: TAudienceEnrolmentResult = { assigned: 0, alreadyEnrolled: 0, emailsSent: 0 };

  if (courseGroups.length === 0 || profileIds.length === 0) {
    return result;
  }

  const validGroupIds = courseGroups.map((cg) => cg.groupId).filter(Boolean) as string[];
  const courseTitleByGroupId = new Map(courseGroups.map((cg) => [cg.groupId, cg.courseTitle]));
  const welcomeMessageByGroupId = new Map(courseGroups.map((cg) => [cg.groupId, cg.welcomeEmailMessage]));
  const validProfiles = [...new Set(profileIds)].filter((id) => profileEmailMap.has(id));

  const pairs = validProfiles.flatMap((profileId) => validGroupIds.map((groupId) => ({ groupId, profileId })));
  const existingSet = await getExistingGroupMembers(pairs, tx);
  const toInsert = pairs.filter((p) => !existingSet.has(membershipKey(p.groupId, p.profileId)));

  result.assigned = toInsert.length;
  result.alreadyEnrolled = pairs.length - toInsert.length;

  if (toInsert.length > 0) {
    const enrolledMembers = await addGroupMembers(
      toInsert.map((p) => ({
        groupId: p.groupId,
        roleId: ROLE.STUDENT,
        profileId: p.profileId,
        email: profileEmailMap.get(p.profileId) || undefined
      })),
      tx
    );

    afterCommit.push(
      () => invalidateOrgStats(orgId),
      () => captureLearnersEnrolled(enrolledMembers, 'audience', source)
    );
  }

  if (validProfiles.length > 0) {
    await recordDirectCourseGrantsBulk(
      {
        groupIds: validGroupIds,
        profileIds: validProfiles,
        courseIds: courseGroups.map((courseGroup) => courseGroup.courseId),
        source: 'ORG_AUDIENCE'
      },
      tx
    );

    const { createdRecords } = await ensureComplianceEnrollmentRecordsForProfiles(
      courseGroups.map((courseGroup) => courseGroup.courseId),
      validProfiles,
      tx
    );

    afterCommit.push(() => emitComplianceEnrollmentEvents(createdRecords));
  }

  if (shouldSendEmail && toInsert.length > 0) {
    afterCommit.push(async () => {
      const loginUrl = getDashboardBaseUrl(organization);
      const icsByGroupId = new Map(
        await Promise.all(
          courseGroups.map(async (cg) => [cg.groupId, await getWelcomeSessionIcs(cg.courseId)] as const)
        )
      );

      const recipients = toInsert.filter((p) => profileEmailMap.get(p.profileId));
      const branding = buildEmailBranding(organization);
      const from = buildEmailFromName(`${organization.name} (via ClassroomIO.com)`);
      const outcomes = await enqueueTransactionalEmails(
        'studentCourseWelcome',
        recipients.map((p) => ({
          to: profileEmailMap.get(p.profileId)!,
          fields: {
            orgName: organization.name,
            courseName: courseTitleByGroupId.get(p.groupId) || 'Course',
            loginUrl,
            customMessage: welcomeMessageByGroupId.get(p.groupId) ?? undefined,
            branding
          },
          from,
          idempotencyKey: `audience-course-welcome:${p.groupId}:${p.profileId}`,
          ics: icsByGroupId.get(p.groupId),
          preference: { organizationId: orgId, recipientProfileId: p.profileId }
        }))
      );

      result.emailsSent = countEnqueuedEmails(
        outcomes,
        recipients.map((p) => profileEmailMap.get(p.profileId)!),
        'enrollAudienceStudentProfilesInCourses'
      );
    });
  }

  return result;
}

/** Same contract as `enrollAudienceStudentProfilesInCourses`, for cohorts and the courses linked to them. */
async function enrollAudienceStudentProfilesInCohorts(
  enrolment: TAudienceEnrolment,
  profileEmailMap: Map<string, string>,
  profileIds: string[],
  cohorts: TAudienceCohort[],
  getCohortCourses: () => Promise<TCohortCourses>,
  tx: DbOrTxClient,
  afterCommit: TAfterCommit
): Promise<TCohortEnrolmentResult> {
  const { orgId, organization, shouldSendEmail, source, actorProfileId } = enrolment;
  const result: TCohortEnrolmentResult = {
    assigned: 0,
    alreadyEnrolled: 0,
    emailsSent: 0,
    skippedPathOnly: NO_SKIPPED_PATH_ONLY
  };

  if (cohorts.length === 0 || profileIds.length === 0) {
    return result;
  }

  const cohortNameById = new Map(cohorts.map((cohort) => [cohort.id, cohort.name || 'Cohort']));
  const validCohortIds = cohorts.map((cohort) => cohort.id);
  const validProfiles = [...new Set(profileIds)].filter((profileId) => profileEmailMap.has(profileId));
  const pairs = validProfiles.flatMap((profileId) => validCohortIds.map((cohortId) => ({ cohortId, profileId })));
  const existingSet = await getExistingCohortMembers(pairs, tx);
  const toInsert = pairs.filter((pair) => !existingSet.has(membershipKey(pair.cohortId, pair.profileId)));

  const addedCohortMembers =
    toInsert.length > 0
      ? await addCohortMembers(
          toInsert.map((pair) => ({
            cohortId: pair.cohortId,
            roleId: ROLE.STUDENT,
            profileId: pair.profileId,
            email: profileEmailMap.get(pair.profileId) || undefined
          })),
          tx
        )
      : [];
  const addedPairs = addedCohortMembers.flatMap(({ cohortId, profileId }) =>
    cohortId && profileId ? [{ cohortId, profileId }] : []
  );

  const assignedPairKeys = new Set(addedPairs.map((pair) => `${pair.cohortId}:${pair.profileId}`));

  if (addedCohortMembers.length > 0) {
    afterCommit.push(async () => {
      for (const cohortMember of addedCohortMembers) {
        await emitCohortMemberWebhookEvent(
          'cohort.member.added',
          orgId,
          cohortMember.cohortId,
          cohortMember,
          actorProfileId
        );
      }
    });
  }

  // Enrols every assigned profile, not only new memberships, so re-running repairs
  // members added before cohort course enrolment existed.
  const cohortCourses = validProfiles.length > 0 ? await getCohortCourses() : null;
  result.skippedPathOnly = cohortCourses?.skippedPathOnly ?? NO_SKIPPED_PATH_ONLY;

  if (cohortCourses && cohortCourses.courseIds.length > 0) {
    const users = validProfiles.map((profileId) => ({
      profileId,
      email: profileEmailMap.get(profileId) || undefined
    }));
    const enrolledMembers = await enrollUsersInCourseGroups(cohortCourses.groupIds, users, ROLE.STUDENT, tx);

    for (const enrolledMember of enrolledMembers) {
      const cohortId = cohortCourses.cohortIdByGroupId.get(enrolledMember.groupId);
      assignedPairKeys.add(`${cohortId}:${enrolledMember.profileId}`);
    }

    if (enrolledMembers.length > 0) {
      afterCommit.push(
        () => invalidateOrgStats(orgId),
        () => captureLearnersEnrolled(enrolledMembers, 'cohort', source)
      );
    }

    // Grants record cohort provenance per cohort so People views can show it. They are idempotent, so re-running
    // only repairs missing rows.
    for (const cohortId of validCohortIds) {
      const courseIdsInCohort = cohortCourses.courseIdsByCohortId.get(cohortId) ?? [];
      if (courseIdsInCohort.length === 0) continue;

      for (const profileId of validProfiles) {
        await ensureCohortCourseGrants(cohortId, profileId, undefined, tx, courseIdsInCohort);
      }
    }

    const { createdRecords } = await ensureComplianceEnrollmentRecordsForProfiles(
      cohortCourses.courseIds,
      validProfiles,
      tx
    );

    afterCommit.push(() => emitComplianceEnrollmentEvents(createdRecords));
  }

  result.assigned = assignedPairKeys.size;
  result.alreadyEnrolled = pairs.length - assignedPairKeys.size;

  if (shouldSendEmail && addedPairs.length > 0) {
    afterCommit.push(async () => {
      const loginUrl = getDashboardBaseUrl(organization);
      const recipients = addedPairs.filter((pair) => profileEmailMap.get(pair.profileId));
      const branding = buildEmailBranding(organization);
      const from = buildEmailFromName(`${organization.name} (via ClassroomIO.com)`);
      const outcomes = await enqueueTransactionalEmails(
        'studentCohortWelcome',
        recipients.map((pair) => ({
          to: profileEmailMap.get(pair.profileId)!,
          fields: {
            orgName: organization.name,
            cohortName: cohortNameById.get(pair.cohortId) || 'Cohort',
            loginUrl,
            branding
          },
          from,
          idempotencyKey: `audience-cohort-welcome:${pair.cohortId}:${pair.profileId}`,
          preference: { organizationId: orgId, recipientProfileId: pair.profileId }
        }))
      );

      result.emailsSent = countEnqueuedEmails(
        outcomes,
        recipients.map((pair) => profileEmailMap.get(pair.profileId)!),
        'enrollAudienceStudentProfilesInCohorts'
      );
    });
  }

  return result;
}

async function enrollAudienceStudentProfilesInPaths(
  orgId: string,
  organization: NonNullable<Awaited<ReturnType<typeof getOrganizationById>>>,
  profileIds: string[],
  pathIds: string[],
  shouldSendEmail: boolean
): Promise<{ assigned: number; alreadyEnrolled: number; emailsSent: number }> {
  if (pathIds.length === 0 || profileIds.length === 0) {
    return { assigned: 0, alreadyEnrolled: 0, emailsSent: 0 };
  }

  const uniqueProfileIds = [...new Set(profileIds)];
  const orgMembers = await getOrgMembersByProfileIds(orgId, uniqueProfileIds);
  const studentMembers = orgMembers.filter((member) => member.profileId && member.roleId === ROLE.STUDENT);
  const validProfileIds = new Set(studentMembers.map((member) => member.profileId!));
  const profileEmailMap = new Map(
    studentMembers.filter((member) => member.profileId).map((member) => [member.profileId!, member.email ?? ''])
  );

  const paths = await getOrgLearningPathsByIds(orgId, pathIds);
  if (paths.length === 0) {
    return { assigned: 0, alreadyEnrolled: 0, emailsSent: 0 };
  }

  const pathById = new Map(paths.map((path) => [path.id, path]));
  const pathNameById = new Map(paths.map((path) => [path.id, path.name || 'Learning path']));
  const validProfiles = uniqueProfileIds.filter((profileId) => validProfileIds.has(profileId));

  const pairs = validProfiles.flatMap((profileId) => paths.map((path) => ({ learningPathId: path.id, profileId })));

  const existingSet = await getExistingPathMembers(pairs);
  const toInsert = pairs.filter((pair) => !existingSet.has(membershipKey(pair.learningPathId, pair.profileId)));
  const alreadyEnrolled = pairs.length - toInsert.length;

  // Bounded fan-out: pairs are independent (one transaction each) and the
  // capacity check inside takes the org row lock, so parallel pairs cannot
  // overshoot quota. Fail-fast like the serial loop it replaces.
  await mapWithConcurrency(toInsert, PATH_ENROLL_CONCURRENCY, (pair) =>
    enrollProfileInLearningPath(pathById.get(pair.learningPathId)!, {
      profileId: pair.profileId,
      email: profileEmailMap.get(pair.profileId) || undefined,
      roleId: ROLE.STUDENT
    })
  );

  if (toInsert.length > 0) {
    await invalidateOrgStats(orgId);
  }

  // Compliance courses track enrollment records for due dates and renewals.
  // Mirrors the direct/cohort audience flows above: runs after enrollment for
  // every assigned student; the helper no-ops for non-compliance courses.
  if (toInsert.length > 0) {
    const pathCourseIds = (await Promise.all(paths.map((path) => getCourseIdsInPath(path.id)))).flat();
    await ensureComplianceEnrollmentRecordsForProfiles(pathCourseIds, validProfiles);
  }

  // Prior work in the paths' courses counts, so an effectively finished path completes now.
  for (const path of paths) {
    const enrolledProfileIds = toInsert.filter((pair) => pair.learningPathId === path.id).map((pair) => pair.profileId);

    if (enrolledProfileIds.length > 0) {
      scheduleLearningPathProgressSync({ pathId: path.id, profileIds: enrolledProfileIds });
    }
  }

  let emailsSent = 0;
  const loginUrl = getDashboardBaseUrl(organization);
  const branding = buildEmailBranding(organization);
  const from = buildEmailFromName(`${organization.name} (via ClassroomIO.com)`);

  if (shouldSendEmail && toInsert.length > 0) {
    await Promise.all(
      toInsert
        .filter((pair) => profileEmailMap.get(pair.profileId))
        .map(async (pair) => {
          const email = profileEmailMap.get(pair.profileId)!;

          try {
            const sent = await sendLearningPathWelcomeEmail({
              organization,
              learningPath: {
                id: pair.learningPathId,
                name: pathNameById.get(pair.learningPathId) || 'Learning path',
                publicId: pathById.get(pair.learningPathId)?.publicId ?? null,
                welcomeEmailMessage: pathById.get(pair.learningPathId)?.welcomeEmailMessage
              },
              profileId: pair.profileId,
              email,
              idempotencyKey: `audience-path-welcome:${pair.learningPathId}:${pair.profileId}`
            });

            if (sent) {
              emailsSent++;
            }
          } catch (emailError) {
            console.error(`enrollAudienceStudentProfilesInPaths enqueue error for ${email}:`, emailError);
          }
        })
    );
  }

  return {
    assigned: toInsert.length,
    alreadyEnrolled,
    emailsSent
  };
}

type TStudentOrgInviteBatch = Awaited<ReturnType<typeof supersedeStudentOrgInvites>>;

/**
 * Supersedes pending student invites for `emails` inside the caller's
 * transaction: earlier pending invites are folded into one merged invite
 * instead of wiped. Staff invites are left untouched and reported as skipped.
 * Each invite keeps the name from `fullnamesByEmail`, else the name saved on
 * the address's latest invite of any status.
 */
async function createStudentOrgInvites(
  tx: DbOrTxClient,
  input: {
    orgId: string;
    emails: string[];
    courseIds: string[];
    cohortIds: string[];
    pathIds: string[];
    invitedByProfileId: string;
    fullnamesByEmail?: Map<string, string>;
  }
): Promise<TStudentOrgInviteBatch> {
  if (input.emails.length === 0) {
    return { invites: [], skipped: [] };
  }

  const fullnamesByEmail = new Map(input.fullnamesByEmail);
  const namelessEmails = input.emails.filter((email) => !fullnamesByEmail.get(email));
  const previousInvites = await getLatestOrganizationInviteMetadataByEmails(input.orgId, namelessEmails, tx);

  for (const previousInvite of previousInvites) {
    const previousFullname = parseFullnameFromInviteMetadata(previousInvite.metadata);
    const email = previousInvite.email.toLowerCase();
    if (previousFullname && !fullnamesByEmail.get(email)) fullnamesByEmail.set(email, previousFullname);
  }

  return supersedeStudentOrgInvites(tx, {
    orgId: input.orgId,
    emails: input.emails,
    actorProfileId: input.invitedByProfileId,
    source: 'AUDIENCE_IMPORT',
    add: { courseIds: input.courseIds, cohortIds: input.cohortIds, pathIds: input.pathIds },
    fullnamesByEmail
  });
}

/**
 * Emits the invite-created webhooks for invites created by
 * `createStudentOrgInvites`, sends their emails and audits each outcome.
 * Call only after the creating transaction commits.
 */
async function sendStudentOrgInviteEmails(input: {
  orgId: string;
  organization: TAudienceOrganization;
  invites: TStudentOrgInviteBatch['invites'];
  accessNamesLabel: string | undefined;
  invitedByProfileId: string;
  shouldSendEmail: boolean;
}): Promise<{ emailsSent: number; emailsFailed: number }> {
  const { orgId, organization, invites, accessNamesLabel, invitedByProfileId, shouldSendEmail } = input;

  await emitOrganizationInviteAuditWebhooks(
    invites.map((invite) => ({
      inviteId: invite.inviteId,
      organizationId: orgId,
      eventType: 'CREATED' as const,
      actorProfileId: invitedByProfileId,
      targetEmail: invite.email,
      ipAddress: null,
      userAgent: null,
      metadata: {}
    }))
  );

  if (!shouldSendEmail || invites.length === 0) {
    return { emailsSent: 0, emailsFailed: 0 };
  }

  const branding = buildEmailBranding(organization);
  const from = buildEmailFromName(`${organization.name} (via ClassroomIO.com)`);
  const enqueueOutcomes = await enqueueTransactionalEmails(
    'studentOrgInvite',
    invites.map((invite) => ({
      to: invite.email,
      fields: {
        email: invite.email,
        orgName: organization.name,
        inviteLink: buildOrgInviteLink(invite.token, organization),
        expiresAt: getExpiryLabel(invite.expiresAt),
        courseNames: invite.accessNamesLabel ?? accessNamesLabel,
        branding
      },
      from,
      organizationId: orgId,
      idempotencyKey: `student-org-invite:${invite.inviteId}`
    }))
  );

  // Optimistic — see comment in services/organization/invite.ts.
  const emailOutcomes = enqueueOutcomes.map((outcome, index) => ({
    inviteId: invites[index].inviteId,
    email: invites[index].email,
    success: outcome.ok,
    error: outcome.ok ? undefined : outcome.error.message
  }));
  const emailsSent = emailOutcomes.filter((outcome) => outcome.success).length;

  await recordOrganizationInviteAudits(
    emailOutcomes.map((outcome) => ({
      inviteId: outcome.inviteId,
      organizationId: orgId,
      eventType: outcome.success ? ('EMAIL_SENT' as const) : ('EMAIL_FAILED' as const),
      actorProfileId: invitedByProfileId,
      targetEmail: outcome.email,
      ipAddress: null,
      userAgent: null,
      metadata: outcome.success ? {} : { error: outcome.error ?? 'Unknown' }
    }))
  );

  return { emailsSent, emailsFailed: emailOutcomes.length - emailsSent };
}

export interface TAudienceImportOutcome extends AudienceImportResult {
  assigned: number;
  alreadyEnrolledInCourses: number;
  alreadyEnrolledInCohorts: number;
  alreadyEnrolledInPaths: number;
  pendingInvitesRenewed: number;
  skippedPathOnlyCourses: string[];
  skippedPathOnlyCourseNames: string[];
  truncated: number;
}

export async function importAudienceMembers(
  orgId: string,
  data: TImportAudienceMembers,
  invitedByProfileId: string,
  source: TEventSource = 'dashboard'
): Promise<TAudienceImportOutcome> {
  const organization = await getOrganizationById(orgId);
  if (!organization || !organization.siteName) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  // Structured rows when the client parsed a file; otherwise parse the pasted
  // list here so both paths classify identically.
  const parsed = data.recipients?.length
    ? {
        rows: data.recipients.map((recipient, index) => ({
          line: index + 1,
          email: recipient.email.trim().toLowerCase(),
          name: recipient.name,
          courses: recipient.courses ?? [],
          status: isImportableEmail(recipient.email) ? ('ready' as const) : ('invalid_email' as const)
        })),
        truncated: 0
      }
    : parseAudienceImportCsv(data.recipientCsv ?? '');

  // Re-check duplicates across the whole set: the client may have sent
  // structured rows without deduplicating them.
  const seenEmails = new Set<string>();
  const rows: (ParsedImportRow & { status: TAudienceImportRowStatus })[] = parsed.rows.map((row) => {
    if (row.status !== 'ready') return row;
    if (seenEmails.has(row.email)) return { ...row, status: 'duplicate_in_file' as const };

    seenEmails.add(row.email);
    return row;
  });

  const candidateEmails = rows.filter((row) => row.status === 'ready').map((row) => row.email);

  if (candidateEmails.length === 0) {
    // Nothing importable at all is still a successful call with per-row
    // reasons, so the UI can show which rows failed and why.
    return {
      ...buildImportResult(rows, { imported: 0, enrolled: 0, emailsSent: 0, emailsFailed: 0 }),
      assigned: 0,
      alreadyEnrolledInCourses: 0,
      alreadyEnrolledInCohorts: 0,
      alreadyEnrolledInPaths: 0,
      pendingInvitesRenewed: 0,
      skippedPathOnlyCourses: [],
      skippedPathOnlyCourseNames: [],
      truncated: parsed.truncated
    };
  }

  const memberRows = await getOrganizationMembersByNormalizedEmails(orgId, candidateEmails);
  const memberByEmail = new Map(memberRows.map((m) => [m.normalizedEmail, m]));

  const activeInvites = await getActiveOrganizationInvitesByEmails(orgId, candidateEmails);
  const staffInviteEmails = new Set(
    activeInvites
      .filter((inv) => inv.roleId !== ROLE.STUDENT && inv.email)
      .map((inv) => inv.email!.toLowerCase().trim())
  );

  const newEmails: string[] = [];
  const existingStudentProfileIds: string[] = [];
  const pendingStudentEmails: string[] = [];

  // Import what the plan allows and report the overflow, rather than refusing
  // the whole file when it does not fit.
  let seatsLeft = await getRemainingStudentSeats(orgId);
  let renewedSeats = 0;
  const takeSeat = () => {
    if (seatsLeft <= 0) return false;

    seatsLeft -= 1;
    return true;
  };

  for (const row of rows) {
    if (row.status !== 'ready') continue;

    if (staffInviteEmails.has(row.email)) {
      row.status = 'is_staff';
      continue;
    }

    const m = memberByEmail.get(row.email);

    if (!m) {
      if (takeSeat()) {
        newEmails.push(row.email);
      } else {
        row.status = 'over_seat_limit';
      }
      continue;
    }

    // Staff addresses are reported per row rather than rejecting the file: an
    // admin's own address pasted into a 900-row list should not block it.
    if (m.roleId !== ROLE.STUDENT) {
      row.status = 'is_staff';
      continue;
    }

    if (!m.profileId) {
      if (m.hasLapsedInvite) {
        if (!takeSeat()) {
          row.status = 'over_seat_limit';
          continue;
        }

        renewedSeats += 1;
      }

      pendingStudentEmails.push(row.email);
      row.status = 'invite_resent';
      continue;
    }

    existingStudentProfileIds.push(m.profileId);
    row.status = 'already_member';
  }

  const fullnamesByEmail = new Map<string, string>();
  for (const row of rows) {
    if (row.status !== 'ready' && row.status !== 'invite_resent') continue;

    const fullname = row.name?.trim();
    if (fullname) fullnamesByEmail.set(row.email, fullname);
  }

  const { courseIds, courseNames } = await resolveCourseIdsAndNamesForImport(orgId, data);
  const cohorts = await resolveCohortsForImport(orgId, data);
  const cohortIds = cohorts.map((cohort) => cohort.id);
  const { pathIds, pathNames } = await resolvePathIdsAndNamesForImport(orgId, data);
  const accessNames = [...courseNames, ...cohorts.map((cohort) => cohort.name).filter(Boolean), ...pathNames];
  const accessNamesLabel = accessNames.length > 0 ? accessNames.join(', ') : undefined;

  const { directCourseIds, skippedPathOnly: skippedCourses } = await splitPathOnlyCourses(courseIds);
  const courseGroups = directCourseIds.length > 0 ? await getOrgCourseGroups(orgId, directCourseIds) : [];

  // Existing platform users get their profile linked on the new org row so
  // course, cohort and path enrollment (which match org members by profile)
  // reach them.
  const newEmailProfiles = newEmails.length > 0 ? await getProfilesByEmails(newEmails) : [];
  const profileIdByEmail = new Map(
    newEmailProfiles
      .filter((profile) => profile.email)
      .map((profile) => [profile.email!.toLowerCase().trim(), profile.id])
  );

  const enrolment: TAudienceEnrolment = {
    orgId,
    organization,
    shouldSendEmail: data.sendEmail,
    source,
    actorProfileId: invitedByProfileId
  };
  const inviteInput = { orgId, courseIds, cohortIds, pathIds, invitedByProfileId, fullnamesByEmail };
  const afterCommit: TAfterCommit = [];

  // Seat check, member rows, course and cohort access and the invites commit together under the seat lock: a seat
  // the check grants is taken before the lock is released, and a failure cannot leave member rows without an invite.
  const committed = await db.transaction(async (tx) => {
    const getCohortCourses = lazyCohortCourses(cohortIds, tx);
    let addedEmails: string[] = [];

    const seatsNeeded = newEmails.length + renewedSeats;
    const studentMilestoneNotification =
      seatsNeeded > 0 ? await assertStudentCapacityOrThrow(orgId, seatsNeeded, tx, { deferNotification: true }) : null;

    if (studentMilestoneNotification) {
      afterCommit.push(() => {
        notifyStudentMilestone(studentMilestoneNotification).catch((error) => {
          console.error('notifyStudentMilestone error:', error);
        });
      });
    }

    if (newEmails.length > 0) {
      const insertedMembers = await createOrganizationMembers(
        newEmails.map((email) => ({
          organizationId: orgId,
          email,
          profileId: profileIdByEmail.get(email),
          roleId: ROLE.STUDENT,
          verified: false
        })),
        tx
      );

      if (insertedMembers.length > 0) {
        afterCommit.push(async () => {
          await invalidateOrgStats(orgId);

          for (const insertedMember of insertedMembers) {
            await emitOrganizationMemberWebhookEvent(
              'organization.member.added',
              orgId,
              insertedMember,
              invitedByProfileId
            );
          }
        });
      }

      const insertedEmails = new Set(insertedMembers.map((member) => (member.email ?? '').toLowerCase()));
      addedEmails = newEmails.filter((email) => insertedEmails.has(email));
      const addedConcurrently = new Set(newEmails.filter((email) => !insertedEmails.has(email)));

      for (const row of rows) {
        if (row.status === 'ready' && addedConcurrently.has(row.email)) {
          row.status = 'already_member';
        }
      }
    }

    const existingStudentEmails =
      courseGroups.length > 0 || cohorts.length > 0
        ? await getStudentEmailsByProfileId(orgId, existingStudentProfileIds, tx)
        : new Map<string, string>();

    const assignedToCourses = await enrollAudienceStudentProfilesInCourses(
      enrolment,
      existingStudentEmails,
      existingStudentProfileIds,
      courseGroups,
      tx,
      afterCommit
    );
    const assignedToCohorts = await enrollAudienceStudentProfilesInCohorts(
      enrolment,
      existingStudentEmails,
      existingStudentProfileIds,
      cohorts,
      getCohortCourses,
      tx,
      afterCommit
    );

    const addedEmailSet = new Set(addedEmails);
    const addedProfiles = newEmailProfiles.filter((profile) =>
      addedEmailSet.has((profile.email ?? '').toLowerCase().trim())
    );
    const addedProfileEmails = new Map(addedProfiles.map((profile) => [profile.id, profile.email ?? '']));
    const addedProfileIds = addedProfiles.map((profile) => profile.id);

    // Welcome emails stay off for new members: their invite email already names the courses and cohorts.
    await enrollAudienceStudentProfilesInCourses(
      { ...enrolment, shouldSendEmail: false },
      addedProfileEmails,
      addedProfileIds,
      courseGroups,
      tx,
      afterCommit
    );
    const addedToCohorts = await enrollAudienceStudentProfilesInCohorts(
      { ...enrolment, shouldSendEmail: false },
      addedProfileEmails,
      addedProfileIds,
      cohorts,
      getCohortCourses,
      tx,
      afterCommit
    );

    const newInvites = await createStudentOrgInvites(tx, { ...inviteInput, emails: addedEmails });
    const renewedInvites = await createStudentOrgInvites(tx, { ...inviteInput, emails: pendingStudentEmails });

    return {
      assignedToCourses,
      assignedToCohorts,
      skippedPathOnly: mergeSkippedPathOnly(
        skippedCourses,
        assignedToCohorts.skippedPathOnly,
        addedToCohorts.skippedPathOnly
      ),
      addedProfileIds,
      newInvites: newInvites.invites,
      renewedInvites: renewedInvites.invites
    };
  });

  await runAfterCommit(afterCommit);

  // Path enrolment runs its own idempotent transaction per pair, under the capacity lock, so re-running repairs it.
  const assignedToPaths = await enrollAudienceStudentProfilesInPaths(
    orgId,
    organization,
    existingStudentProfileIds,
    pathIds,
    data.sendEmail
  );

  if (committed.addedProfileIds.length > 0) {
    await enrollAudienceStudentProfilesInPaths(orgId, organization, committed.addedProfileIds, pathIds, false);
  }

  const inviteOutcome = await sendStudentOrgInviteEmails({
    orgId,
    organization,
    invites: committed.newInvites,
    accessNamesLabel,
    invitedByProfileId,
    shouldSendEmail: data.sendEmail
  });
  const pendingOutcome = await sendStudentOrgInviteEmails({
    orgId,
    organization,
    invites: committed.renewedInvites,
    accessNamesLabel,
    invitedByProfileId,
    shouldSendEmail: data.sendEmail
  });

  const { assignedToCourses, assignedToCohorts, skippedPathOnly } = committed;
  const imported = committed.newInvites.length;

  captureLearnerInvited({
    profileId: invitedByProfileId,
    orgId,
    target: cohortIds.length > 0 ? 'cohort' : 'org',
    inviteType: 'email',
    count: imported + pendingStudentEmails.length,
    cohortId: cohortIds.length === 1 ? cohortIds[0] : undefined,
    source
  });

  return {
    ...buildImportResult(rows, {
      imported,
      enrolled: assignedToCourses.assigned + assignedToCohorts.assigned + assignedToPaths.assigned,
      emailsSent:
        assignedToCourses.emailsSent +
        assignedToCohorts.emailsSent +
        assignedToPaths.emailsSent +
        inviteOutcome.emailsSent +
        pendingOutcome.emailsSent,
      emailsFailed: inviteOutcome.emailsFailed + pendingOutcome.emailsFailed
    }),
    // Kept for the existing snackbar, which reads these directly.
    assigned: assignedToCourses.assigned + assignedToCohorts.assigned + assignedToPaths.assigned,
    alreadyEnrolledInCourses: assignedToCourses.alreadyEnrolled,
    alreadyEnrolledInCohorts: assignedToCohorts.alreadyEnrolled,
    alreadyEnrolledInPaths: assignedToPaths.alreadyEnrolled,
    pendingInvitesRenewed: pendingStudentEmails.length,
    skippedPathOnlyCourses: skippedPathOnly.courseIds,
    skippedPathOnlyCourseNames: skippedPathOnly.courseNames,
    truncated: parsed.truncated
  };
}

/** One row per submitted recipient, in order, with the outcome for each. */
function buildImportResult(
  rows: (ParsedImportRow & { status: TAudienceImportRowStatus })[],
  totals: { imported: number; enrolled: number; emailsSent: number; emailsFailed: number }
): AudienceImportResult {
  return {
    ...totals,
    rows: rows.map((row) => ({
      email: row.email,
      name: row.name,
      status: row.status
    }))
  };
}

export async function resendAudienceInvite(orgId: string, data: TAudienceInviteByEmail, invitedByProfileId: string) {
  const organization = await getOrganizationById(orgId);
  if (!organization || !organization.siteName) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  const member = await getStudentOrganizationMemberByOrgAndEmail(orgId, data.email);
  if (!member) {
    throw new AppError('Audience member not found', ErrorCodes.VALIDATION_ERROR, 404, 'email');
  }
  if (member.profileId) {
    throw new AppError('Member has already joined', ErrorCodes.VALIDATION_ERROR, 400, 'email');
  }

  const emailToUse = member.email.toLowerCase().trim();

  const latestInvite = await getLatestOrganizationInviteRowByOrgAndEmail(orgId, emailToUse);
  const courseIdsFromMetadata = parseCourseIdsFromInviteMetadata(latestInvite?.metadata);
  const cohortIdsFromMetadata = parseCohortIdsFromInviteMetadata(latestInvite?.metadata);
  const pathIdsFromMetadata = parsePathIdsFromInviteMetadata(latestInvite?.metadata);
  const previousFullname = parseFullnameFromInviteMetadata(latestInvite?.metadata);

  let courseIds: string[] = [];
  let courseNames: string[] = [];
  if (courseIdsFromMetadata.length > 0) {
    // One page sized to the requested ids: the default page of 20 would
    // silently drop courses from invites that carry more.
    const courses = await getOrgCourses({
      orgId,
      courseIds: courseIdsFromMetadata,
      limit: courseIdsFromMetadata.length
    });
    courseIds = courses.items.map((c) => c.id);
    courseNames = courses.items.map((c) => c.title).filter(Boolean);
  }

  let cohortIds: string[] = [];
  let cohortNames: string[] = [];
  if (cohortIdsFromMetadata.length > 0) {
    const cohorts = await getCohortsByOrg(orgId, cohortIdsFromMetadata);
    cohortIds = cohorts.map((cohort) => cohort.id);
    cohortNames = cohorts.map((cohort) => cohort.name).filter(Boolean);
  }

  let pathIds: string[] = [];
  let pathNames: string[] = [];
  if (pathIdsFromMetadata.length > 0) {
    const paths = await getOrgLearningPathsByIds(orgId, pathIdsFromMetadata);
    pathIds = paths.map((path) => path.id);
    pathNames = paths.map((path) => path.name).filter(Boolean);
  }

  const accessNames = [...courseNames, ...cohortNames, ...pathNames];
  const accessNamesLabel = accessNames.length > 0 ? accessNames.join(', ') : undefined;

  let studentMilestoneNotification: StudentMilestoneNotification | null = null;

  // Resend is a merge with nothing new: the latest invite's resources are
  // re-offered alongside anything still live from earlier invites.
  const { invites: resent, skipped } = await db.transaction(async (tx) => {
    if (await hasLapsedStudentInvite(orgId, member.id, tx)) {
      studentMilestoneNotification = await assertStudentCapacityOrThrow(orgId, 1, tx, { deferNotification: true });
    }

    return supersedeStudentOrgInvites(tx, {
      orgId,
      emails: [emailToUse],
      actorProfileId: invitedByProfileId,
      source: 'AUDIENCE_RESEND',
      add: { courseIds, cohortIds, pathIds },
      fullnamesByEmail: previousFullname ? new Map([[emailToUse, previousFullname]]) : undefined
    });
  });

  if (studentMilestoneNotification) {
    notifyStudentMilestone(studentMilestoneNotification).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }

  const resentInvite = resent[0];

  if (!resentInvite) {
    if (skipped.some((s) => s.reason === 'STAFF_INVITE')) {
      throw new AppError('An active staff invite exists for this email', ErrorCodes.CONFLICT, 409, 'email');
    }
    throw new AppError('Could not resend this invite', ErrorCodes.INTERNAL_ERROR, 500);
  }

  const invite = { id: resentInvite.inviteId };
  const token = resentInvite.token;
  const expiresAt = resentInvite.expiresAt;
  const mergedAccessNamesLabel = resentInvite.accessNamesLabel ?? accessNamesLabel;

  await emitOrganizationInviteAuditWebhooks([
    {
      inviteId: invite.id,
      organizationId: orgId,
      eventType: 'CREATED',
      actorProfileId: invitedByProfileId,
      targetEmail: emailToUse,
      ipAddress: null,
      userAgent: null,
      metadata: {}
    }
  ]);

  let emailSent = false;
  try {
    const inviteLink = buildOrgInviteLink(token, organization);
    await enqueueTransactionalEmail('studentOrgInvite', {
      to: emailToUse,
      fields: {
        email: emailToUse,
        orgName: organization.name,
        inviteLink,
        expiresAt: getExpiryLabel(expiresAt),
        courseNames: mergedAccessNamesLabel,
        branding: buildEmailBranding(organization)
      },
      from: buildEmailFromName(`${organization.name} (via ClassroomIO.com)`),
      organizationId: orgId,
      idempotencyKey: `student-org-invite:${invite.id}`
    });

    emailSent = true;
    // Optimistic EMAIL_SENT — worker handles retries; final failure flips
    // email_delivery to `failed` for operator follow-up.
    await recordOrganizationInviteAudits([
      {
        inviteId: invite.id,
        organizationId: orgId,
        eventType: 'EMAIL_SENT',
        actorProfileId: invitedByProfileId,
        targetEmail: emailToUse,
        ipAddress: null,
        userAgent: null,
        metadata: {}
      }
    ]);
  } catch (emailError) {
    const message = emailError instanceof Error ? emailError.message : 'Unknown email error';
    await recordOrganizationInviteAudits([
      {
        inviteId: invite.id,
        organizationId: orgId,
        eventType: 'EMAIL_FAILED',
        actorProfileId: invitedByProfileId,
        targetEmail: emailToUse,
        ipAddress: null,
        userAgent: null,
        metadata: { error: message }
      }
    ]);
  }

  return { emailSent };
}

export async function revokeAudiencePendingInvite(
  orgId: string,
  data: TAudienceInviteByEmail,
  revokedByProfileId: string
) {
  const member = await getStudentOrganizationMemberByOrgAndEmail(orgId, data.email);
  if (!member) {
    throw new AppError('Audience member not found', ErrorCodes.VALIDATION_ERROR, 404, 'email');
  }
  if (member.profileId) {
    throw new AppError('Member has already joined', ErrorCodes.VALIDATION_ERROR, 400, 'email');
  }

  const emailToUse = member.email.toLowerCase().trim();

  const hasActive = await hasActiveOrganizationInviteForEmail(orgId, emailToUse);
  if (!hasActive) {
    throw new AppError('No active pending invite to revoke', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const revoked = await revokeActiveOrganizationInvitesByEmails(orgId, [emailToUse], revokedByProfileId);
  if (revoked.length === 0) {
    throw new AppError('No invite was revoked', ErrorCodes.VALIDATION_ERROR, 400);
  }

  await recordOrganizationInviteAudits(
    revoked.map((inv) => ({
      inviteId: inv.id,
      organizationId: orgId,
      eventType: 'REVOKED' as const,
      actorProfileId: revokedByProfileId,
      targetEmail: emailToUse,
      ipAddress: null,
      userAgent: null,
      metadata: { reason: 'audience_revoked_by_admin' }
    }))
  );

  return { revoked: true };
}

export interface TAssignAudienceToCoursesResult {
  assigned: number;
  alreadyEnrolled: number;
  emailsSent: number;
  skippedPathOnlyCourses: string[];
  skippedPathOnlyCourseNames: string[];
}

export async function assignAudienceToCourses(
  orgId: string,
  data: TAssignAudienceCourses,
  source: TEventSource = 'dashboard',
  actorProfileId: string | null = null
): Promise<TAssignAudienceToCoursesResult> {
  const organization = await getOrganizationById(orgId);
  if (!organization) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  const courseIds = data.courseIds ?? [];
  const cohortIds = data.cohortIds ?? [];

  const allCourseGroups = courseIds.length > 0 ? await getOrgCourseGroups(orgId, courseIds) : [];
  if (courseIds.length > 0 && allCourseGroups.length === 0) {
    throw new AppError('No valid courses found', ErrorCodes.VALIDATION_ERROR, 400, 'courseIds');
  }

  const { directCourseIds, skippedPathOnly: skippedCourses } = await splitPathOnlyCourses(
    allCourseGroups.map((courseGroup) => courseGroup.courseId)
  );
  const directCourseIdSet = new Set(directCourseIds);
  const courseGroups = allCourseGroups.filter((courseGroup) => directCourseIdSet.has(courseGroup.courseId));

  const cohorts = cohortIds.length > 0 ? await getCohortsByOrg(orgId, cohortIds) : [];
  if (cohortIds.length > 0 && cohorts.length === 0) {
    throw new AppError('No valid cohorts found', ErrorCodes.VALIDATION_ERROR, 400, 'cohortIds');
  }

  const enrolment: TAudienceEnrolment = {
    orgId,
    organization,
    shouldSendEmail: data.sendEmail,
    source,
    actorProfileId
  };
  const afterCommit: TAfterCommit = [];

  const { assignedToCourses, assignedToCohorts } = await db.transaction(async (tx) => {
    const studentEmails = await getStudentEmailsByProfileId(orgId, data.profileIds, tx);
    const getCohortCourses = lazyCohortCourses(
      cohorts.map((cohort) => cohort.id),
      tx
    );
    const assignedToCourses = await enrollAudienceStudentProfilesInCourses(
      enrolment,
      studentEmails,
      data.profileIds,
      courseGroups,
      tx,
      afterCommit
    );
    const assignedToCohorts = await enrollAudienceStudentProfilesInCohorts(
      enrolment,
      studentEmails,
      data.profileIds,
      cohorts,
      getCohortCourses,
      tx,
      afterCommit
    );

    return { assignedToCourses, assignedToCohorts };
  });

  await runAfterCommit(afterCommit);

  const skippedPathOnly = mergeSkippedPathOnly(skippedCourses, assignedToCohorts.skippedPathOnly);

  return {
    assigned: assignedToCourses.assigned + assignedToCohorts.assigned,
    alreadyEnrolled: assignedToCourses.alreadyEnrolled + assignedToCohorts.alreadyEnrolled,
    emailsSent: assignedToCourses.emailsSent + assignedToCohorts.emailsSent,
    skippedPathOnlyCourses: skippedPathOnly.courseIds,
    skippedPathOnlyCourseNames: skippedPathOnly.courseNames
  };
}

export async function updatePendingAudienceMemberEmail(
  orgId: string,
  memberId: number,
  data: { email: string; sendEmail: boolean },
  invitedByProfileId: string
) {
  const organization = await getOrganizationById(orgId);
  if (!organization) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  const existingMember = await getOrganizationAudienceMember(orgId, memberId);
  if (!existingMember) {
    throw new AppError('Audience member not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (existingMember.profileId) {
    throw new AppError(
      'Only pending audience members can be updated through this endpoint',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'memberId'
    );
  }

  const normalizedEmail = data.email.toLowerCase().trim();
  const currentEmail = existingMember.email.toLowerCase().trim();

  if (!normalizedEmail) {
    throw new AppError('Email is required', ErrorCodes.VALIDATION_ERROR, 400, 'email');
  }

  const emailChanged = normalizedEmail !== currentEmail;

  if (emailChanged) {
    const matchingMembers = await getOrganizationMembersByNormalizedEmails(orgId, [normalizedEmail]);

    if (matchingMembers.length > 0) {
      throw new AppError('An audience member with this email already exists', ErrorCodes.CONFLICT, 409, 'email');
    }
  }

  // An expired invite is no longer "active", but its resources still belong
  // to this member, so they are carried over alongside every live invite.
  const latestInvite = await getLatestOrganizationInviteRowByOrgAndEmail(orgId, currentEmail);
  const fullnamesByEmail = new Map<string, string>();
  const previousFullname = parseFullnameFromInviteMetadata(latestInvite?.metadata);
  if (previousFullname) fullnamesByEmail.set(normalizedEmail, previousFullname);

  let studentMilestoneNotification: StudentMilestoneNotification | null = null;

  // Seat check, staff check, member update, the merged invite and the old
  // address's revocation commit together. Staff invites on either address are never touched.
  const committed = await db.transaction(async (tx) => {
    if (await hasLapsedStudentInvite(orgId, memberId, tx)) {
      studentMilestoneNotification = await assertStudentCapacityOrThrow(orgId, 1, tx, { deferNotification: true });
    }

    // Advisory locks before the FOR UPDATE reads below: the same order as
    // supersedeStudentOrgInvites, so a concurrent supersede of either address
    // waits instead of deadlocking. The lock is re-entrant, so the supersede
    // call further down does not block on it.
    await lockOrganizationInviteEmails(orgId, [currentEmail, normalizedEmail], tx);

    if (emailChanged) {
      const activeInvitesForNewEmail = await getActiveOrganizationInvitesByEmails(orgId, [normalizedEmail], tx);

      if (activeInvitesForNewEmail.some((invite) => invite.roleId !== ROLE.STUDENT)) {
        throw new AppError('An active staff invite exists for this email', ErrorCodes.CONFLICT, 409, 'email');
      }
    }

    const currentStudentInvites = (await getActiveOrganizationInvitesByEmails(orgId, [currentEmail], tx)).filter(
      (invite) => invite.roleId === ROLE.STUDENT
    );
    const carriedMetadata = [...currentStudentInvites.map((invite) => invite.metadata), latestInvite?.metadata];
    const courseIds = [...new Set(carriedMetadata.flatMap((metadata) => parseCourseIdsFromInviteMetadata(metadata)))];
    const cohortIds = [...new Set(carriedMetadata.flatMap((metadata) => parseCohortIdsFromInviteMetadata(metadata)))];
    const pathIds = [...new Set(carriedMetadata.flatMap((metadata) => parsePathIdsFromInviteMetadata(metadata)))];

    const member = await updateOrganizationAudienceMember(
      orgId,
      memberId,
      { email: normalizedEmail, verified: false },
      tx
    );

    if (!member) {
      throw new AppError('Audience member not found', ErrorCodes.NOT_FOUND, 404);
    }

    const inviteBatch = await createStudentOrgInvites(tx, {
      orgId,
      emails: [normalizedEmail],
      courseIds,
      cohortIds,
      pathIds,
      invitedByProfileId,
      fullnamesByEmail
    });
    const newInvite = inviteBatch.invites[0];

    // Same address: supersede already merged and revoked its student invites.
    if (emailChanged && currentStudentInvites.length > 0) {
      await revokeOrganizationInvitesByIds(
        currentStudentInvites.map((invite) => invite.id),
        invitedByProfileId,
        tx
      );
      await createOrganizationInviteAudits(
        currentStudentInvites.map((invite) => ({
          inviteId: invite.id,
          organizationId: orgId,
          eventType: 'REVOKED' as const,
          actorProfileId: invitedByProfileId,
          targetEmail: currentEmail,
          ipAddress: null,
          userAgent: null,
          metadata: { reason: 'email_changed', mergedInto: newInvite?.inviteId ?? null }
        })),
        tx
      );
    }

    return { member, invites: inviteBatch.invites };
  });

  if (studentMilestoneNotification) {
    notifyStudentMilestone(studentMilestoneNotification).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }

  await sendStudentOrgInviteEmails({
    orgId,
    organization,
    invites: committed.invites,
    accessNamesLabel: undefined,
    invitedByProfileId,
    shouldSendEmail: data.sendEmail
  });

  return committed.member;
}
