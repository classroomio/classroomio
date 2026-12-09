import * as schema from '@db/schema';

import { and, count, eq, inArray, isNull, or, sql } from '@db/drizzle';
import type { DbOrTxClient } from '@db/drizzle';
import { db } from '@db/drizzle';

export type StudentCourseProgressImpactCounts = {
  completedLessons: number;
  totalLessons: number;
  completedActivities: number;
  totalActivities: number;
  activityAttempts: number;
  exerciseSubmissions: number;
  lessonComments: number;
  courseNewsfeedActivity: number;
  videoProgressLessons: number;
  attendanceEntries: number;
  hasCertificationRecords: boolean;
};

export type ResetStudentCourseProgressSummary = {
  lessonCompletion: number;
  activityCompletions: number;
  activityAttempts: number;
  lessonVideoProgress: number;
  submissions: number;
  groupAttendance: number;
  lessonComments: number;
  courseNewsfeed: number;
  courseNewsfeedComments: number;
  courseCertificateIssues: number;
  courseCompletionRecords: number;
  aiChatConversations: number;
};

/** Progress row of this enrollment, or a legacy row of the profile that predates enrollment ids. */
function ownProgressRow(
  table: typeof schema.lessonCompletion | typeof schema.lessonVideoProgress,
  groupMemberId: string,
  profileId: string
) {
  return or(eq(table.groupMemberId, groupMemberId), and(isNull(table.groupMemberId), eq(table.profileId, profileId)));
}

/** Certificates issued for this enrollment's completion records in the course. */
function enrollmentCertificateIssues(courseId: string, groupMemberId: string) {
  return and(
    eq(schema.courseCertificateIssue.courseId, courseId),
    inArray(
      schema.courseCertificateIssue.courseCompletionRecordId,
      db
        .select({ id: schema.courseCompletionRecord.id })
        .from(schema.courseCompletionRecord)
        .where(eq(schema.courseCompletionRecord.groupMemberId, groupMemberId))
    )
  );
}
/**
 * Deletes kind-specific learner state for a reset (SCORM attempts today,
 * more kinds later). Runs inside the caller's reset transaction.
 */
export type ResetActivityLearnerState = (activityIds: string[], profileId: string, tx: DbOrTxClient) => Promise<number>;

async function getCourseLessonIds(tx: DbOrTxClient, courseId: string): Promise<string[]> {
  const lessons = await tx
    .select({ id: schema.lesson.id })
    .from(schema.lesson)
    .where(eq(schema.lesson.courseId, courseId));

  return lessons.map((lesson) => lesson.id);
}

async function getCourseActivityIds(tx: DbOrTxClient, courseId: string): Promise<string[]> {
  const activities = await tx
    .select({ id: schema.courseActivity.id })
    .from(schema.courseActivity)
    .where(eq(schema.courseActivity.courseId, courseId));

  return activities.map((activity) => activity.id);
}

async function getCourseNewsfeedIds(tx: DbOrTxClient, courseId: string): Promise<string[]> {
  const newsfeeds = await tx
    .select({ id: schema.courseNewsfeed.id })
    .from(schema.courseNewsfeed)
    .where(eq(schema.courseNewsfeed.courseId, courseId));

  return newsfeeds.map((newsfeed) => newsfeed.id);
}

async function getStudentCourseNewsfeedPostIds(
  tx: DbOrTxClient,
  courseId: string,
  groupMemberId: string
): Promise<string[]> {
  const posts = await tx
    .select({ id: schema.courseNewsfeed.id })
    .from(schema.courseNewsfeed)
    .where(and(eq(schema.courseNewsfeed.courseId, courseId), eq(schema.courseNewsfeed.authorId, groupMemberId)));

  return posts.map((post) => post.id);
}

/**
 * Returns counts of progress-like data that would be removed by a course reset.
 */
