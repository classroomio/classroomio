import { assertHeroVideoInOrg, resolvePublicHeroVideo } from '@api/services/assets/hero-video';
import type { TPublicHeroVideo } from '@cio/utils/validation/media';
import { AppError, ErrorCodes, throwAsInternal } from '@api/utils/errors';
import { getPostgresError } from '@cio/utils/errors';
import { generatePathSlug } from '@cio/utils/functions';
import { ROLE } from '@cio/utils/constants';
import { containsDisallowedHrefs } from '@cio/utils/validation/shared';
import { sanitizeHtml } from '@cio/core/utils/sanitize-html';
import { db } from '@cio/db/drizzle';
import type {
  TCreateLearningPathInput,
  TLearningPathListCompletionFilter,
  TLearningPathListEnrollmentFilter,
  TLearningPathListSortBy,
  TLearningPathListSortOrder,
  TLearningPathListStatusFilter,
  TPublicLearningPathsQuery,
  TUpdateLearningPath
} from '@cio/utils/validation/learning-path';
import {
  countActivePathStudents,
  countIssuedCertificates,
  createLearningPath,
  deleteLearningPath,
  enrollMember,
  getLearningPathById,
  getLearningPathByPublicId,
  getLearningPathBySlug,
  getLearningPathCertificateVerification,
  getMemberByPathAndProfile,
  addMemberSource,
  getCourseAuthors,
  getLearningPathIdsByTagSlugs,
  getLearningPathTagIds,
  getLearningPathTagsByPathIds,
  listLearningPathCourses,
  listLearningPaths,
  listPublicLearningPaths,
  lockLearningPathStateForUpdate,
  pathHasPrivateCourse,
  revokeLearningPathGrantsForPath,
  updateLearningPath,
  type TLearningPathCourseDetail,
  type TPaginatedLearningPaths
} from '@cio/db/queries/learning-path';
import type { TLearningPath } from '@cio/db/types';
import type { DbOrTxClient } from '@cio/db/drizzle';
import { JOB_NAMES, QUEUE_NAMES, getQueue, getQueueJobEnvelope, type JobEnvelope } from '@cio/jobs';

import { scheduleLearningPathProgressSync } from './progress-sync-jobs';
import { getCourseMinutes, getPathDurations } from '@cio/core/services/learning-path/duration';
import { resolvePathMinutes } from '@cio/utils/functions/learning-path-course-rules';

import { publishPathCourses, type TPathCoursePublishOptions } from './publish-courses';
import { orgHasCertificatesEnabled } from '@api/utils/plan-features';
import { assertLearningPathsEnabled } from './plan';

export interface TLearningPathDetailCourse extends TLearningPathCourseDetail {
  /** Time to complete the course; null on public views when the path hides durations. */
  durationMinutes: number | null;
  /** Course tutors; null on public views when the path hides authors. */
  authors: Array<{ name: string; avatarUrl: string | null }> | null;
}

export interface TLearningPathDetail extends TLearningPath {
  courses: TLearningPathDetailCourse[];
  certificatesIssued: number;
  totalStudents: number;
  /** What learners see as the path's time to complete; null on public views when hidden. */
  durationMinutes: number | null;
  /** Sum of the visible courses' times, ignoring the override. Team views only. */
  computedDurationMinutes: number | null;
  tagIds: string[];
}

/**
 * Adds per-course time and authors to listed courses. Team views always get both; public and
 * learner views follow the path's show-duration and show-authors switches.
 */
async function decoratePathCourses(
  path: TLearningPath,
  courses: TLearningPathCourseDetail[],
  isTeam: boolean,
  tx: DbOrTxClient
): Promise<{
  courses: TLearningPathDetailCourse[];
  durationMinutes: number | null;
  computedDurationMinutes: number | null;
}> {
  const courseIds = courses.map((course) => course.courseId);
  const showDuration = isTeam || path.showDuration;
  const showAuthors = isTeam || path.showAuthors;
  const [courseMinutes, courseAuthors] = await Promise.all([
    showDuration ? getCourseMinutes(courseIds, tx) : null,
    showAuthors ? getCourseAuthors(courseIds, tx) : null
  ]);
  const visibleMinutes = courses
    .filter((course) => course.visibility === 'active')
    .map((course) => courseMinutes?.get(course.courseId) ?? 0);
  const computedDurationMinutes = courseMinutes ? resolvePathMinutes(null, visibleMinutes) : null;
  const durationMinutes = courseMinutes ? resolvePathMinutes(path.durationMinutesOverride, visibleMinutes) : null;

  const decoratedCourses = courses.map((course) => {
    const courseTutorList = courseAuthors?.get(course.courseId);
    const authors = courseTutorList ? courseTutorList.map(({ name, avatarUrl }) => ({ name, avatarUrl })) : null;

    return {
      ...course,
      durationMinutes: courseMinutes?.get(course.courseId) ?? null,
      authors
    };
  });

  return {
    courses: decoratedCourses,
    durationMinutes,
    computedDurationMinutes: isTeam ? computedDurationMinutes : null
  };
}

