import * as schema from '@db/schema';

import { sql, type SQL } from 'drizzle-orm';

import { submissionMeetsCompletionPolicySql } from './progression';

/**
 * CTEs that compute one learner's progress in every course of a preceding
 * `tracked_courses (course_id)` CTE, read live from `lesson_completion` and
 * `submission`. Shared by the enrolled feed and the path journey so My
 * Learning and the path hub can never disagree about a course.
 *
 * Ends with `course_progress (course_id, lessons_total, lessons_completed,
 * exercises_total, exercises_completed, activities_total,
 * activities_completed, last_progress_at)`. Exercises belong to their course
 * through `exercise.course_id`, and course activities (SCORM packages) through
 * `course_activity.course_id`. Activity is the latest lesson completion change
 * (either direction, so a teacher's change surfaces), the latest submission's
 * `created_at` (so grading never reorders anything) or the latest package
 * completion change.
 *
 * Embed after `tracked_courses`, followed by a comma:
 * sql`WITH tracked_courses AS (...), ${learnerCourseProgressCtes(profileId)}, next AS (...)`
 */
export function learnerCourseProgressCtes(profileId: string): SQL {
  return sql`
    lesson_progress AS (
      -- A lesson toggled either way counts as activity, so a teacher's change surfaces too.
      SELECT l.course_id,
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE lc.is_complete) AS completed,
        MAX(COALESCE(lc.updated_at, lc.created_at)) AS last_at
      FROM tracked_courses tc
      JOIN ${schema.lesson} l ON l.course_id = tc.course_id AND l.completion_policy != 'none'
      LEFT JOIN ${schema.lessonCompletion} lc ON lc.lesson_id = l.id AND lc.profile_id = ${profileId}
      GROUP BY l.course_id
    ),
    course_members AS (
      SELECT tc.course_id, gm.id AS groupmember_id
      FROM tracked_courses tc
      JOIN ${schema.course} c ON c.id = tc.course_id
      JOIN ${schema.groupmember} gm ON gm.group_id = c.group_id AND gm.profile_id = ${profileId}
    ),
    exercise_attempts AS (
      -- Every submission the learner made in a tracked course. Submissions only
      -- exist under the course's own groupmember, so this matches
      -- isExerciseCompletedSql while staying on the (submitted_by, exercise_id) index.
      SELECT ex.course_id, ex.id AS exercise_id, cs.created_at,
        ${submissionMeetsCompletionPolicySql('ex', 'cs')} AS meets_policy
      FROM course_members cm
      JOIN ${schema.exercise} ex ON ex.course_id = cm.course_id
      JOIN ${schema.submission} cs ON cs.submitted_by = cm.groupmember_id AND cs.exercise_id = ex.id
    ),
    exercise_progress AS (
      SELECT ex.course_id,
        COUNT(*) AS total,
        COUNT(done.exercise_id) AS completed
      FROM tracked_courses tc
      JOIN ${schema.exercise} ex ON ex.course_id = tc.course_id AND ex.completion_policy != 'none'
      LEFT JOIN (SELECT DISTINCT exercise_id FROM exercise_attempts WHERE meets_policy) done
        ON done.exercise_id = ex.id
      GROUP BY ex.course_id
    ),
    package_progress AS (
      SELECT ca.course_id,
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE ac.is_complete) AS completed,
        MAX(ac.updated_at) AS last_at
      FROM tracked_courses tc
      JOIN ${schema.courseActivity} ca ON ca.course_id = tc.course_id
      LEFT JOIN ${schema.activityCompletion} ac ON ac.activity_id = ca.id AND ac.profile_id = ${profileId}
      GROUP BY ca.course_id
    ),
    submission_activity AS (
      -- created_at is set once when the learner submits, so grading never reorders the feed.
      SELECT course_id, MAX(created_at) AS last_at
      FROM exercise_attempts
      GROUP BY course_id
    ),
    course_progress AS (
      SELECT tc.course_id,
        COALESCE(lp.total, 0) AS lessons_total,
        COALESCE(lp.completed, 0) AS lessons_completed,
        COALESCE(xp.total, 0) AS exercises_total,
        COALESCE(xp.completed, 0) AS exercises_completed,
        COALESCE(pp.total, 0) AS activities_total,
        COALESCE(pp.completed, 0) AS activities_completed,
        GREATEST(lp.last_at, sa.last_at, pp.last_at) AS last_progress_at
      FROM tracked_courses tc
      LEFT JOIN lesson_progress lp ON lp.course_id = tc.course_id
      LEFT JOIN exercise_progress xp ON xp.course_id = tc.course_id
      LEFT JOIN submission_activity sa ON sa.course_id = tc.course_id
      LEFT JOIN package_progress pp ON pp.course_id = tc.course_id
    )
  `;
}

