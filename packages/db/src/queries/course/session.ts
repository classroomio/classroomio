import * as schema from '@db/schema';

import { and, eq, gt, inArray, isNotNull, lt, sql } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { DEFAULT_SESSION_DURATION_MINUTES } from '@cio/utils/functions/live-session';
import { db } from '@db/drizzle';
import { courseOwnsGroupSql, enrollmentGroupOpenSql } from '@db/queries/cohort/cohort-course';
import {
  enrollmentLink,
  enrollmentOverride,
  lessonOverrideJoinSql,
  resolvedScheduleSql
} from '@db/queries/cohort/schedule-resolution';

export type UpcomingSessionReminderRow = {
  courseId: string;
  courseName: string;
  sessionTimezone: string | null;
  lessonId: string;
  lessonTitle: string;
  lessonAt: string;
  callUrl: string;
  profileId: string;
  groupMemberId: string;
  cohortCourseId: string | null;
  /** True when the enrollment's cohort sets its own session time or call link, so it needs its own calendar event. */
  hasCohortSession: boolean;
  email: string | null;
  organizationId: string;
  organizationName: string;
  organizationSiteName: string | null;
  organizationCustomDomain: string | null;
  organizationIsCustomDomainVerified: boolean | null;
  organizationAvatarUrl: string | null;
  organizationTheme: string | null;
};

export type UpcomingLiveSessionLesson = {
  lessonId: string;
  courseId: string;
  /** The soonest upcoming time of the session across the course's base schedule and every cohort's override. */
  lessonAt: string;
  reminderOffsetsMinutes: number[] | null;
};

const liveClassCourseFilters = () => [
  eq(schema.course.type, 'LIVE_CLASS'),
  eq(schema.course.status, 'ACTIVE'),
  eq(schema.course.isPublished, true)
];

/**
 * Live sessions on published, active LIVE_CLASS courses whose base time or any cohort's time starts before `until`,
 * with each course's configured reminder offsets (null when the course never configured any).
 */
