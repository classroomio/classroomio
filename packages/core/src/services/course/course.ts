import { AppError, ErrorCodes } from '@cio/utils/errors';
import { sanitizeHtml, sanitizeOptionalHtml, sanitizeUnknownStrings } from '../../utils/sanitize-html';
import {
  createCourseNewsfeed,
  createCourse as createCourseQuery,
  deleteCourse as deleteCourseQuery,
  getCourseById,
  getCourseProgress as getCourseProgressQuery,
  getCourseWithRelations,
  getOrgIdByCourseId,
  updateCourse as updateCourseQuery
} from '@cio/db/queries/course';
import {
  addGroupMember,
  createGroup,
  getCourseOrgAdminAccess,
  getCourseProgramAccess,
  getGroupMemberIdByCourseAndProfile,
  getGroupMemberIdByGroupAndProfile,
  insertGroupMembersOnConflictDoNothing
} from '@cio/db/queries/group';
import { grantCourseAccess, isCourseGrantedOnlyByUnpublishedPaths } from '@cio/db/queries/learning-path';
import {
  getLastLogin,
  getLastSeenForUserIds,
  getLessonsWithCompletion,
  getProfileCourseProgress,
  getUserExercisesStats
} from '@cio/db/queries/student-progress';
import { getStudentCourseProgressImpactCounts } from '@cio/db/queries/course/reset-progress';
import { getActivitiesByCourseId } from '@cio/db/queries/activity';
import { getScormActivityStatsForProfile } from '@cio/db/queries/scorm/report';
import { listScormUnitSummariesForActivities } from '@cio/db/queries/activity/package-unit';
import { getCourseGroupId } from '@cio/db/queries/course/people';

import { ContentType, ROLE, resolveLiveSessionReminderOffsets } from '@cio/utils/constants';
import type { TCreatedVia } from '@cio/utils/constants/created-via';
import { isTypeAllowedForFormat } from '@cio/utils/constants/course-format';
import { isPublishedComplianceMissingDeadline, resolveCourseCertificateDeadline } from '@cio/utils/functions';
import type { TCourse } from '@cio/db/types';
import type { DbOrTxClient } from '@cio/db/drizzle';
import {
  validatePaidCourseState,
  NonAutoGradableQuestionOffender,
  type TCourseCreate
} from '@cio/utils/validation/course';
import { db } from '@cio/db/drizzle';
import { sealBlockVersionsOnPublish } from '../block/block-version';
import { sealLatestLessonRevisionsForCourse } from '@cio/db/queries/block';
import * as schema from '@cio/db/schema';
import { and, eq } from 'drizzle-orm';
import { skipRemovedOffsetReminderDeliveries } from '@cio/db/queries/course/live-session-reminder';
import { updateExercise } from '@cio/db/queries/exercise/exercise';
import { getProfileById } from '@cio/db/queries/auth';
import {
  getOrganizationMemberIdByOrgAndProfile,
  insertOrganizationMembersOnConflictDoNothing
} from '@cio/db/queries/organization';
import { isPaymentBlocked } from '@cio/utils/plans';
import { assertCourseCapacityOrThrow } from './course-limit';
import { countAccountStudents, countNewAccountStudents } from '@cio/db/queries/limits';
import { getEffectiveOrgLimits } from '../organization/effective-limits';
import type { StudentSeatCandidate } from '../organization/student-capacity';
import { createActivities } from '@cio/db/queries/activity';
import { ACTIVITY_PROVIDERS } from '../activity/providers';
import { resolveItemSlug } from './slug';
import { env } from '../../config/env';
import { invalidateAnalyticsCourseStructure } from '../../utils/redis/analytics-cache';
import { invalidateOrgStats } from '../../utils/redis/org-stats-cache';
import { afterCommit, joinClient, type TJoinTransaction } from '../../utils/join-transaction';
import { captureCourseEvent, captureServerEvent, type TEventSource } from '../posthog';
import { annotateCourseContentWithProgression } from './progression';
import { getCoursePathLockForStudent } from '../learning-path/course-lock';
import { scheduleCoursePathsProgressSync } from '../learning-path/progress-sync-jobs';
import { buildCourseContent, calcPercentageWithRounding, DEFAULT_CONTENT_GROUPING, type CourseContent } from './utils';
import { assertNoActivitiesForPublicConversion, getPublicConversionOffenders } from './public-course-guard';