/**
 * Whether a compliance cycle row counts as done: waived by an admin, or
 * completed with its validity window still open. Reads `status`,
 * `completed_at` and `valid_until` off the given cycle alias. Deliberately
 * ignores the other status labels: the reminder scan relabels cycles (today
 * only unfinished ones, as `expiring_soon` and later), and a completed cycle
 * stays done until its certificate lapses whatever label it carries.
 */
export function complianceCycleIsCompleteSql(cycle: SQL): SQL {
  return sql`(${cycle}.status = 'waived' OR (${cycle}.completed_at IS NOT NULL AND ${cycle}.valid_until > now()))`;
}

/**
 * Whether a learner completed a course, as completion evaluation recorded it.
 * Compliance courses complete on the current cycle, per
 * {@link complianceCycleIsCompleteSql}, so a renewal or a lapsed certificate
 * reopens them. Every other course completes once `groupmember.completed_at`
 * is set, which only `evaluateCourseCertification` writes, from the same rule
 * that gates the certificate. Single source of truth for course completion in
 * learner lists: never recompute it from live progress.
 */
export function courseIsCompleteSql(columns: {
  courseType: SQL;
  memberCompletedAt: SQL;
  complianceCycleComplete: SQL;
}): SQL {
  return sql`CASE
    WHEN ${columns.courseType} = 'COMPLIANCE' THEN COALESCE(${columns.complianceCycleComplete}, false)
    ELSE ${columns.memberCompletedAt} IS NOT NULL
  END`;
}

/**
 * Whether a learner has every counted item of a course done now, the content half of the download
 * guard's current eligibility. Reads `course_progress` columns (`learnerCourseProgressCtes`). The
 * certificate deadline is applied in code (`certificatePendingDeadlineSql`, `isWithinCertificateDeadline`),
 * since a stored deadline need not parse as a date.
 */
export function courseMeetsCertificateRequirementsSql(columns: { progress: SQL }): SQL {
  const { progress } = columns;
  const total = sql`(${progress}.lessons_total + ${progress}.exercises_total + ${progress}.activities_total)`;
  const completed = sql`(${progress}.lessons_completed + ${progress}.exercises_completed + ${progress}.activities_completed)`;

  return sql`(${total} > 0 AND ${completed} >= ${total})`;
}

/**
 * The course certificate deadline that still decides whether the learner can download it: the stored
 * deadline while the certificate has not been earned, else NULL (an earned certificate ignores it).
 */
export function certificatePendingDeadlineSql(columns: {
  courseCertificate: SQL;
  memberCertificateEarnedAt: SQL;
}): SQL {
  return sql`(CASE WHEN ${columns.memberCertificateEarnedAt} IS NULL
    THEN ${columns.courseCertificate}->>'deadline' END)`;
}

/**
 * Whether a course certificate is replaced by a learning-path certificate for the learner, as
 * `pathCertificatesReplaceCourseCertificate` decides: no live grant from outside learning paths,
 * at least one live grant on an active path, and every such path replaces course certificates and
 * awards its own downloadable certificate. `profileId` is an id, or a column for queries over
 * many learners.
 */
