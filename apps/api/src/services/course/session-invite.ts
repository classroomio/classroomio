import { getCourseById, getUpcomingSessionsForCourseIds } from '@cio/db/queries/course';
import { getCohortCourseItemOverride } from '@cio/db/queries/cohort';
import { applyLessonSchedule } from '@cio/core/services/course/cohort-schedule';
import { buildSessionIcs } from '@cio/email';

/**
 * Build the calendar invite (.ics) for a course's next upcoming live session,
 * for attaching to the welcome email on enrollment. Returns undefined when the
 * course is not a LIVE_CLASS or has no upcoming session. The invite reuses the
 * same UID as the session reminders, so calendars treat them as one event.
 * With `cohortCourseId`, the session's time and link are the ones that cohort sees.
 */
export async function getWelcomeSessionIcs(
  courseId: string,
  cohortCourseId?: string | null
): Promise<string | undefined> {
  try {
    const courseRows = await getCourseById(courseId);
    const course = courseRows?.[0];
    if (!course || course.type !== 'LIVE_CLASS') {
      return undefined;
    }

    const upcoming = (await getUpcomingSessionsForCourseIds([courseId])).get(courseId);
    if (!upcoming) {
      return undefined;
    }

    const override = cohortCourseId
      ? await getCohortCourseItemOverride(cohortCourseId, { lessonId: upcoming.lessonId })
      : null;
    const session = applyLessonSchedule(
      { lessonAt: upcoming.lessonAt, callUrl: upcoming.callUrl },
      override ?? undefined
    );
    if (!session.lessonAt || !session.callUrl || new Date(session.lessonAt) <= new Date()) {
      return undefined;
    }

    const hasCohortSession = Boolean(override && (override.lessonAt || override.callUrl));
    const uid = hasCohortSession
      ? `session-${upcoming.lessonId}-${cohortCourseId}@classroomio`
      : `session-${upcoming.lessonId}@classroomio`;

    return buildSessionIcs({
      uid,
      sequence: 0,
      method: 'PUBLISH',
      start: session.lessonAt,
      title: upcoming.lessonTitle,
      description: `Join your live session: ${session.callUrl}`,
      url: session.callUrl,
      alarmsBeforeMinutes: [1440, 60]
    });
  } catch (error) {
    console.error('getWelcomeSessionIcs error:', error);
    return undefined;
  }
}