function resolvePublishChange(before: boolean | null, after: boolean | null): 'published' | 'unpublished' | null {
  if (Boolean(before) === Boolean(after)) return null;

  return after ? 'published' : 'unpublished';
}

export interface UpdateCourseResult {
  course: TCourse;
  conversionOffenders?: NonAutoGradableQuestionOffender[] | null;
  /** True when this update took the course from unpublished to published. */
  publishedNow: boolean;
  publishChange?: 'published' | 'unpublished' | null;
  /**
   * True when the content-grouping setting changed. Callers that pass a transaction must drop the cached analytics
   * structure after it commits; this call skips the invalidation while it does not own the transaction.
   */
  groupingChanged: boolean;
}

export interface TUpdateCourseOptions {
  deferPathSync?: boolean;
}

/**
 * Whether `candidate` would be turned away from this org right now: a person who already holds a learner seat in the
 * account always gets in, anyone else needs a free seat. Without a candidate it answers for someone new. Mirrors the
 * check in `apps/api/src/services/organization/student-limit.ts`, duplicated here since packages/core can't depend on
 * the api app.
 */
async function isStudentLimitReached(orgId: string, candidate?: StudentSeatCandidate): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return false;

  const effective = await getEffectiveOrgLimits(orgId);
  const limit = effective.limits.students.limit;
  let used: number | undefined;

  if (candidate) {
    const seats = await countNewAccountStudents(effective.accountOrgIds, [candidate]);
    if (seats.newStudents <= 0) return false;
    used = seats.currentCount;
  }

  if (isPaymentBlocked(effective.plan)) return true;
  if (!Number.isFinite(limit)) return false;

  used ??= await countAccountStudents(effective.accountOrgIds);

  return used + 1 > limit;
}

export async function ensureProgramCourseAccess(courseId: string, profileId: string) {
  const access = await getCourseProgramAccess(courseId, profileId);
  if (!access) {
    return false;
  }

  const organizationId = access.organizationId;
  if (!organizationId) {
    return false;
  }

  const normalizedEmail = access.profileEmail?.trim() || undefined;

  if (access.roleId === ROLE.STUDENT) {
    const existingMemberId = await getOrganizationMemberIdByOrgAndProfile(organizationId, profileId);
    if (!existingMemberId && (await isStudentLimitReached(organizationId, { profileId, email: normalizedEmail }))) {
      throw new AppError(
        'This organization has reached its student limit on the Free plan',
        ErrorCodes.UPGRADE_REQUIRED,
        403
      );
    }
  }

  await db.transaction(async (tx) => {
    await insertOrganizationMembersOnConflictDoNothing(
      [
        {
          organizationId,
          roleId: access.roleId,
          profileId,
          email: normalizedEmail,
          verified: true
        }
      ],
      tx
    );

    await insertGroupMembersOnConflictDoNothing(
      [
        {
          groupId: access.courseGroupId,
          roleId: access.roleId,
          profileId,
          email: normalizedEmail ?? undefined
        }
      ],
      tx
    );

    const groupMemberId = await getGroupMemberIdByGroupAndProfile(access.courseGroupId, profileId, tx);

    if (groupMemberId) {
      await grantCourseAccess(
        {
          groupmemberId: groupMemberId,
          courseId,
          profileId,
          source: 'PROGRAM'
        },
        tx
      );
    }
  });

  if (access.roleId === ROLE.STUDENT) {
    await invalidateOrgStats(organizationId);
  }

  return true;
}

