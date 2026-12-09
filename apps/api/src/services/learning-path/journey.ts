import { AppError, ErrorCodes, throwAsInternal } from '@api/utils/errors';
import { orgHasCertificatesEnabled } from '@api/utils/plan-features';
import {
  getCourseAuthors,
  getLearningPathCertificate,
  getLearningPathCourseSlot,
  getMemberByPathAndProfile,
  getPathJourney,
  markMemberCourseOpened
} from '@cio/db/queries/learning-path';
import { syncPathProgressForMember } from '@cio/core/services/learning-path/progress-sync';
import { getCourseMinutes } from '@cio/core/services/learning-path/duration';
import { resolvePathMinutes } from '@cio/utils/functions/learning-path-course-rules';
import type { TPathJourneyCourse } from '@cio/db/queries/learning-path';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';

import { evaluateMemberPathCourses, type TPathCourseState } from '@cio/core/services/learning-path/path-course-state';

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

/** What a learner must do for a course to count in this path, with their standing on it. */
function toJourneyRequirement(state: TPathCourseState) {
  return {
    kind: state.requirement.kind,
    minProgressPercent: state.requirement.minProgressPercent ?? null,
    exercise: state.slot.requiredExercise
      ? {
          id: state.slot.requiredExercise.id,
          title: state.slot.requiredExercise.title,
          passThreshold: state.requiredPassThreshold,
          passed: state.requiredExercise?.passed ?? false,
          attemptsExhausted: state.requiredExercise?.attemptsExhausted ?? false
        }
      : null
  };
}

/**
 * Journey courses with path rules applied: `isComplete` means the slot's requirement is met in this
 * path (`isCourseComplete` keeps the course's own completion), unlock follows those requirements,
 * and a paused path opens nothing.
 */
interface TJourneyExtras {
  isPaused: boolean;
  /** Per-course minutes, present only when the path shows durations. */
  courseMinutes: Map<string, number> | null;
  /** Per-course authors, present only when the path shows authors. */
  courseAuthors: Map<string, Array<{ name: string; avatarUrl: string | null }>> | null;
}

function applyPathCourseStates(courses: TPathJourneyCourse[], states: TPathCourseState[], extras: TJourneyExtras) {
  const { isPaused, courseMinutes, courseAuthors } = extras;
  const stateByCourse = new Map(states.map((state) => [state.slot.courseId, state]));

  return courses.flatMap((course) => {
    const state = stateByCourse.get(course.courseId);
    if (!state) return [];

    const isUnlocked = state.isUnlocked && !isPaused;
    let status: TPathJourneyCourse['status'] = isUnlocked ? 'NOT_STARTED' : 'LOCKED';
    if (state.isMet) status = 'COMPLETED';
    else if (course.progress > 0 && course.lessonsTotal + course.exercisesTotal > 0) status = 'IN_PROGRESS';

    return [
      {
        ...course,
        status,
        isUnlocked,
        isComplete: state.isMet,
        isCourseComplete: course.isComplete,
        requirement: toJourneyRequirement(state),
        dueAt: state.dueAt,
        durationMinutes: courseMinutes?.get(course.courseId) ?? null,
        authors: courseAuthors?.get(course.courseId) ?? null
      }
    ];
  });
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

    if (member?.roleId === ROLE.STUDENT && !path.isPublished) {
      throw new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404);
    }

    const certificatesEnabled = await orgHasCertificatesEnabled(path.organizationId);
    const [journey, states] = await Promise.all([
      getPathJourney({
        pathId: path.id,
        profileId,
        sequentialUnlock: path.sequentialUnlock,
        certificatesEnabled
      }),
      evaluateMemberPathCourses(path, activeMember)
    ]);
    const isPaused = Boolean(path.pausedAt);
    const courseIds = states.map((state) => state.slot.courseId);
    const [courseMinutes, courseAuthors] = await Promise.all([
      path.showDuration ? getCourseMinutes(courseIds) : null,
      path.showAuthors ? getCourseAuthors(courseIds) : null
    ]);
    const courses = applyPathCourseStates(journey.courses, states, { isPaused, courseMinutes, courseAuthors });
    const durationMinutes = courseMinutes
      ? resolvePathMinutes(path.durationMinutesOverride, [...courseMinutes.values()])
      : null;

    // Same rules as evaluatePathCompletion: an empty path is never completed for the first time, a
    // completed member stays complete, and the current course is the first incomplete one, else the last.
    const {
      totalCourses,
      completedCourses,
      isComplete,
      progressPercent: progress,
      status,
      currentCourseId
    } = summarizeJourney(courses, { memberCompleted: activeMember.status === 'COMPLETED' });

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
        coverImageAlt: path.coverImageAlt,
        sequentialUnlock: path.sequentialUnlock,
        pausedAt: path.pausedAt,
        durationMinutes
      },
      isPaused,
      status,
      isComplete,
      progress,
      completedCourses,
      totalCourses,
      currentCourseId,
      enrolledAt: activeMember.enrolledAt,
      completedAt: isComplete ? activeMember.completedAt : null,
      lastProgressAt: journey.lastProgressAt,
      courses,
      nextDueAt: nextDueAt(courses),
      certificateEnabled,
      certificateAvailable
    };
  } catch (error) {
    throwAsInternal(error, 'Failed to get learning path journey');
  }
}

/** Earliest due date among courses whose requirement is not met yet, or null. */
export function nextDueAt(courses: Array<{ dueAt: string | null; isComplete: boolean }>): string | null {
  const pending = courses
    .filter((course) => course.dueAt && !course.isComplete)
    .map((course) => course.dueAt as string)
    .sort((left, right) => new Date(left).getTime() - new Date(right).getTime());

  return pending[0] ?? null;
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
/**
 * Records that the member opened a course through this path. The first open of a course whose
 * requirement is "none" meets it, so the path is re-synced right away. Team members without a
 * membership are ignored.
 */
export async function markPathCourseOpenedService(
  path: TLearningPath,
  member: TLearningPathMember | null,
  profileId: string,
  courseId: string
): Promise<{ opened: boolean }> {
  try {
    const activeMember = member ?? (await getMemberByPathAndProfile(path.id, profileId));
    if (!activeMember) return { opened: false };

    const slot = await getLearningPathCourseSlot(path.id, courseId);
    if (!slot) {
      throw new AppError('Course not found in learning path', ErrorCodes.LEARNING_PATH_COURSE_NOT_FOUND, 404);
    }

    if (path.pausedAt) {
      throw new AppError('Learning path is paused', ErrorCodes.LEARNING_PATH_PAUSED, 403);
    }

    if (slot.isActive === false) return { opened: false };

    const states = await evaluateMemberPathCourses(path, activeMember);
    const slotState = states.find((state) => state.slot.id === slot.id);
    if (!slotState?.isUnlocked) return { opened: false };

    await markMemberCourseOpened(activeMember.id, slot.id);

    if (slot.requirement.kind === 'none') {
      await syncPathProgressForMember(path.id, profileId, undefined, { recordActivity: true });
    }

    return { opened: true };
  } catch (error) {
    throwAsInternal(error, 'Failed to record the course opening');
  }
}