export function pathCertificatesReplaceCourseCertificateSql(courseId: SQL, profileId: string | SQL): SQL {
  const livePathGrant = sql`EXISTS (
    SELECT 1 FROM ${schema.courseEnrollmentGrant} replacing_grant
    JOIN ${schema.learningPath} replacing_path ON replacing_path.id = replacing_grant.learning_path_id
    WHERE replacing_grant.course_id = ${courseId}
      AND replacing_grant.profile_id = ${profileId}
      AND replacing_grant.source = 'LEARNING_PATH'
      AND replacing_grant.revoked_at IS NULL
      AND replacing_path.status = 'ACTIVE'
  )`;
  const nonReplacingPathGrant = sql`EXISTS (
    SELECT 1 FROM ${schema.courseEnrollmentGrant} replacing_grant
    JOIN ${schema.learningPath} replacing_path ON replacing_path.id = replacing_grant.learning_path_id
    WHERE replacing_grant.course_id = ${courseId}
      AND replacing_grant.profile_id = ${profileId}
      AND replacing_grant.source = 'LEARNING_PATH'
      AND replacing_grant.revoked_at IS NULL
      AND replacing_path.status = 'ACTIVE'
      AND NOT (COALESCE((replacing_path.certificate->>'replacesCourseCertificates')::boolean, false)
        AND COALESCE((replacing_path.certificate->>'isDownloadable')::boolean, false))
  )`;

  return sql`(NOT ${hasLiveNonPathGrantSql(courseId, profileId)} AND ${livePathGrant} AND NOT ${nonReplacingPathGrant})`;
}

/**
 * Whether a learner can download a course's certificate now, by the rule of the course certificate
 * download guard: the plan includes certificates, the course allows downloads, the learner earned the
 * certificate before (`groupmember.certificate_earned_at`) or completed the course and has every
 * counted item done now, and their latest issued certificate for the course is not revoked (reinstating
 * restores it). Callers also apply `certificatePendingDeadlineSql`.
 */
export function courseCertificateAvailableSql(columns: {
  certificatesEnabled: boolean;
  courseCertificate: SQL;
  memberCompletedAt: SQL;
  memberCertificateEarnedAt: SQL;
  meetsRequirementsNow: SQL;
  courseId: SQL;
  profileId: string;
}): SQL {
  return sql`(${columns.certificatesEnabled}
    AND ${columns.courseCertificate}->>'isDownloadable' = 'true'
    AND (${columns.memberCertificateEarnedAt} IS NOT NULL
      OR (${columns.memberCompletedAt} IS NOT NULL AND ${columns.meetsRequirementsNow}
        AND NOT ${pathCertificatesReplaceCourseCertificateSql(columns.courseId, columns.profileId)}))
    AND NOT COALESCE((
      SELECT cci.revoked_at IS NOT NULL
      FROM ${schema.courseCertificateIssue} cci
      WHERE cci.course_id = ${columns.courseId} AND cci.profile_id = ${columns.profileId}
      ORDER BY cci.cycle_number DESC
      LIMIT 1
    ), false))`;
}

/**
 * The learner's current compliance cycle per course. Ends with
 * `latest_compliance (course_id, status, cycle_number, due_date, valid_until,
 * completed_at)`.
 */
export function latestComplianceCte(profileId: string): SQL {
  return sql`
    latest_compliance AS (
      SELECT DISTINCT ON (ccr.course_id)
        ccr.course_id, ccr.status, ccr.cycle_number, ccr.due_date, ccr.valid_until, ccr.completed_at
      FROM ${schema.courseCompletionRecord} ccr
      WHERE ccr.profile_id = ${profileId}
      ORDER BY ccr.course_id, ccr.cycle_number DESC
    )
  `;
}

/**
 * Whether a course has nothing a learner must do: no lessons or exercises that
 * count toward completion, and no activities. Reads the caller's totals.
 */
export function courseHasNoRequiredItemsSql(columns: {
  lessonsTotal: SQL;
  exercisesTotal: SQL;
  activitiesTotal: SQL;
}): SQL {
  return sql`(COALESCE(${columns.lessonsTotal}, 0) + COALESCE(${columns.exercisesTotal}, 0) + COALESCE(${columns.activitiesTotal}, 0) = 0)`;
}

/**
 * Whether a path course stops holding back the courses after it: its
 * completion was recorded ({@link courseIsCompleteSql}), or it has no
 * required items. Completion is only recorded for a course with content, so
 * without the second case an empty course would lock every course after it
 * for good. Mirrors `getCourseCompletionStatsForProfile`'s `isComplete`.
 */
export function pathCourseClearsOrderSql(columns: { recordedComplete: SQL; hasNoRequiredItems: SQL }): SQL {
  return sql`(${columns.recordedComplete} OR ${columns.hasNoRequiredItems})`;
}