/**
 * Resolves a learning path by UUID PK or 8-character publicId.
 */
export async function resolveLearningPath(pathId: string, dbClient?: DbOrTxClient): Promise<TLearningPath> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pathId);
  const path = isUuid ? await getLearningPathById(pathId, dbClient) : await getLearningPathByPublicId(pathId, dbClient);

  if (!path) {
    throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
  }

  return path;
}

/**
 * Checks if a tutor is currently assigned as an active tutor in the learning path.
 */
export async function isTutorAssigned(path: TLearningPath, userId: string, dbClient?: DbOrTxClient): Promise<boolean> {
  const member = await getMemberByPathAndProfile(path.id, userId, dbClient);
  return Boolean(member && member.roleId === ROLE.TUTOR && !member.removedAt);
}

/**
 * Asserts that the caller has management access (Admin or assigned Tutor) to a learning path.
 */
export async function assertCanManageLearningPath(
  path: TLearningPath,
  userId: string,
  orgRoles?: Record<string, number>,
  dbClient?: DbOrTxClient
): Promise<void> {
  const roleId = orgRoles?.[path.organizationId];

  if (roleId === ROLE.ADMIN) {
    return;
  }

  if (roleId === ROLE.TUTOR) {
    const canManage = await isTutorAssigned(path, userId, dbClient);
    if (canManage) {
      return;
    }

    throw new AppError(
      'Only assigned tutors or organization admins can manage this learning path',
      ErrorCodes.UNAUTHORIZED,
      403
    );
  }

  throw new AppError('Only organization team members can manage learning paths', ErrorCodes.UNAUTHORIZED, 403);
}

/**
 * Lists learning paths in an organization for team members.
 * Admins see all paths; Tutors see assigned paths or paths they created.
 * Status, enrollment, completion, sort and order narrow server-side so the
 * URL-driven listing stays stable across pages.
 */
export async function listOrgLearningPaths(
  organizationId: string,
  userId: string,
  orgRoles?: Record<string, number>,
  query?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: TLearningPathListStatusFilter;
    enrollment?: TLearningPathListEnrollmentFilter;
    completion?: TLearningPathListCompletionFilter;
    sort?: TLearningPathListSortBy;
    order?: TLearningPathListSortOrder;
  }
): Promise<TPaginatedLearningPaths> {
  try {
    const roleId = orgRoles?.[organizationId];
    if (roleId !== ROLE.ADMIN && roleId !== ROLE.TUTOR) {
      throw new AppError('Only organization team members can view learning paths', ErrorCodes.UNAUTHORIZED, 403);
    }

    if (roleId === ROLE.ADMIN) {
      return await listLearningPaths(organizationId, {
        page: query?.page,
        limit: query?.limit,
        search: query?.search,
        status: query?.status,
        enrollment: query?.enrollment,
        completion: query?.completion,
        sort: query?.sort,
        order: query?.order
      });
    }

    return await listLearningPaths(organizationId, {
      tutorProfileId: userId,
      page: query?.page,
      limit: query?.limit,
      search: query?.search,
      status: query?.status,
      enrollment: query?.enrollment,
      completion: query?.completion,
      sort: query?.sort,
      order: query?.order
    });
  } catch (error) {
    throwAsInternal(error, 'Failed to list learning paths');
  }
}

/**
 * Creates a new learning path in UNPUBLISHED status. Only organization admins can create paths.
 */
