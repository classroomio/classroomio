import { getCourseById, getUpcomingSessionsForCourseIds } from '@cio/db/queries/course';
import { listCohortCourseOverrides, listCourseScheduleItems } from '@cio/db/queries/cohort';
import { applyLessonSchedule } from '@cio/core/services/course/cohort-schedule';
import { buildSessionIcs } from '@cio/email';

type TWelcomeSession = {
  lessonId: string;
  lessonTitle: string;
  lessonAt: string;
  callUrl: string;
  hasCohortSession: boolean;
};

/** The earliest session still ahead of the course's own dates. */
async function nextCourseSession(courseId: string): Promise<TWelcomeSession | undefined> {
  const upcoming = (await getUpcomingSessionsForCourseIds([courseId])).get(courseId);
  if (!upcoming) return undefined;

  return { ...upcoming, hasCohortSession: false };
}

/** The earliest session still ahead once the cohort's own dates and links replace the course's. */
async function nextCohortSession(courseId: string, cohortCourseId: string): Promise<TWelcomeSession | undefined> {
  const { lessons } = await listCourseScheduleItems(courseId);
  const overrides = await listCohortCourseOverrides(cohortCourseId);
  const overrideByLessonId = new Map(
    overrides.flatMap((override) => (override.lessonId ? [[override.lessonId, override]] : []))
  );
  const now = Date.now();

  const sessions: TWelcomeSession[] = [];
  for (const lesson of lessons) {
    const override = overrideByLessonId.get(lesson.id);
    const session = applyLessonSchedule({ lessonAt: lesson.lessonAt, callUrl: lesson.callUrl }, override);
    if (!session.lessonAt || !session.callUrl || new Date(session.lessonAt).getTime() <= now) continue;

    sessions.push({
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      lessonAt: session.lessonAt,
      callUrl: session.callUrl,
      hasCohortSession: Boolean(override && (override.lessonAt || override.callUrl))
    });
  }

  return sessions.sort((first, second) => new Date(first.lessonAt).getTime() - new Date(second.lessonAt).getTime())[0];
}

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

    const session = cohortCourseId
      ? await nextCohortSession(courseId, cohortCourseId)
      : await nextCourseSession(courseId);
    if (!session) {
      return undefined;
    }

    const uid = session.hasCohortSession
      ? `session-${session.lessonId}-${cohortCourseId}@classroomio`
      : `session-${session.lessonId}@classroomio`;

    return buildSessionIcs({
      uid,
      sequence: 0,
      method: 'PUBLISH',
      start: session.lessonAt,
      title: session.lessonTitle,
      description: `Join your live session: ${session.callUrl}`,
      url: session.callUrl,
      alarmsBeforeMinutes: [1440, 60]
    });
  } catch (error) {
    console.error('getWelcomeSessionIcs error:', error);
    return undefined;
  }
}
