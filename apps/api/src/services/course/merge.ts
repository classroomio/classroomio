import {
  CourseMergeError,
  buildCourseMergePlan,
  createCourseMergeRequest,
  claimCourseMergeRevert,
  previewCourseMergeRevert,
  releaseCourseMergeRevert,
  suggestCourseMergeGroups
} from '@cio/core/services/course/merge';
import {
  getCourseMerge,
  getMergeCoursesByIds,
  getMergedCourseRedirectBySlug,
  listCourseMerges,
  transitionCourseMerge
} from '@cio/db/queries/course';
import { enqueueCourseMergeRevert, enqueueCourseMergeRun } from '@cio/jobs';
import type { TCourseMergePlanRequest, TStartCourseMerge } from '@cio/utils/validation/course';

import { AppError, ErrorCodes } from '@api/utils/errors';

const MERGE_ERROR_STATUS = {
  MERGE_BLOCKED: { code: ErrorCodes.COURSE_MERGE_BLOCKED, status: 409 },
  COURSE_BUSY: { code: ErrorCodes.COURSE_MERGE_BUSY, status: 409 },
  MERGE_NOT_FOUND: { code: ErrorCodes.COURSE_MERGE_NOT_FOUND, status: 404 },
  MERGE_NOT_UNDOABLE: { code: ErrorCodes.COURSE_MERGE_NOT_UNDOABLE, status: 409 }
} as const;

function toAppError(error: unknown): unknown {
  if (!(error instanceof CourseMergeError)) return error;

  const mapped = MERGE_ERROR_STATUS[error.code];
  return new AppError(error.message, mapped.code, mapped.status);
}

export async function getCourseMergeSuggestions(organizationId: string) {
  return suggestCourseMergeGroups(organizationId);
}

export async function getCourseMergePlan(organizationId: string, input: TCourseMergePlanRequest) {
  return buildCourseMergePlan(organizationId, input.selection, input.actions);
}

/** Validates and queues a merge; the job runs it. */
export async function startCourseMerge(organizationId: string, profileId: string, input: TStartCourseMerge) {
  try {
    const merge = await createCourseMergeRequest(organizationId, profileId, input);
    if (!merge) throw new AppError('Failed to start merge', ErrorCodes.INTERNAL_ERROR, 500);

    try {
      await enqueueCourseMergeRun({ mergeId: merge.id });
    } catch (error) {
      await transitionCourseMerge(merge.id, ['PENDING'], { status: 'FAILED', lastError: 'Could not queue the merge' });
      throw error;
    }

    return toMergeStatus(merge);
  } catch (error) {
    throw toAppError(error);
  }
}

function toMergeStatus(merge: NonNullable<Awaited<ReturnType<typeof getCourseMerge>>>) {
  return {
    id: merge.id,
    status: merge.status,
    primaryCourseId: merge.primaryCourseId,
    copyCourseIds: merge.copyCourseIds,
    progress: merge.progress,
    lastError: merge.lastError,
    createdAt: merge.createdAt,
    completedAt: merge.completedAt,
    undoUntil: merge.undoUntil,
    revertedAt: merge.revertedAt
  };
}

export async function getCourseMergeStatus(organizationId: string, mergeId: string) {
  const merge = await getCourseMerge(mergeId);
  if (!merge || merge.organizationId !== organizationId) {
    throw new AppError('Merge not found', ErrorCodes.COURSE_MERGE_NOT_FOUND, 404);
  }

  return toMergeStatus(merge);
}

export async function getCourseMergeRevertPreview(organizationId: string, mergeId: string) {
  try {
    return await previewCourseMergeRevert(organizationId, mergeId);
  } catch (error) {
    throw toAppError(error);
  }
}

/** Marks the merge as being undone, which locks its courses, then queues the undo. Restores its status if queueing fails. */
export async function startCourseMergeRevert(organizationId: string, mergeId: string, profileId: string) {
  try {
    const previousStatus = await claimCourseMergeRevert(organizationId, mergeId);
    try {
      await enqueueCourseMergeRevert({ mergeId, organizationId, profileId, previousStatus });
    } catch (error) {
      await releaseCourseMergeRevert(mergeId, previousStatus, 'Could not queue the undo');
      throw error;
    }

    return await getCourseMergeStatus(organizationId, mergeId);
  } catch (error) {
    throw toAppError(error);
  }
}

/** Merges this course took part in, as primary or copy, for Settings → Merge history. */
export async function getCourseMergeHistory(organizationId: string, courseId: string) {
  const rows = (await listCourseMerges(courseId)).filter((row) => row.merge.organizationId === organizationId);
  const courseIds = [...new Set(rows.flatMap((row) => [row.merge.primaryCourseId, ...row.merge.copyCourseIds]))];
  const courses = await getMergeCoursesByIds(organizationId, courseIds);
  const titleById = new Map(courses.map((course) => [course.id, course.title]));

  return rows.map((row) => {
    const copyCourses = row.merge.copyCourseIds.map((id) => ({ id, title: titleById.get(id) ?? '' }));
    const primaryCourse = { id: row.merge.primaryCourseId, title: titleById.get(row.merge.primaryCourseId) ?? '' };

    return { ...toMergeStatus(row.merge), createdByName: row.createdByName, primaryCourse, copyCourses };
  });
}

/** The slug a merged copy's URL redirects to, or null when the slug is not a merged copy. */
export async function getMergedCourseRedirect(slug: string): Promise<{ slug: string } | null> {
  const target = await getMergedCourseRedirectBySlug(slug);

  return target?.slug ? { slug: target.slug } : null;
}
