import {
  listPathCourseReminderCandidates,
  recordPathCourseReminderSent,
  type TPathCourseReminderCandidate
} from '@cio/db/queries/learning-path';
import { getOrganizationById } from '@cio/db/queries/organization';
import type { TOrganization } from '@cio/db/types';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import {
  dueSoonReminderKind,
  nextPathCourseReminder,
  OVERDUE_REMINDER_KIND,
  type TPathReminder
} from '@cio/utils/functions/learning-path-course-rules';

import { getDashboardBaseUrl } from '../../config/dashboard-url';
import { enqueueWorkerTemplateEmail } from './template-email';

const DAY_MS = 86_400_000;
const SCAN_PAGE_SIZE = 500;
/** Furthest ahead a reminder can be configured (`reminderDaysBefore` max), plus a day. */
const SCAN_HORIZON_DAYS = 366;

export interface TPathDueReminderScanResult {
  scanned: number;
  sent: number;
  failed: number;
}

/** Whole days until the due date for the email: at least 1 before it, 0 or less once overdue. */
function daysUntilDueFor(reminder: TPathReminder, dueAt: string, now: Date): number {
  const remainingMs = new Date(dueAt).getTime() - now.getTime();

  if (reminder.kind === 'overdue') return Math.min(0, Math.floor(remainingMs / DAY_MS));

  return Math.max(1, Math.ceil(remainingMs / DAY_MS));
}

async function sendReminder(
  candidate: TPathCourseReminderCandidate,
  reminder: TPathReminder,
  organization: TOrganization,
  now: Date
): Promise<boolean> {
  const kind = reminder.kind === 'overdue' ? OVERDUE_REMINDER_KIND : dueSoonReminderKind(reminder.daysBefore);
  const loginUrl = `${getDashboardBaseUrl(organization)}/paths/${candidate.pathPublicId}/courses/${candidate.courseId}`;
  const dueMs = new Date(candidate.dueAt).getTime();

  const queued = await enqueueWorkerTemplateEmail('learningPathCourseDue', {
    to: candidate.email,
    fields: {
      orgName: organization.name,
      learningPathName: candidate.pathName,
      courseName: candidate.courseTitle,
      daysUntilDue: daysUntilDueFor(reminder, candidate.dueAt, now),
      loginUrl,
      branding: buildEmailBranding(organization)
    },
    from: buildEmailFromName(`${organization.name} (via ClassroomIO.com)`),
    idempotencyKey: `learning-path-course-due:${candidate.memberCourseId}:${dueMs}:${kind}:${candidate.overdueReminderCount}`,
    preference: { organizationId: organization.id, recipientProfileId: candidate.profileId }
  });

  if (!queued) return false;

  await recordPathCourseReminderSent({
    memberCourseId: candidate.memberCourseId,
    dueAt: candidate.dueAt,
    kind,
    sentAt: now.toISOString(),
    isOverdue: reminder.kind === 'overdue',
    expectedOverdueReminderCount: candidate.overdueReminderCount
  });

  return true;
}

/**
 * Sends the due-soon and overdue reminders that are due now for courses in learning paths. Skips
 * met requirements, locked or hidden courses, paused paths and removed members. Idempotent: each
 * reminder is recorded and keyed, so overlapping scans send it once.
 */
export async function runLearningPathDueReminderScan(now: Date = new Date()): Promise<TPathDueReminderScanResult> {
  const maxDueAt = new Date(now.getTime() + SCAN_HORIZON_DAYS * DAY_MS).toISOString();
  const organizations = new Map<string, TOrganization | null>();
  const result: TPathDueReminderScanResult = { scanned: 0, sent: 0, failed: 0 };
  let afterId: string | null = null;

  while (true) {
    const candidates = await listPathCourseReminderCandidates({ afterId, limit: SCAN_PAGE_SIZE, maxDueAt });
    if (candidates.length === 0) break;

    for (const candidate of candidates) {
      result.scanned += 1;

      const reminder = nextPathCourseReminder(
        candidate,
        {
          reminderDaysBefore: candidate.reminderDaysBefore,
          overdueReminderEveryDays: candidate.overdueReminderEveryDays,
          overdueReminderLimit: candidate.overdueReminderLimit
        },
        now
      );
      if (!reminder) continue;

      try {
        if (!organizations.has(candidate.organizationId)) {
          organizations.set(candidate.organizationId, await getOrganizationById(candidate.organizationId));
        }

        const organization = organizations.get(candidate.organizationId);
        if (!organization) continue;

        if (await sendReminder(candidate, reminder, organization, now)) result.sent += 1;
      } catch (error) {
        result.failed += 1;
        console.error('runLearningPathDueReminderScan send error', { memberCourseId: candidate.memberCourseId }, error);
      }
    }

    afterId = candidates[candidates.length - 1].memberCourseId;
  }

  return result;
}
