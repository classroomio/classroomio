import { AppError, ErrorCodes, throwAsInternal } from '@api/utils/errors';
import { orgHasCertificatesEnabled } from '@api/utils/plan-features';
import { getLearningPathCertificate, getMemberByPathAndProfile, getPathJourney } from '@cio/db/queries/learning-path';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';

type TPathJourneyStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface TJourneyCourseLike {
  courseId: string;
  title?: string | null;
  isComplete: boolean;
}

export interface TJourneySummary {
  totalCourses: number;
  completedCourses: number;
  isComplete: boolean;
  progressPercent: number;
  status: TPathJourneyStatus;
  currentCourseId: string | null;
  currentCourseTitle: string | null;
}

/**
 * Pure path-progress summary shared by the learner hub and the AI tutor's
 * learning-path tool, so progressPercent, currentCourseId (first incomplete,
 * falling back to the last course) and status always agree. A member who
 * completed the path stays complete (`memberCompleted`) whatever changes
 * later, as `evaluatePathCompletion` keeps them.
 */
export function summarizeJourney(
  courses: TJourneyCourseLike[],
  { memberCompleted = false }: { memberCompleted?: boolean } = {}
): TJourneySummary {
  const totalCourses = courses.length;
  const completedCourses = courses.filter((course) => course.isComplete).length;
  const isComplete = memberCompleted || (totalCourses > 0 && completedCourses === totalCourses);
  const livePercent = totalCourses > 0 ? Math.round((completedCourses / totalCourses) * 100) : 0;
  const progressPercent = isComplete ? 100 : livePercent;
  const currentCourse = courses.find((course) => !course.isComplete) ?? courses.at(-1) ?? null;

  let status: TPathJourneyStatus = 'NOT_STARTED';
  if (isComplete) {
    status = 'COMPLETED';
  } else if (completedCourses > 0) {
    status = 'IN_PROGRESS';
  }

  return {
    totalCourses,
    completedCourses,
    isComplete,
    progressPercent,
    status,
    currentCourseId: currentCourse?.courseId ?? null,
    currentCourseTitle: currentCourse?.title ?? null
  };
}

/**
 * A learner's path hub and in-course stepper: the path, every course in order
 * with live progress and lock state, the course to continue, and whether the
 * path and course certificates can be downloaded. Progress is read live, like
 * the enrolled feed, so the hub and My Learning always agree; nothing is
 * written.
 *
 * `member` is the membership the route middleware resolved. Org admins pass
 * through that middleware without one, so an admin who is also enrolled is
 * looked up here. A student member of an unpublished path gets a 404, the way
 * a student of an unpublished course does; org admins and path tutors still
 * see it.
 */
export async function getPathJourneyService(
  path: TLearningPath,
  member: TLearningPathMember | null,
  profileId: string
) {
  try {
    const activeMember = member ?? (await getMemberByPathAndProfile(path.id, profileId));

    if (!activeMember) {
      throw new AppError('You are not enrolled in this learning path', ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND, 404);
    }

    if (activeMember.roleId === ROLE.STUDENT && !path.isPublished) {
      throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
    }

    const certificatesEnabled = await orgHasCertificatesEnabled(path.organizationId);
    const journey = await getPathJourney({
      pathId: path.id,
      profileId,
      sequentialUnlock: path.sequentialUnlock,
      certificatesEnabled
    });

    // Same rules as evaluatePathCompletion: an empty path is never completed for the first time, a
    // completed member stays complete, and the current course is the first incomplete one, else the last.
    const {
      totalCourses,
      completedCourses,
      isComplete,
      progressPercent: progress,
      status,
      currentCourseId
    } = summarizeJourney(journey.courses, { memberCompleted: activeMember.status === 'COMPLETED' });

    const certificateEnabled = certificatesEnabled && !!path.certificate?.isDownloadable;
    const certificateAvailable = certificateEnabled && (await hasIssuedPathCertificate(activeMember));

    return {
      path: {
        id: path.id,
        publicId: path.publicId,
        name: path.name,
        slug: path.slug,
        description: path.description,
        coverImage: path.coverImage,
        sequentialUnlock: path.sequentialUnlock
      },
      status,
      isComplete,
      progress,
      completedCourses,
      totalCourses,
      currentCourseId,
      enrolledAt: activeMember.enrolledAt,
      completedAt: isComplete ? activeMember.completedAt : null,
      lastProgressAt: journey.lastProgressAt,
      courses: journey.courses,
      certificateEnabled,
      certificateAvailable
    };
  } catch (error) {
    throwAsInternal(error, 'Failed to get learning path journey');
  }
}

/**
 * Whether the member can download the path certificate now, by the download
 * guard's rule: a `COMPLETED` membership holding an issued certificate. A path
 * completed before the plan included certificates has none until progress
 * sync issues it.
 */
async function hasIssuedPathCertificate(member: TLearningPathMember): Promise<boolean> {
  if (member.status !== 'COMPLETED') return false;

  const issued = await getLearningPathCertificate(member.id);

  return !!issued;
}
