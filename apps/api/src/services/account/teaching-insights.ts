import { AppError, ErrorCodes } from '@api/utils/errors';
import { notifyExerciseReminder } from '@cio/core/services/notification/course-events';
import { notifyLearnerMessaged, notifyLearnerNudged } from '@cio/core/services/notification/staff-events';
import { listOrgLearningPaths } from '@cio/db/queries/learning-path/learning-path';
import { getGradableCoursesInOrg } from '@cio/db/queries/submission/grading-queue';
import { listLearnerActivity, type LearnerActivityCursor } from '@cio/db/queries/teaching/activity';
import {
  getLearnerProgressSummary,
  listLearnerProgress,
  type LearnerProgressRow
} from '@cio/db/queries/teaching/learner-progress';
import { isCourseStudent, recordLearnerMessage, recordLearnerNudge } from '@cio/db/queries/teaching/nudge';
import { listLearningPathCourseIds } from '@cio/db/queries/teaching/paths';
import { listTeachingSessions } from '@cio/db/queries/teaching/sessions';
import { getEnrollmentOutcomeStats } from '@cio/db/queries/teaching/stats';
import {
  countGradedSubmissions,
  countUngradedSubmissions,
  getAverageGradedScore,
  getExerciseSubmissionStatus,
  listGradedSubmissions,
  listStudentsWithoutSubmission,
  listUpcomingExercises
} from '@cio/db/queries/teaching/submissions';
import type {
  TLearnerNudge,
  TLearnerNudgeAll,
  TTeachingActivityQuery,
  TTeachingLearnersQuery,
  TTeachingSessionsQuery,
  TTeachingSubmissionHistoryQuery
} from '@cio/utils/validation/account';

const DAY_MS = 24 * 60 * 60 * 1000;

export const ACTIVE_LEARNER_WINDOW_DAYS = 30;

export const NUDGE_INTERVAL_HOURS = 24;

const UPCOMING_SUBMISSIONS_LIMIT = 50;

export type TeachingScope = { orgId: string; profileId: string; isOrgAdmin: boolean };

function toAppError(error: unknown, fallback: string): AppError {
  if (error instanceof AppError) return error;

  return new AppError(error instanceof Error ? error.message : fallback, ErrorCodes.INTERNAL_ERROR, 500);
}

async function taughtCourseIds(scope: TeachingScope): Promise<string[]> {
  const courses = await getGradableCoursesInOrg(scope.orgId, scope.profileId, scope.isOrgAdmin);

  return courses.map((course) => course.id);
}