export async function createLearningPathService(
  organizationId: string,
  userId: string,
  data: TCreateLearningPathInput & { cost?: number },
  orgRoles?: Record<string, number>
): Promise<TLearningPath> {
  try {
    const roleId = orgRoles?.[organizationId];
    if (roleId !== ROLE.ADMIN) {
      throw new AppError('Only organization admins can create learning paths', ErrorCodes.UNAUTHORIZED, 403);
    }

    await assertLearningPathsEnabled(organizationId);

    const trimmedName = data.name.trim();
    const trimmedDescription = data.description.trim();

    return await db.transaction(async (tx) => {
      const created = await createLearningPath(
        {
          organizationId,
          createdByProfileId: userId,
          name: trimmedName,
          description: trimmedDescription,
          isPublished: false,
          ...(data.cost !== undefined ? { cost: data.cost } : {})
        },
        tx
      );

      // Mirror course creation: the creator joins as a tutor so they appear in
      // People and analytics like course creators do in course rosters.
      const creatorMember = await enrollMember(
        {
          learningPathId: created.id,
          profileId: userId,
          email: null,
          roleId: ROLE.TUTOR,
          status: 'NOT_STARTED'
        },
        tx
      );
      await addMemberSource({ memberId: creatorMember.id, source: 'DIRECT' }, tx);

      return created;
    });
  } catch (error) {
    throwAsInternal(error, 'Failed to create learning path');
  }
}

/**
 * Fetches learning path detail including ordered courses. The path's team (org admins and its
 * tutors) gets every linked course, unpublished ones included; everyone else gets the courses
 * learners see. A private or unpublished path is 404 for anyone but an org admin or a member, and
 * an unpublished one is 404 for its student members too, like an unpublished course.
 */
export async function getLearningPathDetail(
  pathId: string,
  userId: string,
  orgRoles?: Record<string, number>
): Promise<TLearningPathDetail> {
  try {
    return await db.transaction(async (tx) => {
      const path = await resolveLearningPath(pathId, tx);
      const roleId = orgRoles?.[path.organizationId];
      const isOpenToOrg = path.isPublished && !path.isPrivate;

      if (roleId !== ROLE.ADMIN && !isOpenToOrg) {
        const member = await getMemberByPathAndProfile(path.id, userId, tx);
        const isHiddenFromStudent = member?.roleId === ROLE.STUDENT && !path.isPublished;

        if (!member || member.removedAt || isHiddenFromStudent) {
          throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
        }
      }

      const isTeam = roleId === ROLE.ADMIN || (roleId === ROLE.TUTOR && (await isTutorAssigned(path, userId, tx)));
      const listed = await listLearningPathCourses(path.id, tx, { includeHidden: isTeam });
      const certificatesIssued = isTeam ? await countIssuedCertificates(path.id, tx) : 0;
      const totalStudents = await countActivePathStudents(path.id, tx);
      const decorated = await decoratePathCourses(path, listed, isTeam, tx);
      const tagIds = await getLearningPathTagIds(path.id, tx);

      return {
        ...path,
        ...decorated,
        certificatesIssued,
        totalStudents,
        tagIds
      };
    });
  } catch (error) {
    throwAsInternal(error, 'Failed to get learning path detail');
  }
}

/**
 * Status of a queued bulk enrollment, scoped to the path's organization so an
 * admin of one org cannot read another org's run by guessing a job id.
 */
export async function getBulkPathEnrollmentStatus(
  pathId: string,
  jobId: string,
  userId: string,
  orgRoles?: Record<string, number>,
  pollCount = 0
): Promise<JobEnvelope> {
  const path = await resolveLearningPath(pathId);
  await assertCanManageLearningPath(path, userId, orgRoles);

  const job = await getQueue(QUEUE_NAMES.audience).getJob(jobId);
  const payload = job?.data as { organizationId?: string; pathId?: string } | undefined;

  if (
    !job ||
    job.name !== JOB_NAMES.audience.pathBulkEnroll ||
    payload?.organizationId !== path.organizationId ||
    payload?.pathId !== path.id
  ) {
    throw new AppError('Bulk enrollment not found', ErrorCodes.NOT_FOUND, 404);
  }

  const envelope = await getQueueJobEnvelope(QUEUE_NAMES.audience, jobId, JOB_NAMES.audience.pathBulkEnroll, pollCount);

  if (!envelope) {
    throw new AppError('Bulk enrollment not found', ErrorCodes.NOT_FOUND, 404);
  }

  return envelope;
}

/** `pausedAt` after an update: kept while still paused, stamped on pause, cleared on resume. */
function resolvePausedAt(isPaused: boolean | undefined, currentPausedAt: string | null): string | null | undefined {
  if (isPaused === undefined) return undefined;
  if (!isPaused) return null;

  return currentPausedAt ?? new Date().toISOString();
}