export async function getStudentCourseProgressImpactCounts(input: {
  courseId: string;
  groupMemberId: string;
  profileId: string;
}): Promise<StudentCourseProgressImpactCounts> {
  const { courseId, groupMemberId, profileId } = input;

  try {
    const lessonIds = await getCourseLessonIds(db, courseId);
    const activityIds = await getCourseActivityIds(db, courseId);
    const newsfeedIds = await getCourseNewsfeedIds(db, courseId);

    const lessonScope =
      lessonIds.length > 0
        ? and(
            ownProgressRow(schema.lessonCompletion, groupMemberId, profileId),
            inArray(schema.lessonCompletion.lessonId, lessonIds)
          )
        : sql`false`;

    const activityScope =
      activityIds.length > 0
        ? and(
            eq(schema.activityCompletion.profileId, profileId),
            inArray(schema.activityCompletion.activityId, activityIds)
          )
        : sql`false`;

    const [completedLessonsResult, totalLessonsResult] = await Promise.all([
      db
        .select({ total: count() })
        .from(schema.lessonCompletion)
        .where(and(lessonScope, eq(schema.lessonCompletion.isComplete, true))),
      db.select({ total: count() }).from(schema.lesson).where(eq(schema.lesson.courseId, courseId))
    ]);

    const [completedActivitiesResult, totalActivitiesResult, activityAttemptsResult] = await Promise.all([
      db
        .select({ total: count() })
        .from(schema.activityCompletion)
        .where(and(activityScope, eq(schema.activityCompletion.isComplete, true))),
      db.select({ total: count() }).from(schema.courseActivity).where(eq(schema.courseActivity.courseId, courseId)),
      activityIds.length > 0
        ? db
            .select({ total: count() })
            .from(schema.scormAttempt)
            .where(
              and(eq(schema.scormAttempt.profileId, profileId), inArray(schema.scormAttempt.activityId, activityIds))
            )
        : Promise.resolve([{ total: 0 }])
    ]);

    const [exerciseSubmissionsResult, lessonCommentsResult, newsfeedPostsResult, newsfeedCommentsResult] =
      await Promise.all([
        db
          .select({ total: count() })
          .from(schema.submission)
          .where(and(eq(schema.submission.courseId, courseId), eq(schema.submission.submittedBy, groupMemberId))),
        lessonIds.length > 0
          ? db
              .select({ total: count() })
              .from(schema.lessonComment)
              .where(
                and(
                  eq(schema.lessonComment.groupmemberId, groupMemberId),
                  inArray(schema.lessonComment.lessonId, lessonIds)
                )
              )
          : Promise.resolve([{ total: 0 }]),
        db
          .select({ total: count() })
          .from(schema.courseNewsfeed)
          .where(and(eq(schema.courseNewsfeed.courseId, courseId), eq(schema.courseNewsfeed.authorId, groupMemberId))),
        newsfeedIds.length > 0
          ? db
              .select({ total: count() })
              .from(schema.courseNewsfeedComment)
              .where(
                and(
                  eq(schema.courseNewsfeedComment.authorId, groupMemberId),
                  inArray(schema.courseNewsfeedComment.courseNewsfeedId, newsfeedIds)
                )
              )
          : Promise.resolve([{ total: 0 }])
      ]);

    const [videoProgressResult, attendanceResult, certificationResult] = await Promise.all([
      lessonIds.length > 0
        ? db
            .select({
              total: sql<number>`COUNT(DISTINCT ${schema.lessonVideoProgress.lessonId})::int`.as('total')
            })
            .from(schema.lessonVideoProgress)
            .where(
              and(
                ownProgressRow(schema.lessonVideoProgress, groupMemberId, profileId),
                inArray(schema.lessonVideoProgress.lessonId, lessonIds)
              )
            )
        : Promise.resolve([{ total: 0 }]),
      db
        .select({ total: count() })
        .from(schema.groupAttendance)
        .where(and(eq(schema.groupAttendance.courseId, courseId), eq(schema.groupAttendance.studentId, groupMemberId))),
      db
        .select({ total: count() })
        .from(schema.courseCompletionRecord)
        .where(
          and(
            eq(schema.courseCompletionRecord.courseId, courseId),
            eq(schema.courseCompletionRecord.groupMemberId, groupMemberId)
          )
        )
    ]);

    const courseNewsfeedActivity = (newsfeedPostsResult[0]?.total ?? 0) + (newsfeedCommentsResult[0]?.total ?? 0);

    const certificateIssuesResult = await db
      .select({ total: count() })
      .from(schema.courseCertificateIssue)
      .where(enrollmentCertificateIssues(courseId, groupMemberId));

    const certificationCount = (certificationResult[0]?.total ?? 0) + (certificateIssuesResult[0]?.total ?? 0);

    return {
      completedLessons: completedLessonsResult[0]?.total ?? 0,
      totalLessons: totalLessonsResult[0]?.total ?? 0,
      completedActivities: completedActivitiesResult[0]?.total ?? 0,
      totalActivities: totalActivitiesResult[0]?.total ?? 0,
      activityAttempts: activityAttemptsResult[0]?.total ?? 0,
      exerciseSubmissions: exerciseSubmissionsResult[0]?.total ?? 0,
      lessonComments: lessonCommentsResult[0]?.total ?? 0,
      courseNewsfeedActivity,
      videoProgressLessons: videoProgressResult[0]?.total ?? 0,
      attendanceEntries: attendanceResult[0]?.total ?? 0,
      hasCertificationRecords: certificationCount > 0
    };
  } catch (error) {
    console.error('getStudentCourseProgressImpactCounts error:', error);
    throw new Error(
      `Failed to get student course progress impact counts: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type StudentCourseProgressInput = {
  courseId: string;
  groupMemberId: string;
  profileId: string;
};

export type DeletedStudentCourseProgress = {
  summary: ResetStudentCourseProgressSummary;
  resetLessonIds: string[];
  resetExerciseIds: string[];
};

export type ResetStudentCourseProgressHooks = {
  resetActivityLearnerState?: ResetActivityLearnerState;
};

/**
 * Deletes every progress row a student owns in one course using the given transaction client.
 */
export async function deleteStudentCourseProgress(
  tx: DbOrTxClient,
  input: StudentCourseProgressInput,
  hooks: ResetStudentCourseProgressHooks = {}
): Promise<DeletedStudentCourseProgress> {
  const { courseId, groupMemberId, profileId } = input;

  const lessonIds = await getCourseLessonIds(tx, courseId);
  const activityIds = await getCourseActivityIds(tx, courseId);
  const newsfeedIds = await getCourseNewsfeedIds(tx, courseId);
  const studentNewsfeedPostIds = await getStudentCourseNewsfeedPostIds(tx, courseId, groupMemberId);

  const deletedCommentsOnStudentPosts =
    studentNewsfeedPostIds.length > 0
      ? await tx
          .delete(schema.courseNewsfeedComment)
          .where(inArray(schema.courseNewsfeedComment.courseNewsfeedId, studentNewsfeedPostIds))
          .returning({ id: schema.courseNewsfeedComment.id })
      : [];

  const deletedStudentNewsfeedComments =
    newsfeedIds.length > 0
      ? await tx
          .delete(schema.courseNewsfeedComment)
          .where(
            and(
              eq(schema.courseNewsfeedComment.authorId, groupMemberId),
              inArray(schema.courseNewsfeedComment.courseNewsfeedId, newsfeedIds)
            )
          )
          .returning({ id: schema.courseNewsfeedComment.id })
      : [];

  const deletedNewsfeedPosts = await tx
    .delete(schema.courseNewsfeed)
    .where(and(eq(schema.courseNewsfeed.courseId, courseId), eq(schema.courseNewsfeed.authorId, groupMemberId)))
    .returning({ id: schema.courseNewsfeed.id });

  const deletedSubmissions = await tx
    .delete(schema.submission)
    .where(and(eq(schema.submission.courseId, courseId), eq(schema.submission.submittedBy, groupMemberId)))
    .returning({ id: schema.submission.id, exerciseId: schema.submission.exerciseId });

  const deletedLessonCompletions =
    lessonIds.length > 0
      ? await tx
          .delete(schema.lessonCompletion)
          .where(
            and(
              ownProgressRow(schema.lessonCompletion, groupMemberId, profileId),
              inArray(schema.lessonCompletion.lessonId, lessonIds)
            )
          )
          .returning({ id: schema.lessonCompletion.id, lessonId: schema.lessonCompletion.lessonId })
      : [];

  const deletedVideoProgress =
    lessonIds.length > 0
      ? await tx
          .delete(schema.lessonVideoProgress)
          .where(
            and(
              ownProgressRow(schema.lessonVideoProgress, groupMemberId, profileId),
              inArray(schema.lessonVideoProgress.lessonId, lessonIds)
            )
          )
          .returning({ id: schema.lessonVideoProgress.id })
      : [];

  const deletedActivityCompletions =
    activityIds.length > 0
      ? await tx
          .delete(schema.activityCompletion)
          .where(
            and(
              eq(schema.activityCompletion.profileId, profileId),
              inArray(schema.activityCompletion.activityId, activityIds)
            )
          )
          .returning({ id: schema.activityCompletion.id })
      : [];

  const deletedActivityAttempts =
    activityIds.length > 0 && hooks.resetActivityLearnerState
      ? await hooks.resetActivityLearnerState(activityIds, profileId, tx)
      : 0;

  const deletedAttendance = await tx
    .delete(schema.groupAttendance)
    .where(and(eq(schema.groupAttendance.courseId, courseId), eq(schema.groupAttendance.studentId, groupMemberId)))
    .returning({ id: schema.groupAttendance.id });

  const deletedLessonComments =
    lessonIds.length > 0
      ? await tx
          .delete(schema.lessonComment)
          .where(
            and(
              eq(schema.lessonComment.groupmemberId, groupMemberId),
              inArray(schema.lessonComment.lessonId, lessonIds)
            )
          )
          .returning({ id: schema.lessonComment.id })
      : [];

  const deletedCertificateIssues = await tx
    .delete(schema.courseCertificateIssue)
    .where(enrollmentCertificateIssues(courseId, groupMemberId))
    .returning({ id: schema.courseCertificateIssue.id });

  const deletedCompletionRecords = await tx
    .delete(schema.courseCompletionRecord)
    .where(
      and(
        eq(schema.courseCompletionRecord.courseId, courseId),
        eq(schema.courseCompletionRecord.groupMemberId, groupMemberId)
      )
    )
    .returning({ id: schema.courseCompletionRecord.id });

  const deletedAiChatConversations = await tx
    .delete(schema.aiChatConversation)
    .where(and(eq(schema.aiChatConversation.courseId, courseId), eq(schema.aiChatConversation.userId, profileId)))
    .returning({ id: schema.aiChatConversation.id });

  const summary = {
    lessonCompletion: deletedLessonCompletions.length,
    activityCompletions: deletedActivityCompletions.length,
    activityAttempts: deletedActivityAttempts,
    lessonVideoProgress: deletedVideoProgress.length,
    submissions: deletedSubmissions.length,
    groupAttendance: deletedAttendance.length,
    lessonComments: deletedLessonComments.length,
    courseNewsfeed: deletedNewsfeedPosts.length,
    courseNewsfeedComments: deletedCommentsOnStudentPosts.length + deletedStudentNewsfeedComments.length,
    courseCertificateIssues: deletedCertificateIssues.length,
    courseCompletionRecords: deletedCompletionRecords.length,
    aiChatConversations: deletedAiChatConversations.length
  };

  const resetLessonIds = [
    ...new Set(deletedLessonCompletions.map((row) => row.lessonId).filter((id): id is string => id !== null))
  ];
  const resetExerciseIds = [...new Set(deletedSubmissions.map((row) => row.exerciseId))];

  return { summary, resetLessonIds, resetExerciseIds };
}

/**
 * Clears all learner progress for one student in one course inside a single transaction.
 */
export async function resetStudentCourseProgress(
  input: StudentCourseProgressInput,
  hooks: ResetStudentCourseProgressHooks = {}
): Promise<DeletedStudentCourseProgress> {
  try {
    return await db.transaction(async (tx) => {
      const deleted = await deleteStudentCourseProgress(tx, input, hooks);

      await tx
        .update(schema.groupmember)
        .set({
          completedAt: null,
          certificateEarnedAt: null,
          certificationEmailSentAt: null
        })
        .where(eq(schema.groupmember.id, input.groupMemberId));

      return deleted;
    });
  } catch (error) {
    console.error('resetStudentCourseProgress error:', error);
    throw new Error(
      `Failed to reset student course progress: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