function pagination(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

function nextNudgeAt(lastNudgedAt: string | null): string | null {
  if (!lastNudgedAt) return null;

  const next = new Date(lastNudgedAt).getTime() + NUDGE_INTERVAL_HOURS * 60 * 60 * 1000;

  return next > Date.now() ? new Date(next).toISOString() : null;
}

function toLearnerItem(row: LearnerProgressRow) {
  return {
    profileId: row.profileId,
    fullname: row.fullname || row.username || row.email || '',
    email: row.email,
    avatarUrl: row.avatarUrl,
    course: { id: row.courseId, title: row.courseTitle },
    progressPercent: row.progressPercent,
    completed: row.completedAt !== null || row.progressPercent >= 100,
    enrolledAt: row.enrolledAt,
    lastActivityAt: row.lastActivityAt,
    needsNudge: row.needsNudge,
    nudgeReason: row.nudgeReason,
    failedExercise: row.failedExerciseId ? { id: row.failedExerciseId, title: row.failedExerciseTitle ?? '' } : null,
    lastNudgedAt: row.lastNudgedAt,
    nextNudgeAt: nextNudgeAt(row.lastNudgedAt)
  };
}

/**
 * The tutor home's key numbers across the courses the profile teaches (every org course for an org admin): learners
 * active in the last {@link ACTIVE_LEARNER_WINDOW_DAYS} days, average progress across enrollments, submissions
 * waiting for a grade and the average score of graded submissions (null when nothing has been graded).
 */
export async function getTeachingStats(scope: TeachingScope) {
  try {
    const courseIds = await taughtCourseIds(scope);
    const activeSince = new Date(Date.now() - ACTIVE_LEARNER_WINDOW_DAYS * DAY_MS);
    const [summary, itemsToReview, averageQuizScore, gradedAttempts, outcomes] = await Promise.all([
      getLearnerProgressSummary(courseIds, activeSince),
      countUngradedSubmissions(courseIds),
      getAverageGradedScore(courseIds),
      countGradedSubmissions(courseIds),
      getEnrollmentOutcomeStats(courseIds)
    ]);

    return {
      courses: courseIds.length,
      learners: summary.learners,
      activeLearners: summary.activeLearners,
      averageCompletion: summary.averageProgress,
      itemsToReview,
      averageQuizScore,
      newLearnersThisWeek: outcomes.newLearners,
      completionRate: outcomes.completionRate,
      completionRateLastWeek: outcomes.completionRateBefore,
      gradedAttempts,
      medianDaysToFinish: outcomes.medianDaysToFinish,
      completions: outcomes.completions
    };
  } catch (error) {
    throw toAppError(error, 'Failed to load teaching stats');
  }
}

/** Live sessions in the taught courses that have not ended, soonest first, with registered and enrolled counts. */
export async function listUpcomingTeachingSessions(scope: TeachingScope, query: TTeachingSessionsQuery) {
  try {
    const courseIds = await taughtCourseIds(scope);
    const sessions = await listTeachingSessions({ courseIds, limit: query.limit });
    const now = Date.now();

    return sessions.map((session) => {
      const startsAt = new Date(session.lessonAt).getTime();
      const endsAt = startsAt + session.durationMinutes * 60 * 1000;

      return { ...session, isLive: startsAt <= now && now < endsAt };
    });
  } catch (error) {
    throw toAppError(error, 'Failed to load upcoming sessions');
  }
}

function encodeActivityCursor(item: { occurredAt: string; id: string }) {
  return Buffer.from(JSON.stringify({ occurredAt: item.occurredAt, id: item.id })).toString('base64url');
}

function parseActivityCursor(cursor: string): LearnerActivityCursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<LearnerActivityCursor>;
    const valid =
      typeof parsed.occurredAt === 'string' &&
      typeof parsed.id === 'string' &&
      !Number.isNaN(Date.parse(parsed.occurredAt));

    return valid ? { occurredAt: parsed.occurredAt!, id: parsed.id! } : null;
  } catch {
    return null;
  }
}

/** Student events in the taught courses, newest first. `nextCursor` pages to older events. */
export async function listTeachingActivity(scope: TeachingScope, query: TTeachingActivityQuery) {
  try {
    const after = query.cursor ? parseActivityCursor(query.cursor) : undefined;
    if (after === null) {
      throw new AppError('Invalid cursor', ErrorCodes.VALIDATION_ERROR, 400, 'cursor');
    }

    const courseIds = await taughtCourseIds(scope);
    const scopedCourseIds = query.courseId ? courseIds.filter((id) => id === query.courseId) : courseIds;
    const items = await listLearnerActivity({
      courseIds: scopedCourseIds,
      limit: query.limit + 1,
      after,
      profileId: query.profileId
    });
    const page = items.slice(0, query.limit);
    const last = page.at(-1);

    return {
      items: page,
      nextCursor: items.length > query.limit && last ? encodeActivityCursor(last) : null
    };
  } catch (error) {
    throw toAppError(error, 'Failed to load recent activity');
  }
}

/** Exercises in the taught courses with a due date ahead, soonest first, with submitted and enrolled counts. */
export async function listUpcomingSubmissions(scope: TeachingScope) {
  try {
    const courseIds = await taughtCourseIds(scope);

    return await listUpcomingExercises({ courseIds, limit: UPCOMING_SUBMISSIONS_LIMIT });
  } catch (error) {
    throw toAppError(error, 'Failed to load upcoming submissions');
  }
}

/** Graded submissions in the taught courses, most recently graded first. */
export async function listSubmissionHistory(scope: TeachingScope, query: TTeachingSubmissionHistoryQuery) {
  try {
    const courseIds = await taughtCourseIds(scope);
    const scopedCourseIds = query.courseId ? courseIds.filter((id) => id === query.courseId) : courseIds;
    const { rows, total } = await listGradedSubmissions({
      courseIds: scopedCourseIds,
      limit: query.limit,
      offset: (query.page - 1) * query.limit
    });

    return { items: rows, pagination: pagination(query.page, query.limit, total) };
  } catch (error) {
    throw toAppError(error, 'Failed to load graded submissions');
  }
}