/**
 * Keeps the stored `replacesCourseCertificates` choice when a certificate update leaves it out,
 * so saving the certificate design never resets what a finished path awards.
 */
function keepCertificateChoice(
  next: TUpdateLearningPath['certificate'],
  stored: TLearningPath['certificate']
): TUpdateLearningPath['certificate'] {
  if (!next || next.replacesCourseCertificates !== undefined) return next;

  const storedChoice = stored?.replacesCourseCertificates;
  if (storedChoice === undefined) return next;

  return { ...next, replacesCourseCertificates: storedChoice };
}

type TUpdateLearningPathWithCertificateChoice = TUpdateLearningPath & { replacesCourseCertificates?: boolean };

/** Strips unsafe markup from the HTML email fields before they are stored. */
function sanitizeLearningPathEmailHtml(
  data: TUpdateLearningPathWithCertificateChoice
): TUpdateLearningPathWithCertificateChoice {
  const welcomeEmailMessage = data.welcomeEmailMessage
    ? sanitizeHtml(data.welcomeEmailMessage)
    : data.welcomeEmailMessage;
  const certificate = data.certificate?.emailMessage
    ? { ...data.certificate, emailMessage: sanitizeHtml(data.certificate.emailMessage) }
    : data.certificate;

  return { ...data, welcomeEmailMessage, certificate };
}

/** Publishes a path whose courses were just published, unless another request published it first. */
async function publishLearningPathAfterCourses(
  pathId: string
): Promise<{ updated: TLearningPath; publishedNow: boolean }> {
  return db.transaction(async (tx) => {
    const lockedState = await lockLearningPathStateForUpdate(pathId, tx);
    const wasPublished = lockedState?.isPublished ?? false;
    const updated = await updateLearningPath(pathId, { isPublished: true }, tx);

    if (!updated) {
      throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
    }

    return { updated, publishedNow: !wasPublished };
  });
}

/**
 * Updates learning path properties. The welcome and certificate email HTML is sanitized before it is stored.
 * Publishing an unpublished path also publishes its courses (see `publishPathCourses`) unless
 * `publishOptions.publishCourses` is false, as it is for an API key that may not publish courses. Then
 * the rest of the update is validated and saved with the path still unpublished, the courses go live,
 * and only then the path, so a refused save publishes nothing and no student is evaluated against part
 * of the batch (an unpublished path's progress is left alone).
 * Re-syncs every student's progress when the change alters what it should be: sequential unlock
 * toggled (which courses are locked), the certificate switched on (students who already finished
 * receive theirs), or the path published (its progress is left as it is while unpublished).
 */