/**
 * Whether the course stays closed to the profile because they hold it only through unpublished learning paths.
 * False for an active admin of the course's org and for a member of an active program that includes the course.
 */
export async function isCourseClosedByUnpublishedPaths(courseId: string, profileId: string): Promise<boolean> {
  const isGrantedOnlyByUnpublishedPaths = await isCourseGrantedOnlyByUnpublishedPaths(courseId, profileId);
  if (!isGrantedOnlyByUnpublishedPaths) return false;

  const orgAdminAccess = await getCourseOrgAdminAccess(courseId, profileId);
  if (orgAdminAccess) return false;

  const programAccess = await getCourseProgramAccess(courseId, profileId);

  return !programAccess?.organizationId;
}

/**
 * Resolves the `groupmember` row a user authors course content as, backfilling it for org
 * admins who were never added to the course group. Email is left null so it cannot collide
 * with `unique_group_email` on a pending invite.
 *
 * @returns the group member ID, or null when the user has no claim to the course
 */
export async function ensureCourseGroupMemberId(courseId: string, profileId: string): Promise<string | null> {
  const existingGroupMemberId = await getGroupMemberIdByCourseAndProfile(courseId, profileId);
  if (existingGroupMemberId) return existingGroupMemberId;

  const orgAdminAccess = await getCourseOrgAdminAccess(courseId, profileId);
  if (!orgAdminAccess) return null;

  await insertGroupMembersOnConflictDoNothing([
    { groupId: orgAdminAccess.courseGroupId, roleId: ROLE.ADMIN, profileId }
  ]);

  return getGroupMemberIdByCourseAndProfile(courseId, profileId);
}

function omitUndefinedValues<T extends Record<string, unknown>>(record: T): T {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) as T;
}

function sanitizeCourseMetadata(metadata: TCourse['metadata'] | undefined) {
  if (!metadata) return metadata;

  return {
    ...metadata,
    description: sanitizeOptionalHtml(metadata.description),
    goals: sanitizeOptionalHtml(metadata.goals),
    requirements: sanitizeOptionalHtml(metadata.requirements),
    reward: metadata.reward
      ? {
          ...metadata.reward,
          description: sanitizeOptionalHtml(metadata.reward.description)
        }
      : metadata.reward,
    instructor: metadata.instructor
      ? {
          ...metadata.instructor,
          description: sanitizeHtml(metadata.instructor.description)
        }
      : metadata.instructor,
    reviews: metadata.reviews?.map((review) => ({
      ...review,
      description: sanitizeHtml(review.description)
    }))
  };
}

/**
 * Replaces the stored certificate with the incoming one, keeping the stored QR code placement when the incoming design
 * leaves it out.
 */
function mergeCourseCertificate(
  existing: TCourse['certificate'] | undefined,
  incoming: TCourse['certificate'] | undefined
): TCourse['certificate'] | undefined {
  if (!incoming) return incoming;

  const existingDesign = existing?.design;
  const incomingDesign = incoming.design;
  if (!incomingDesign) return incoming;

  const design = {
    ...incomingDesign,
    verifyPosition: incomingDesign.verifyPosition ?? existingDesign?.verifyPosition,
    verifyPlacements: incomingDesign.verifyPlacements ?? existingDesign?.verifyPlacements
  };

  return { ...incoming, design };
}

function sanitizeCourseCertificate(certificate: TCourse['certificate'] | undefined) {
  if (!certificate) return certificate;

  return {
    ...certificate,
    emailMessage: sanitizeOptionalHtml(certificate.emailMessage)
  };
}

/**
 * Fills launchable module summaries onto activity content items. Courses
 * without activities skip the lookup entirely.
 */