/**
 * Student enrollments in the taught courses with progress, last activity and nudge state. `needs-nudge` keeps
 * unfinished enrollments with no activity for a week or an exercise failed twice without a pass.
 */
export async function listTeachingLearners(scope: TeachingScope, query: TTeachingLearnersQuery) {
  try {
    const courseIds = await taughtCourseIds(scope);
    const scopedCourseIds = query.courseId ? courseIds.filter((id) => id === query.courseId) : courseIds;
    const { rows, total } = await listLearnerProgress({
      courseIds: scopedCourseIds,
      needsNudgeOnly: query.filter === 'needs-nudge',
      search: query.search || undefined,
      limit: query.limit,
      offset: (query.page - 1) * query.limit
    });

    return { items: rows.map(toLearnerItem), pagination: pagination(query.page, query.limit, total) };
  } catch (error) {
    throw toAppError(error, 'Failed to load learners');
  }
}

async function sendLearnerMessage(scope: TeachingScope, input: TLearnerNudge, message: string) {
  const nudge = await recordLearnerMessage({
    organizationId: scope.orgId,
    courseId: input.courseId,
    learnerProfileId: input.profileId,
    nudgedByProfileId: scope.profileId,
    message
  });

  await notifyLearnerMessaged({
    organizationId: scope.orgId,
    courseId: input.courseId,
    learnerProfileId: input.profileId,
    actorProfileId: scope.profileId,
    nudgeId: nudge.id
  });

  const nudgedAt = new Date(nudge.createdAt).toISOString();

  return { courseId: input.courseId, profileId: input.profileId, nudgedAt, nextNudgeAt: null };
}

/**
 * Sends a learner a reminder, or with `message` a personal message, from a tutor of the course: a push and an in-app
 * notification. One reminder per learner per course every {@link NUDGE_INTERVAL_HOURS} hours; a repeat inside that
 * window throws `NUDGE_RATE_LIMITED` (429). Messages are not limited, do not start that window and return a null
 * `nextNudgeAt`. Throws 403 when the caller does not teach the course and 404 when the learner is not a student in it.
 */
export async function nudgeLearner(scope: TeachingScope, input: TLearnerNudge) {
  try {
    const courseIds = await taughtCourseIds(scope);
    if (!courseIds.includes(input.courseId)) {
      throw new AppError('You do not teach this course', ErrorCodes.FORBIDDEN, 403);
    }

    const enrolled = await isCourseStudent(input.courseId, input.profileId);
    if (!enrolled) {
      throw new AppError('This learner is not a student in the course', ErrorCodes.LEARNER_NOT_IN_COURSE, 404);
    }

    if (input.message) return await sendLearnerMessage(scope, input, input.message);

    const result = await recordLearnerNudge({
      organizationId: scope.orgId,
      courseId: input.courseId,
      learnerProfileId: input.profileId,
      nudgedByProfileId: scope.profileId,
      windowStart: new Date(Date.now() - NUDGE_INTERVAL_HOURS * 60 * 60 * 1000)
    });

    if (!result.created) {
      throw new AppError(
        'This learner was already nudged in this course in the last 24 hours',
        ErrorCodes.NUDGE_RATE_LIMITED,
        429
      );
    }

    await notifyLearnerNudged({
      organizationId: scope.orgId,
      courseId: input.courseId,
      learnerProfileId: input.profileId,
      actorProfileId: scope.profileId,
      nudgeId: result.nudge.id
    });

    const nudgedAt = new Date(result.nudge.createdAt).toISOString();

    return {
      courseId: input.courseId,
      profileId: input.profileId,
      nudgedAt,
      nextNudgeAt: nextNudgeAt(nudgedAt)
    };
  } catch (error) {
    throw toAppError(error, 'Failed to nudge learner');
  }
}

/**
 * Learning paths in the organization with at least one taught course (every path for an org admin), with their
 * course ids in path order, enrollment, completions and completion rate.
 */