export async function updateLearningPathService(
  pathId: string,
  userId: string,
  data: TUpdateLearningPathWithCertificateChoice,
  orgRoles?: Record<string, number>,
  publishOptions: TPathCoursePublishOptions = { eventSource: 'dashboard', publishCourses: true }
): Promise<TLearningPath> {
  try {
    const publishesCourses = data.isPublished === true && publishOptions.publishCourses;

    const savedUpdate = await db.transaction(async (tx) => {
      const path = await resolveLearningPath(pathId, tx);
      await assertCanManageLearningPath(path, userId, orgRoles, tx);
      await assertLearningPathsEnabled(path.organizationId);

      const touchesCertificate = data.certificate !== undefined || data.replacesCourseCertificates !== undefined;

      if (touchesCertificate && !(await orgHasCertificatesEnabled(path.organizationId))) {
        throw new AppError('Certificates require a plan with certificates enabled', ErrorCodes.UPGRADE_REQUIRED, 403);
      }

      if (data.landingPage && containsDisallowedHrefs(data.landingPage)) {
        throw new AppError('Landing page contains disallowed links', ErrorCodes.VALIDATION_ERROR, 400);
      }

      await assertHeroVideoInOrg(data.landingPage?.heroVideo, path.organizationId);

      const lockedState = await lockLearningPathStateForUpdate(path.id, tx);
      const currentIsPrivate = lockedState?.isPrivate ?? path.isPrivate;
      const wasPublished = lockedState?.isPublished ?? path.isPublished;
      const publishesPathAfterCourses = publishesCourses && !wasPublished;
      const firstStepData: TUpdateLearningPathWithCertificateChoice = publishesPathAfterCourses
        ? { ...data, isPublished: undefined }
        : data;
      const nextIsPrivate = data.isPrivate ?? currentIsPrivate;

      if (data.selfEnrollment === true && nextIsPrivate) {
        throw new AppError(
          'Self-enrollment cannot be enabled while the path is private',
          ErrorCodes.VALIDATION_ERROR,
          400,
          'selfEnrollment'
        );
      }

      if (data.selfEnrollment === true && (await pathHasPrivateCourse(path.id, tx))) {
        throw new AppError(
          'Self-enrollment cannot be enabled while the path includes private courses',
          ErrorCodes.VALIDATION_ERROR,
          400,
          'selfEnrollment'
        );
      }

      const sanitizedColumns = sanitizeLearningPathEmailHtml(firstStepData);
      const needsPublicSlug = data.isPublished === true && !data.slug && !path.slug;
      const slug = needsPublicSlug ? generatePathSlug(data.name ?? path.name) : data.slug;
      const { isPaused, replacesCourseCertificates, ...columns } = sanitizedColumns;
      const selfEnrollment = nextIsPrivate ? false : columns.selfEnrollment;
      const pausedAt = resolvePausedAt(isPaused, path.pausedAt);
      const storedCertificate = lockedState?.certificate ?? path.certificate;
      let certificate = keepCertificateChoice(columns.certificate, storedCertificate);

      if (replacesCourseCertificates !== undefined) {
        certificate = columns.certificate
          ? { ...columns.certificate, replacesCourseCertificates }
          : { ...(storedCertificate ?? {}), replacesCourseCertificates };
      }
      const updated = await updateLearningPath(
        path.id,
        { ...columns, slug, selfEnrollment, pausedAt, certificate },
        tx
      );

      if (!updated) {
        throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
      }

      const sequentialUnlockChanged =
        data.sequentialUnlock !== undefined && data.sequentialUnlock !== path.sequentialUnlock;

      const certificateEnabled = !path.certificate?.isDownloadable && !!updated.certificate?.isDownloadable;
      const publishedNow = !wasPublished && updated.isPublished;

      return { updated, sequentialUnlockChanged, certificateEnabled, publishedNow, publishesPathAfterCourses };
    });

    const { sequentialUnlockChanged, certificateEnabled, publishesPathAfterCourses } = savedUpdate;
    let { updated, publishedNow } = savedUpdate;

    if (publishesPathAfterCourses) {
      await publishPathCourses(updated.id, userId, publishOptions.eventSource);
      const publication = await publishLearningPathAfterCourses(updated.id);
      updated = publication.updated;
      publishedNow = publication.publishedNow;
    }

    const needsProgressSync = sequentialUnlockChanged || certificateEnabled || publishedNow;
    if (needsProgressSync) {
      scheduleLearningPathProgressSync({ pathId: updated.id });
    }

    return updated;
  } catch (error) {
    const postgresError = getPostgresError(error);

    if (postgresError?.code === '23505' && postgresError.constraint === 'learning_path_slug_key') {
      throw new AppError('A learning path with this URL slug already exists', ErrorCodes.LEARNING_PATH_SLUG_TAKEN, 409);
    }

    throwAsInternal(error, 'Failed to update learning path');
  }
}

/**
 * Deletes a learning path.
 * Preserves course rows, group members, and student progress. Revokes the
 * path's LEARNING_PATH grants in the same transaction so no access derived
 * from the deleted container can stay live; learners keeping another live
 * grant (independent, cohort, …) are unaffected.
 */
export async function deleteLearningPathService(
  pathId: string,
  orgRoles?: Record<string, number>
): Promise<TLearningPath> {
  try {
    return await db.transaction(async (tx) => {
      const path = await resolveLearningPath(pathId, tx);
      const roleId = orgRoles?.[path.organizationId];

      if (roleId !== ROLE.ADMIN) {
        throw new AppError('Only organization admins can delete learning paths', ErrorCodes.UNAUTHORIZED, 403);
      }

      const deleted = await deleteLearningPath(path.id, tx);

      if (!deleted) {
        throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
      }

      await revokeLearningPathGrantsForPath(path.id, tx);

      return deleted;
    });
  } catch (error) {
    throwAsInternal(error, 'Failed to delete learning path');
  }
}

/**
 * Lists published learning paths for an organization's public catalog.
 * Unauthenticated-safe projection (see listPublicLearningPaths).
 */