export async function listUpcomingLiveSessionLessons(until: Date): Promise<UpcomingLiveSessionLesson[]> {
  try {
    const soonestAt = sql<string | null>`(
      select min(session_time.at) from (
        select ${schema.lesson.lessonAt} as at
        union all
        select ${schema.cohortCourseItemOverride.lessonAt} from ${schema.cohortCourseItemOverride}
        where ${schema.cohortCourseItemOverride.lessonId} = ${schema.lesson.id}
          and not ('lessonAt' = any(${schema.cohortCourseItemOverride.clearedFields}))
      ) session_time
      where session_time.at > now()
    )`;

    const rows = await db
      .select({
        lessonId: schema.lesson.id,
        courseId: schema.course.id,
        lessonAt: soonestAt,
        courseMetadata: schema.course.metadata
      })
      .from(schema.lesson)
      .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
      .where(and(...liveClassCourseFilters(), sql`${soonestAt} < ${until.toISOString()}`));

    return rows
      .filter((row) => row.lessonAt)
      .map((row) => ({
        lessonId: row.lessonId,
        courseId: row.courseId,
        lessonAt: row.lessonAt!,
        reminderOffsetsMinutes: row.courseMetadata?.liveSessionReminderOffsetsMinutes ?? null
      }));
  } catch (error) {
    console.error('listUpcomingLiveSessionLessons error:', error);
    throw new Error(
      `Failed to list upcoming live session lessons: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * The given live sessions joined to each student enrollment that can open the course, with the session time and call
 * link that enrollment's cohort sees, plus org branding. One row per (session × enrollment), upcoming only.
 */
export async function listUpcomingSessionsForReminderScan(lessonIds: string[]): Promise<UpcomingSessionReminderRow[]> {
  try {
    if (lessonIds.length === 0) return [];

    const resolvedLessonAt = resolvedScheduleSql<string>('lessonAt', schema.lesson.lessonAt);
    const resolvedCallUrl = resolvedScheduleSql<string>('callUrl', schema.lesson.callUrl);

    const result = await db
      .select({
        courseId: schema.course.id,
        courseName: schema.course.title,
        courseMetadata: schema.course.metadata,
        lessonId: schema.lesson.id,
        lessonTitle: schema.lesson.title,
        lessonAt: resolvedLessonAt,
        callUrl: resolvedCallUrl,
        profileId: schema.groupmember.profileId,
        groupMemberId: schema.groupmember.id,
        cohortCourseId: enrollmentLink.id,
        hasCohortSession: sql<boolean>`coalesce(${enrollmentOverride.lessonAt} is not null or ${enrollmentOverride.callUrl} is not null, false)`,
        email: schema.profile.email,
        organizationId: schema.organization.id,
        organizationName: schema.organization.name,
        organizationSiteName: schema.organization.siteName,
        organizationCustomDomain: schema.organization.customDomain,
        organizationIsCustomDomainVerified: schema.organization.isCustomDomainVerified,
        organizationAvatarUrl: schema.organization.avatarUrl,
        organizationTheme: schema.organization.theme
      })
      .from(schema.lesson)
      .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
      .innerJoin(schema.groupmember, courseOwnsGroupSql(schema.groupmember.groupId))
      .leftJoin(enrollmentLink, eq(enrollmentLink.groupId, schema.groupmember.groupId))
      .leftJoin(enrollmentOverride, lessonOverrideJoinSql(schema.lesson.id))
      .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
      .where(
        and(
          ...liveClassCourseFilters(),
          inArray(schema.lesson.id, lessonIds),
          eq(schema.groupmember.roleId, ROLE.STUDENT),
          enrollmentGroupOpenSql(schema.groupmember.groupId),
          sql`${resolvedLessonAt} > now()`,
          sql`${resolvedCallUrl} is not null`
        )
      );

    return result
      .filter((row) => row.profileId && row.lessonAt && row.callUrl)
      .map((row) => ({
        courseId: row.courseId,
        courseName: row.courseName,
        sessionTimezone: row.courseMetadata?.sessionTimezone ?? null,
        lessonId: row.lessonId,
        lessonTitle: row.lessonTitle,
        lessonAt: row.lessonAt!,
        callUrl: row.callUrl!,
        profileId: row.profileId!,
        groupMemberId: row.groupMemberId,
        cohortCourseId: row.cohortCourseId,
        hasCohortSession: Boolean(row.hasCohortSession),
        email: row.email,
        organizationId: row.organizationId,
        organizationName: row.organizationName,
        organizationSiteName: row.organizationSiteName,
        organizationCustomDomain: row.organizationCustomDomain,
        organizationIsCustomDomainVerified: row.organizationIsCustomDomainVerified,
        organizationAvatarUrl: row.organizationAvatarUrl,
        organizationTheme: row.organizationTheme
      }));
  } catch (error) {
    console.error('listUpcomingSessionsForReminderScan error:', error);
    throw new Error(
      `Failed to list upcoming sessions for reminder scan: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type CourseUpcomingSession = {
  lessonId: string;
  lessonTitle: string;
  callUrl: string;
  lessonAt: string;
  sessionTimezone: string | null;
};

/** A lesson that is an upcoming live session: it has a call link and starts after `now`. */
export function isUpcomingSessionLessonSql(now: string) {
  return and(isNotNull(schema.lesson.callUrl), isNotNull(schema.lesson.lessonAt), gt(schema.lesson.lessonAt, now));
}

/**
 * The next live session (earliest lesson with a `callUrl` that starts in the future) for each of the given course
 * ids. With `includeRunning`, a session that has started but not yet ended also counts.
 */
export async function getUpcomingSessionsForCourseIds(
  courseIds: string[],
  { includeRunning = false }: { includeRunning?: boolean } = {}
): Promise<Map<string, CourseUpcomingSession>> {
  try {
    if (courseIds.length === 0) return new Map();

    const sessionEndsAt = sql`${schema.lesson.lessonAt} + make_interval(mins => coalesce(${schema.lesson.sessionDurationMinutes}, ${DEFAULT_SESSION_DURATION_MINUTES})::int)`;

    const rows = await db
      .select({
        courseId: schema.lesson.courseId,
        courseMetadata: schema.course.metadata,
        lessonId: schema.lesson.id,
        lessonTitle: schema.lesson.title,
        callUrl: schema.lesson.callUrl,
        lessonAt: schema.lesson.lessonAt
      })
      .from(schema.lesson)
      .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
      .where(
        and(
          inArray(schema.lesson.courseId, courseIds),
          isNotNull(schema.lesson.callUrl),
          isNotNull(schema.lesson.lessonAt),
          sql`${includeRunning ? sessionEndsAt : schema.lesson.lessonAt} > now()`
        )
      )
      .orderBy(schema.lesson.lessonAt);

    const byCourse = new Map<string, CourseUpcomingSession>();
    for (const row of rows) {
      if (!row.callUrl || !row.lessonAt) continue;
      // rows are ascending by lessonAt; keep the first (earliest) per course.
      if (byCourse.has(row.courseId)) continue;

      byCourse.set(row.courseId, {
        lessonId: row.lessonId,
        lessonTitle: row.lessonTitle,
        callUrl: row.callUrl,
        lessonAt: row.lessonAt,
        sessionTimezone: row.courseMetadata?.sessionTimezone ?? null
      });
    }

    return byCourse;
  } catch (error) {
    console.error('getUpcomingSessionsForCourseIds error:', error);
    throw new Error(`Failed to get upcoming sessions: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