async function attachActivityModules(content: CourseContent): Promise<void> {
  const items = content.grouped ? content.sections.flatMap((section) => section.items) : content.items;
  const activityIds = items.filter((item) => item.type === ContentType.Activity).map((item) => item.id);
  if (activityIds.length === 0) return;

  const summaries = await listScormUnitSummariesForActivities(activityIds);
  const byActivity = new Map<string, { identifier: string; title: string; position: number }[]>();
  for (const summary of summaries) {
    const list = byActivity.get(summary.activityId) ?? [];
    list.push({ identifier: summary.identifier, title: summary.title, position: summary.position });
    byActivity.set(summary.activityId, list);
  }

  for (const item of items) {
    if (item.type === ContentType.Activity) {
      item.modules = byActivity.get(item.id) ?? [];
    }
  }
}

/**
 * Gets a course by ID or slug with all related data
 * @param courseId Course ID (optional if slug provided)
 * @param slug Course slug (optional if courseId provided)
 * @param profileId Profile ID of the current user (optional, for computing lesson completion)
 * @returns Course with all related data
 */
export async function getCourse(courseId?: string, slug?: string, profileId?: string) {
  try {
    if (!courseId && !slug) {
      throw new AppError('Either courseId or slug must be provided', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const course = await getCourseWithRelations(courseId, slug, profileId);
    if (!course) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    const isContentGroupingEnabled = course.metadata?.isContentGroupingEnabled ?? DEFAULT_CONTENT_GROUPING;
    const progressionMode = course.metadata?.progressionMode ?? 'free';
    const roleId = profileId
      ? (course.group?.members?.find((member) => member.profileId === profileId)?.roleId ?? null)
      : null;

    if (roleId === ROLE.STUDENT && !course.isPublished) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    const isHiddenByUnpublishedPaths =
      profileId && roleId === ROLE.STUDENT ? await isCourseClosedByUnpublishedPaths(course.id, profileId) : false;
    if (isHiddenByUnpublishedPaths) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    const pathLock =
      profileId && roleId === ROLE.STUDENT ? await getCoursePathLockForStudent(course.id, profileId) : null;

    const content = profileId
      ? await annotateCourseContentWithProgression({
          courseId: course.id,
          profileId,
          roleId,
          progressionMode,
          contentRows: course.contentItems,
          isContentGroupingEnabled,
          isPathLocked: pathLock !== null
        })
      : buildCourseContent(course.contentItems, isContentGroupingEnabled);

    await attachActivityModules(content);

    const { contentItems, org: courseOrg, ...rest } = course;

    const viewer = profileId ? { profileId } : undefined;
    const studentLimitReached = courseOrg ? await isStudentLimitReached(courseOrg.id, viewer) : false;

    const base = {
      ...rest,
      content,
      pathLock,
      studentLimitReached,
      metadata: {
        ...course.metadata,
        progressionMode
      }
    };

    if (courseOrg) {
      return {
        ...base,
        org: {
          id: courseOrg.id,
          name: courseOrg.name,
          siteName: courseOrg.siteName ?? '',
          theme: courseOrg.theme ?? undefined
        }
      };
    }

    return base;
  } catch (error) {
    console.error('Error getting course:', error);
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch course',
      ErrorCodes.COURSE_FETCH_FAILED,
      500
    );
  }
}

/**
 * Creates a new course with group, group member, and default newsfeed
 * @param profileId Profile ID of the creator
 * @param data Course creation data
 * @param join A caller's transaction to write in; side effects are queued on it
 * @returns Created course with group and member information
 */
export async function createCourse(
  profileId: string,
  data: TCourseCreate & { bannerImage?: string },
  source: TCreatedVia = 'dashboard',
  join?: TJoinTransaction
): Promise<{ course: TCourse; groupId: string; memberId: string; activityId: string | null }> {
  try {
    const description = sanitizeHtml(data.description);

    if (!isTypeAllowedForFormat(data.format, data.type)) {
      throw new AppError('Single-activity courses must be Self-paced', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const result = await joinClient(join).transaction(async (tx) => {
      await assertCourseCapacityOrThrow(data.organizationId, 1, tx);

      const [newGroup] = await createGroup(
        {
          name: data.title,
          description,
          organizationId: data.organizationId
        },
        tx
      );

      if (!newGroup) {
        throw new AppError('Failed to create group', ErrorCodes.INTERNAL_ERROR, 500);
      }

      const [newCourse] = await createCourseQuery(
        {
          title: data.title,
          description,
          type: data.type,
          format: data.format ?? 'standard',
          groupId: newGroup.id,
          createdVia: source,
          ...(data.bannerImage ? { bannerImage: data.bannerImage, logo: data.bannerImage } : {}),
          compliance: data.compliance ? sanitizeUnknownStrings(data.compliance) : undefined
        },
        tx
      );

      if (!newCourse) {
        throw new AppError('Failed to create course', ErrorCodes.INTERNAL_ERROR, 500);
      }

      const [newMember] = await addGroupMember(
        {
          profileId,
          groupId: newGroup.id,
          roleId: ROLE.TUTOR
        },
        tx
      );

      if (!newMember) {
        throw new AppError('Failed to add group member', ErrorCodes.INTERNAL_ERROR, 500);
      }

      await createCourseNewsfeed(
        {
          content: sanitizeHtml(`<h2>Welcome to this course 🎉&nbsp;</h2>
<p>Thank you for joining this course and I hope you get the best out of it.</p>`),
          courseId: newCourse.id,
          isPinned: true,
          authorId: newMember.id
        },
        tx
      );

      let activityId: string | null = null;
      if (newCourse.format === 'single_activity') {
        const slug = await resolveItemSlug({ courseId: newCourse.id, title: data.title, dbClient: tx });
        const [activity] = await createActivities(
          [
            {
              courseId: newCourse.id,
              sectionId: null,
              kind: 'scorm',
              title: data.title,
              slug,
              order: 1,
              createdByProfileId: profileId
            }
          ],
          tx
        );
        if (!activity) {
          throw new AppError('Failed to create course', ErrorCodes.INTERNAL_ERROR, 500);
        }

        await ACTIVITY_PROVIDERS.scorm.createDetails(activity.id, {}, tx);
        activityId = activity.id;
      }

      return {
        course: newCourse,
        groupId: newGroup.id,
        memberId: newMember.id,
        activityId
      };
    });

    await afterCommit(join, async () => {
      await invalidateOrgStats(data.organizationId);

      captureServerEvent({
        event: 'course_created',
        distinctId: profileId,
        orgId: data.organizationId,
        properties: {
          course_id: result.course.id,
          course_type: result.course.type,
          is_published: !!result.course.isPublished,
          source
        }
      });
    });

    return result;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create course',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Updates a course
 * @param courseId Course ID
 * @param data Course update data
 * @param dbClient An outer transaction to write in. A caller that passes one and changes
 * `isPublished` schedules `scheduleCoursePathsProgressSync` itself once it commits; without one,
 * a publish change schedules it here.
 * @param options.deferPathSync Skip that schedule: the caller schedules it once after a batch of updates.
 * @returns Updated course
 */
export async function updateCourse(
  courseId: string,
  data: Partial<TCourse>,
  dbClient: DbOrTxClient = db,
  { deferPathSync = false }: TUpdateCourseOptions = {}
): Promise<UpdateCourseResult> {
  try {
    const [existingCourse] = await getCourseById(courseId, dbClient);

    const effectiveCost = data.cost !== undefined ? data.cost : (existingCourse?.cost ?? 0);
    const effectivePaymentLink =
      data.metadata?.paymentLink !== undefined ? data.metadata.paymentLink : existingCourse?.metadata?.paymentLink;

    if (Number(effectiveCost) > 0 && !effectivePaymentLink?.trim()) {
      throw new AppError('Paid courses require a payment link', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const existingMetadata = existingCourse?.metadata;
    const mergedMetadata = data.metadata ? { ...existingMetadata, ...omitUndefinedValues(data.metadata) } : undefined;

    const { logo: legacyLogo, ...dataWithoutLegacyLogo } = data;
    const nextBannerImage = data.bannerImage ?? legacyLogo;

    const mergedCertificate = mergeCourseCertificate(existingCourse?.certificate, data.certificate);

    const sanitizedData: Partial<TCourse> = {
      ...dataWithoutLegacyLogo,
      description: sanitizeOptionalHtml(data.description),
      overview: sanitizeOptionalHtml(data.overview),
      metadata: sanitizeCourseMetadata(mergedMetadata),
      certificate: sanitizeCourseCertificate(mergedCertificate),
      slug: data.slug,
      ...(nextBannerImage !== undefined ? { bannerImage: nextBannerImage, logo: nextBannerImage } : {})
    };

    const [currentCourse] = await getCourseById(courseId, dbClient);
    if (!currentCourse) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    if (data.format !== undefined && data.format !== 'standard') {
      throw new AppError('A course cannot be converted to a single-activity course', ErrorCodes.VALIDATION_ERROR, 400);
    }

    if (currentCourse.format === 'single_activity' && data.type !== undefined) {
      if (!data.type || !isTypeAllowedForFormat(currentCourse.format, data.type)) {
        throw new AppError('Single-activity courses must be Self-paced', ErrorCodes.VALIDATION_ERROR, 400);
      }
    }

    if (data.cost !== undefined || data.metadata !== undefined) {
      const nextCost = data.cost === undefined ? (currentCourse.cost ?? 0) : (data.cost ?? 0);
      const nextMetadata = sanitizedData.metadata ?? currentCourse.metadata;
      const paidCourseIssue = validatePaidCourseState(nextCost, nextMetadata)[0];
      if (paidCourseIssue) {
        throw new AppError(paidCourseIssue.message, ErrorCodes.VALIDATION_ERROR, 400);
      }
    }

    let conversionOffenders: NonAutoGradableQuestionOffender[] | null = null;

    if (data.type !== undefined) {
      const offenders = await getPublicConversionOffenders({
        courseId,
        currentType: currentCourse.type ?? null,
        nextType: data.type,
        dbClient
      });

      if (offenders.length > 0) {
        conversionOffenders = offenders;
        delete sanitizedData.type;
      }

      if (data.type === 'PUBLIC' && currentCourse.type !== 'PUBLIC') {
        await assertNoActivitiesForPublicConversion(courseId, dbClient);
      }
    }

    if (currentCourse.isTemplate && data.isPublished) {
      throw new AppError('Templates cannot be published', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const nextType = sanitizedData.type ?? currentCourse.type;
    const nextIsPublished = data.isPublished ?? currentCourse.isPublished;
    const nextDeadline = resolveCourseCertificateDeadline(currentCourse.certificate?.deadline, data.certificate);

    if (
      isPublishedComplianceMissingDeadline({
        type: nextType,
        isPublished: nextIsPublished,
        deadline: nextDeadline
      })
    ) {
      throw new AppError(
        'Compliance courses require a completion deadline before they can be published',
        ErrorCodes.COMPLIANCE_DEADLINE_REQUIRED,
        400,
        'certificate.deadline'
      );
    }

    const nextIsPrivate = data.isPrivate ?? currentCourse.isPrivate;
    if (nextIsPrivate && nextType === 'PUBLIC') {
      throw new AppError(
        'A course open to anonymous readers cannot be private',
        ErrorCodes.VALIDATION_ERROR,
        400,
        'isPrivate'
      );
    }

    if (nextIsPrivate) {
      sanitizedData.metadata = {
        ...(sanitizedData.metadata ?? currentCourse.metadata),
        allowSelfEnrollment: false
      };
    }

    const courseValues = sanitizeUnknownStrings(sanitizedData);
    const isPublishing = !currentCourse.isPublished && data.isPublished === true;
    const writeCourse = async (client: DbOrTxClient) => {
      const row = await updateCourseQuery(courseId, courseValues, client);
      if (row && isPublishing) {
        await sealBlockVersionsOnPublish(courseId, client);
        await sealLatestLessonRevisionsForCourse(courseId, client);
      }

      return row;
    };
    const updated = isPublishing && dbClient === db ? await db.transaction(writeCourse) : await writeCourse(dbClient);
    if (!updated) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    if (data.metadata?.liveSessionReminderOffsetsMinutes !== undefined) {
      const keptOffsets = resolveLiveSessionReminderOffsets(updated.metadata?.liveSessionReminderOffsetsMinutes);
      await skipRemovedOffsetReminderDeliveries(courseId, keptOffsets, dbClient);
    }

    if (data.status !== undefined) {
      const statsOrgId = await getOrgIdByCourseId(courseId, dbClient);
      await invalidateOrgStats(statsOrgId);
    }

    const groupingChanged =
      (currentCourse.metadata?.isContentGroupingEnabled ?? DEFAULT_CONTENT_GROUPING) !==
      (updated.metadata?.isContentGroupingEnabled ?? DEFAULT_CONTENT_GROUPING);

    if (groupingChanged && dbClient === db) {
      void invalidateAnalyticsCourseStructure(courseId);
    }

    const publishChange = resolvePublishChange(currentCourse.isPublished, updated.isPublished);

    if (publishChange && dbClient === db && !deferPathSync) {
      scheduleCoursePathsProgressSync(courseId);
    }

    return {
      course: updated,
      conversionOffenders,
      publishedNow: !currentCourse.isPublished && !!updated.isPublished,
      publishChange,
      groupingChanged
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update course',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export function captureCoursePublished(
  course: Pick<TCourse, 'id' | 'type' | 'cost'>,
  profileId: string | null | undefined,
  source: TEventSource
): void {
  const isPaid = Number(course.cost ?? 0) > 0;

  captureCourseEvent(course.id, {
    event: 'course_published',
    distinctId: profileId,
    properties: { course_type: course.type, is_paid: isPaid, source }
  });
}

/**
 * Soft deletes a course by setting status to 'DELETED'
 * @param courseId Course ID
 * @returns Deleted course
 */
export async function deleteCourse(courseId: string) {
  try {
    const statsOrgId = await getOrgIdByCourseId(courseId);
    const deleted = await deleteCourseQuery(courseId);
    if (!deleted) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    await invalidateOrgStats(statsOrgId);

    return deleted;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete course',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Gets course progress for a profile
 * @param courseId Course ID
 * @param profileId Profile ID
 * @returns Course progress with counts
 */
export async function getCourseProgress(courseId: string, profileId: string) {
  try {
    const progress = await getCourseProgressQuery(courseId, profileId);
    return progress;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to get course progress',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Gets user course analytics for a specific course
 * @param courseId Course ID
 * @param userId User ID (profile ID)
 * @returns User course analytics data
 */
export async function getUserCourseAnalytics(
  courseId: string,
  userId: string,
  options: { includeProgressImpact?: boolean } = {}
) {
  try {
    const memberId = await getGroupMemberIdByCourseAndProfile(courseId, userId);
    if (!memberId) {
      throw new AppError('Learner not found in this course', ErrorCodes.NOT_FOUND, 404);
    }

    // Get user profile
    const profile = await getProfileById(userId);
    if (!profile) {
      throw new AppError('User profile not found', ErrorCodes.PROFILE_NOT_FOUND, 404);
    }

    const organizationId = await getOrgIdByCourseId(courseId);
    const lastSeen = organizationId ? await getLastLogin(organizationId, userId) : null;

    // Fetch user exercises stats, lessons with completion, and course progress.
    // failOnError makes this single-student detail page distinguish a failed
    // query from an empty one — an error here must render an error, not the
    // "no exercises" empty state.
    const [userExercisesStats, lessons, courseProgress] = await Promise.all([
      getUserExercisesStats(courseId, userId, { failOnError: true }),
      getLessonsWithCompletion(courseId, userId),
      getProfileCourseProgress(courseId, userId, { failOnError: true })
    ]);

    if (!userExercisesStats || !lessons || !courseProgress) {
      throw new AppError('Failed to fetch course analytics data', ErrorCodes.INTERNAL_ERROR, 500);
    }

    const courseActivities = await getActivitiesByCourseId(courseId);
    const activityStats = await getScormActivityStatsForProfile(
      courseActivities.map((activity) => activity.id),
      userId
    );
    const userActivitiesStats = courseActivities.map((activity) => {
      const stat = activityStats.find((entry) => entry.activityId === activity.id);

      return {
        id: activity.id,
        title: activity.title,
        kind: activity.kind,
        isComplete: stat?.completed ?? false,
        attempts: stat?.attempts ?? 0,
        scorePercent: stat?.scorePercent ?? null,
        bestScorePercent: stat?.bestScorePercent ?? null,
        lastLaunchedAt: stat?.lastLaunchedAt ?? null
      };
    });

    // Calculate metrics. Only graded submissions produce a grade — exercises
    // the student has not submitted, or submitted but not yet graded, are
    // absence and must not drag the grade toward zero (em-dash, never a 0).
    const gradedExercises = userExercisesStats.filter((exercise) => exercise.status === 3);
    const totalEarnedPoints = gradedExercises.reduce((sum, exercise) => sum + exercise.score, 0);
    const totalPoints = gradedExercises.reduce((sum, exercise) => sum + exercise.totalPoints, 0);

    // A course is gradeable only if its graded exercises carry points (authored
    // exercise worth 0 points cannot produce a grade). Course grades are
    // already percentages, so this is a plain percentage, not a percent-of-
    // percents. null = "no grade yet", never 0.
    const averageGrade = totalPoints > 0 ? Math.round((totalEarnedPoints / totalPoints) * 100) : null;

    const progressExerciseStats = userExercisesStats.filter((exercise) => exercise.completionPolicy !== 'none');
    const completedExercises = progressExerciseStats.filter((exercise) => exercise.isCompleted).length;
    const totalExercises = courseProgress.exercises_count || 0;
    const activitiesCompleted = courseProgress.activities_completed || 0;
    const activitiesCount = courseProgress.activities_count || 0;

    const lessonsCompleted = courseProgress.lessons_completed || 0;
    const lessonsCount = courseProgress.lessons_count || 0;
    const progressPercentage = calcPercentageWithRounding(
      lessonsCompleted + completedExercises + activitiesCompleted,
      lessonsCount + totalExercises + activitiesCount
    );

    let progressImpact = null;

    if (options.includeProgressImpact) {
      const groupId = await getCourseGroupId(courseId);

      if (groupId) {
        const [groupMember] = await db
          .select({ id: schema.groupmember.id })
          .from(schema.groupmember)
          .where(and(eq(schema.groupmember.groupId, groupId), eq(schema.groupmember.profileId, userId)))
          .limit(1);

        if (groupMember) {
          progressImpact = await getStudentCourseProgressImpactCounts({
            courseId,
            groupMemberId: groupMember.id,
            profileId: userId
          });
        }
      }
    }

    return {
      user: {
        id: userId,
        fullName: profile.fullname || '',
        email: profile.email || '',
        avatarUrl: profile.avatarUrl || '',
        lastSeen: lastSeen || undefined
      },
      averageGrade,
      userExercisesStats,
      userActivitiesStats,
      totalExercises,
      completedExercises,
      lessonsCompleted,
      lessonsCount,
      activitiesCompleted,
      activitiesCount,
      progressPercentage,
      progressImpact
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError('Failed to get user exercises stats', ErrorCodes.INTERNAL_ERROR, 500);
  }
}

export type { CourseContent, CourseContentItem } from './utils';