export async function listTeachingPaths(scope: TeachingScope) {
  try {
    const [courseIds, paths] = await Promise.all([taughtCourseIds(scope), listOrgLearningPaths(scope.orgId)]);
    const pathIds = paths.map((path) => path.id);
    const coursesByPath = await listLearningPathCourseIds(pathIds);
    const taught = new Set(courseIds);

    return paths
      .map((path) => ({ path, pathCourseIds: coursesByPath.get(path.id) ?? [] }))
      .filter(({ pathCourseIds }) => scope.isOrgAdmin || pathCourseIds.some((id) => taught.has(id)))
      .map(({ path, pathCourseIds }) => {
        const completionRate = path.learnerCount > 0 ? Math.round((path.completedCount / path.learnerCount) * 100) : 0;

        return {
          id: path.id,
          name: path.name,
          description: path.description,
          coverImage: path.coverImage,
          status: path.status,
          courseCount: path.courseCount,
          learnerCount: path.learnerCount,
          completedCount: path.completedCount,
          completionRate,
          courseIds: pathCourseIds
        };
      });
  } catch (error) {
    throw toAppError(error, 'Failed to load learning paths');
  }
}

/**
 * Nudges every learner in the taught courses (or `courseId`) who needs one, skipping those nudged in the last
 * {@link NUDGE_INTERVAL_HOURS} hours. Throws 403 when `courseId` is not taught.
 */
export async function nudgeAllLearners(scope: TeachingScope, input: TLearnerNudgeAll) {
  try {
    const courseIds = await taughtCourseIds(scope);
    if (input.courseId && !courseIds.includes(input.courseId)) {
      throw new AppError('You do not teach this course', ErrorCodes.FORBIDDEN, 403);
    }

    const scopedCourseIds = input.courseId ? [input.courseId] : courseIds;
    const { rows } = await listLearnerProgress({ courseIds: scopedCourseIds, needsNudgeOnly: true });
    const windowStart = new Date(Date.now() - NUDGE_INTERVAL_HOURS * 60 * 60 * 1000);
    let sent = 0;
    let skipped = 0;

    for (const row of rows) {
      const result = await recordLearnerNudge({
        organizationId: scope.orgId,
        courseId: row.courseId,
        learnerProfileId: row.profileId,
        nudgedByProfileId: scope.profileId,
        windowStart
      });

      if (!result.created) {
        skipped += 1;
        continue;
      }

      sent += 1;
      await notifyLearnerNudged({
        organizationId: scope.orgId,
        courseId: row.courseId,
        learnerProfileId: row.profileId,
        actorProfileId: scope.profileId,
        nudgeId: result.nudge.id
      });
    }

    return { sent, skipped };
  } catch (error) {
    throw toAppError(error, 'Failed to nudge learners');
  }
}

async function taughtExerciseStatus(scope: TeachingScope, exerciseId: string) {
  const status = await getExerciseSubmissionStatus(exerciseId);
  if (!status) {
    throw new AppError('Exercise not found', ErrorCodes.NOT_FOUND, 404);
  }

  const courseIds = await taughtCourseIds(scope);
  if (!courseIds.includes(status.courseId)) {
    throw new AppError('You do not teach this course', ErrorCodes.FORBIDDEN, 403);
  }

  return status;
}

/**
 * An exercise in a taught course with its submitted and enrolled counts and the students who have not submitted it.
 * Throws 404 when the exercise does not exist and 403 when its course is not taught.
 */
export async function getUpcomingSubmission(scope: TeachingScope, exerciseId: string) {
  try {
    const status = await taughtExerciseStatus(scope, exerciseId);
    const pending = await listStudentsWithoutSubmission(status.courseId, exerciseId);

    return { ...status, pending };
  } catch (error) {
    throw toAppError(error, 'Failed to load the exercise');
  }
}

/**
 * Reminds every student who has not submitted the exercise, once per learner and exercise per UTC day, and returns how
 * many were newly reminded. Throws like {@link getUpcomingSubmission}.
 */
export async function remindPendingLearners(scope: TeachingScope, exerciseId: string) {
  try {
    const status = await taughtExerciseStatus(scope, exerciseId);
    const pending = await listStudentsWithoutSubmission(status.courseId, exerciseId);
    const day = new Date().toISOString().slice(0, 10);
    const profileIds = pending.map((student) => student.profileId);
    const sent = await notifyExerciseReminder({
      organizationId: scope.orgId,
      courseId: status.courseId,
      exerciseId,
      profileIds,
      actorProfileId: scope.profileId,
      day
    });

    return { sent };
  } catch (error) {
    throw toAppError(error, 'Failed to remind learners');
  }
}