/**
 * Whether every course before this one in its path clears the order
 * ({@link pathCourseClearsOrderSql}); true for the first course. A window
 * expression: `partitionBy` is null for a query over a single path, and
 * `orderBy` must be the path order (`order`, `added_at`, `course_id`).
 */
export function previousPathCoursesClearSql(columns: { clears: SQL; partitionBy: SQL | null; orderBy: SQL }): SQL {
  const partition = columns.partitionBy ? sql`PARTITION BY ${columns.partitionBy} ` : sql``;

  return sql`COALESCE(BOOL_AND(${columns.clears}) OVER (${partition}ORDER BY ${columns.orderBy} ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), true)`;
}

/**
 * Whether the learner holds a live enrollment grant for the course from
 * outside learning paths (a direct enrollment, an invitation, a cohort). Such
 * a grant opens the course whatever order a path sets, as `hasLiveNonPathGrant`
 * does for the course lock. `profileId` is an id, or a column for queries
 * over many learners.
 */
export function hasLiveNonPathGrantSql(courseId: SQL, profileId: string | SQL): SQL {
  return sql`EXISTS (
    SELECT 1 FROM ${schema.courseEnrollmentGrant} standalone_grant
    WHERE standalone_grant.course_id = ${courseId}
      AND standalone_grant.profile_id = ${profileId}
      AND standalone_grant.source <> 'LEARNING_PATH'
      AND standalone_grant.revoked_at IS NULL
  )`;
}

/**
 * When the learner was first given a live enrollment grant for the course from
 * outside learning paths ({@link hasLiveNonPathGrantSql}); null without one.
 */
export function liveNonPathGrantedAtSql(courseId: SQL, profileId: string | SQL): SQL {
  return sql`(
    SELECT MIN(standalone_grant.granted_at) FROM ${schema.courseEnrollmentGrant} standalone_grant
    WHERE standalone_grant.course_id = ${courseId}
      AND standalone_grant.profile_id = ${profileId}
      AND standalone_grant.source <> 'LEARNING_PATH'
      AND standalone_grant.revoked_at IS NULL
  )`;
}

/**
 * When the learner was first given an enrollment grant for the course from
 * outside learning paths that was still held at `at`: granted before `at` and
 * not revoked by then. Null when no such grant was held at `at`.
 */
export function nonPathGrantedAtAsOfSql(courseId: SQL, profileId: string | SQL, at: SQL): SQL {
  return sql`(
    SELECT MIN(standalone_grant.granted_at) FROM ${schema.courseEnrollmentGrant} standalone_grant
    WHERE standalone_grant.course_id = ${courseId}
      AND standalone_grant.profile_id = ${profileId}
      AND standalone_grant.source <> 'LEARNING_PATH'
      AND standalone_grant.granted_at < ${at}
      AND (standalone_grant.revoked_at IS NULL OR standalone_grant.revoked_at >= ${at})
  )`;
}

/**
 * Whether a learner may open a path course: the path lets courses be taken in
 * any order, every course before it clears the order, the learner holds the
 * course outside learning paths, or they already completed it. Same rule as
 * `isPathCourseUnlocked` in core, which the course lock and progress sync use.
 */
export function pathCourseIsUnlockedSql(columns: {
  sequentialUnlock: SQL;
  previousClear: SQL;
  hasNonPathGrant: SQL;
  recordedComplete: SQL;
}): SQL {
  return sql`(NOT ${columns.sequentialUnlock} OR ${columns.previousClear} OR ${columns.hasNonPathGrant} OR ${columns.recordedComplete})`;
}

/**
 * Whether a path course counts as done for the learner: its completion was
 * recorded, or it has no required items and the learner has reached it
 * (it is unlocked). An empty course still never holds back the courses after
 * it ({@link pathCourseClearsOrderSql}), but it only counts toward the
 * learner's progress once they get to it. Same rule as `isPathCourseDone` in
 * core, which progress sync uses to write the member course cache.
 */
export function pathCourseIsDoneSql(columns: { recordedComplete: SQL; hasNoRequiredItems: SQL; isUnlocked: SQL }): SQL {
  return sql`(${columns.recordedComplete} OR (${columns.hasNoRequiredItems} AND ${columns.isUnlocked}))`;
}
