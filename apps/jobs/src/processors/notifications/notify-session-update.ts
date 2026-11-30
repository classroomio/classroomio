import { getCourseById, getCourseWithOrgData } from '@cio/db/queries/course';
import { getCourseMembers } from '@cio/db/queries/course/people';
import { getLessonById } from '@cio/db/queries/lesson';
import { listCohortLessonSessions, type TCohortLessonSession } from '@cio/db/queries/cohort';
import { EmailPreferenceLookupCache } from '@cio/db/queries/notifications';
import { ROLE } from '@cio/utils/constants';
import { buildEmailBranding, buildEmailFromName, buildSessionIcs } from '@cio/email';
import { ZNotifyCourseSessionUpdatePayload, enqueueEmailSend } from '@cio/jobs';

import { log } from '../../utils/logger';
import { getStudentEmailDeliveryLocale } from '@cio/core/services/email/localization';
import type { EmailLocale } from '@cio/utils/email';

interface UpdateResult {
  notified: number;
}

function formatSessionTime(lessonAt: string, timezone: string | null, locale: EmailLocale): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone ?? 'UTC',
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZoneName: 'short'
    }).format(new Date(lessonAt));
  } catch {
    return new Date(lessonAt).toUTCString();
  }
}

type SessionView = { uid: string; lessonAt: string; callUrl: string };

/**
 * The session a cohort's students see: its own time and link where set, the course's otherwise. Null when the cohort
 * sets both (nothing the course changed reaches them) or clears either (they have no session to join).
 */
function cohortSessionView(lessonId: string, course: SessionView, session: TCohortLessonSession): SessionView | null {
  const cleared = session.clearedFields.includes('lessonAt') || session.clearedFields.includes('callUrl');
  const ownsBoth = Boolean(session.lessonAt && session.callUrl);
  if (cleared || ownsBoth) return null;

  return {
    uid: `session-${lessonId}-${session.cohortCourseId}@classroomio`,
    lessonAt: session.lessonAt ?? course.lessonAt,
    callUrl: session.callUrl ?? course.callUrl
  };
}

/**
 * Emails every course student an UPDATED calendar invite after a teacher changes a live session's time/link, with the
 * time and link their cohort sees. Students whose cohort sets both its own time and link are skipped: the course's
 * change does not reach them. Same UID + a higher SEQUENCE (derived from the lesson's updatedAt) with METHOD:REQUEST
 * so calendars update the existing event.
 */
export async function processNotifyCourseSessionUpdate(rawPayload: unknown): Promise<UpdateResult> {
  const { courseId, lessonId } = ZNotifyCourseSessionUpdatePayload.parse(rawPayload);

  const [courseRows, orgData, lesson] = await Promise.all([
    getCourseById(courseId),
    getCourseWithOrgData(courseId),
    getLessonById(lessonId)
  ]);

  const course = courseRows?.[0];
  if (!course || !orgData || !lesson || !lesson.lessonAt || !lesson.callUrl) {
    log.warn('notify-session-update-skipped', { courseId, lessonId, reason: 'missing session data' });
    return { notified: 0 };
  }

  const sessionTimezone = course.metadata?.sessionTimezone ?? null;
  const orgName = orgData.orgName || 'ClassroomIO';
  const branding = buildEmailBranding({
    name: orgData.orgName,
    avatarUrl: orgData.orgAvatarUrl,
    theme: orgData.orgTheme
  });
  const locale = await getStudentEmailDeliveryLocale(orgData.orgId, 'sessionUpdated');
  const sequence = Math.floor(Date.parse(lesson.updatedAt ?? new Date().toISOString()) / 1000);
  const courseView: SessionView = {
    uid: `session-${lesson.id}@classroomio`,
    lessonAt: lesson.lessonAt,
    callUrl: lesson.callUrl
  };

  const [members, cohortSessions] = await Promise.all([getCourseMembers(courseId), listCohortLessonSessions(lessonId)]);
  const sessionByGroup = new Map(
    cohortSessions.map((session) => [session.groupId, cohortSessionView(lesson.id, courseView, session)])
  );
  const recipients = members
    .filter((member) => member.roleId === ROLE.STUDENT && member.profile?.email)
    .flatMap((member) => {
      const view = sessionByGroup.has(member.groupId) ? sessionByGroup.get(member.groupId) : courseView;
      if (!view) return [];

      return [{ email: member.profile!.email!, profileId: member.profile?.id, view }];
    });

  let notified = 0;
  const preferenceCache = new EmailPreferenceLookupCache();

  for (const recipient of recipients) {
    try {
      const allowed = await preferenceCache.shouldSend({
        emailId: 'sessionUpdated',
        organizationId: orgData.orgId,
        recipientEmail: recipient.email,
        recipientProfileId: recipient.profileId
      });

      if (!allowed) {
        continue;
      }

      await enqueueEmailSend(
        {
          kind: 'template',
          template: 'sessionUpdated',
          to: recipient.email,
          fields: {
            orgName,
            courseName: course.title,
            sessionTitle: lesson.title,
            sessionTimeLabel: formatSessionTime(recipient.view.lessonAt, sessionTimezone, locale),
            joinUrl: recipient.view.callUrl,
            branding
          },
          from: buildEmailFromName(`${orgName} (via ClassroomIO.com)`),
          ics: buildSessionIcs({
            uid: recipient.view.uid,
            sequence,
            method: 'REQUEST',
            start: recipient.view.lessonAt,
            title: lesson.title,
            description: `Join your live session: ${recipient.view.callUrl}`,
            url: recipient.view.callUrl,
            alarmsBeforeMinutes: [1440, 60]
          }),
          organizationId: orgData.orgId,
          locale
        },
        { idempotencyKey: `session-updated:${lesson.id}:${recipient.email}:${sequence}` }
      );
      notified += 1;
    } catch (error) {
      log.error('notify-session-update-enqueue-failed', { lessonId, recipient: recipient.email });
    }
  }

  log.info('notify-session-update-done', { courseId, lessonId, notified });

  return { notified };
}