export async function listPublicLearningPathsService(organizationId: string, query: TPublicLearningPathsQuery) {
  try {
    const pathIds = await resolvePublicPathTagFilter(organizationId, query.tags);
    const result = await listPublicLearningPaths(
      organizationId,
      { page: query.page, limit: query.limit, search: query.search, pathIds },
      db
    );
    const data = await decoratePublicPathItems(result.data);

    return { ...result, data };
  } catch (error) {
    throwAsInternal(error, 'Failed to list public learning paths');
  }
}

/**
 * Loads a public learning path by organizationId and slug for org-site visitors.
 * Throws a 404 `AppError` when the path is missing, unpublished or private. Only published,
 * listed paths are visible publicly; private paths are reached through membership or the share link.
 */
export async function getPublicLearningPathBySlug(
  organizationId: string,
  slug: string
): Promise<
  Omit<TLearningPathDetail, 'welcomeEmailMessage' | 'createdByProfileId'> & { heroVideo: TPublicHeroVideo | null }
> {
  try {
    const publicPath = await db.transaction(async (tx) => {
      const path = await getLearningPathBySlug(organizationId, slug, tx);

      if (!path || !path.isPublished || path.isPrivate) {
        throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
      }

      const listed = await listLearningPathCourses(path.id, tx, { discoverableOnly: true });
      const certificatesIssued = await countIssuedCertificates(path.id, tx);
      const totalStudents = await countActivePathStudents(path.id, tx);
      const decorated = await decoratePathCourses(path, listed, false, tx);
      const tagIds = await getLearningPathTagIds(path.id, tx);

      const {
        welcomeEmailMessage: _welcomeEmailMessage,
        createdByProfileId: _createdByProfileId,
        certificate,
        ...publicPath
      } = path;
      const { emailMessage: _emailMessage, ...publicCertificate } = certificate ?? {};

      return {
        ...publicPath,
        certificate: publicCertificate,
        ...decorated,
        certificatesIssued,
        totalStudents,
        tagIds
      };
    });
    const heroVideo = await resolvePublicHeroVideo(publicPath.landingPage?.heroVideo, organizationId);

    return { ...publicPath, heroVideo };
  } catch (error) {
    throwAsInternal(error, 'Failed to get public learning path');
  }
}

/**
 * Publicly verifies a learning path certificate by its unique public certificateId.
 */
export async function verifyLearningPathCertificateService(
  certificateId: string
): Promise<Awaited<ReturnType<typeof getLearningPathCertificateVerification>>> {
  try {
    const verified = await getLearningPathCertificateVerification(certificateId);

    if (!verified) {
      throw new AppError('Certificate not found', ErrorCodes.LEARNING_PATH_CERTIFICATE_NOT_FOUND, 404);
    }

    return verified;
  } catch (error) {
    throwAsInternal(error, 'Failed to verify learning path certificate');
  }
}

/**
 * Public catalog items with their tags and, when the path shows it, the time to complete.
 */
export async function decoratePublicPathItems<
  T extends { id: string; showDuration: boolean; durationMinutesOverride: number | null }
>(items: T[]) {
  const [tagsByPath, durations] = await Promise.all([
    getLearningPathTagsByPathIds(items.map((item) => item.id)),
    getPathDurations(
      items.filter((item) => item.showDuration),
      undefined,
      'discoverable'
    )
  ]);

  return items.map((item) => ({
    ...item,
    tags: tagsByPath.get(item.id) ?? [],
    durationMinutes: durations.get(item.id)?.minutes ?? null
  }));
}

/** Resolves catalog tag slugs to the org's matching path ids; undefined means no tag filter. */
export async function resolvePublicPathTagFilter(organizationId: string, tags: string | undefined) {
  const tagSlugs = (tags ?? '')
    .split(',')
    .map((slug) => slug.trim())
    .filter(Boolean);

  if (tagSlugs.length === 0) return undefined;

  return getLearningPathIdsByTagSlugs(organizationId, tagSlugs);
}

/**
 * Updates a path, merging the `replacesCourseCertificates` choice into the stored certificate
 * settings instead of replacing them.
 */
export async function updateLearningPathSettingsService(
  pathId: string,
  userId: string,
  data: TUpdateLearningPathWithCertificateChoice,
  orgRoles?: Record<string, number>,
  publishOptions?: TPathCoursePublishOptions
): Promise<TLearningPath> {
  return updateLearningPathService(pathId, userId, data, orgRoles, publishOptions);
}
