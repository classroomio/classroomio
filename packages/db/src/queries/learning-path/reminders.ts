import { sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { ROLE } from '@cio/utils/constants';

import * as schema from '../../schema';
import { pathCourseIsActiveSql } from './learning-path-course';

export interface TPathCourseReminderCandidate {
  memberCourseId: string;
  dueAt: string;
  lastReminderKind: string | null;
  lastReminderSentAt: string | null;
  overdueReminderCount: number;
  profileId: string;
  email: string;
  pathId: string;
  pathPublicId: string;
  pathName: string;
  organizationId: string;
  reminderDaysBefore: number[];
  overdueReminderEveryDays: number;
  overdueReminderLimit: number;
  courseId: string;
  courseTitle: string;
}

type TPathCourseReminderRow = {
  member_course_id: string;
  due_at: string;
  last_reminder_kind: string | null;
  last_reminder_sent_at: string | null;
  overdue_reminder_count: number;
  profile_id: string;
  email: string;
  path_id: string;
  path_public_id: string;
  path_name: string;
  organization_id: string;
  reminder_days_before: number[];
  overdue_reminder_every_days: number;
  overdue_reminder_limit: number;
  course_id: string;
  course_title: string;
};

/**
 * Member courses that may need a due-date reminder, after `afterId` in id order: a due date, the
 * requirement not met, the course unlocked and visible, the path active and not paused, and the
 * member a live student with an email. Whether a reminder is due now is decided by the caller.
 */
export async function listPathCourseReminderCandidates(
  { afterId, limit, maxDueAt }: { afterId: string | null; limit: number; maxDueAt: string },
  dbClient: DbOrTxClient = db
): Promise<TPathCourseReminderCandidate[]> {
  try {
    const rows = await dbClient.execute<TPathCourseReminderRow>(sql`
      SELECT lpmc.id AS member_course_id, lpmc.due_at, lpmc.last_reminder_kind, lpmc.last_reminder_sent_at,
        lpmc.overdue_reminder_count, lpm.profile_id, p.email,
        lp.id AS path_id, lp.public_id AS path_public_id, lp.name AS path_name, lp.organization_id,
        lp.reminder_days_before, lp.overdue_reminder_every_days, lp.overdue_reminder_limit,
        c.id AS course_id, c.title AS course_title
      FROM ${schema.learningPathMemberCourse} lpmc
      JOIN ${schema.learningPathMember} lpm ON lpm.id = lpmc.learning_path_member_id
      JOIN ${schema.learningPathCourse} lpc ON lpc.id = lpmc.learning_path_course_id
      JOIN ${schema.course} c ON c.id = lpc.course_id
      JOIN ${schema.learningPath} lp ON lp.id = lpm.learning_path_id
      JOIN ${schema.profile} p ON p.id = lpm.profile_id
      WHERE lpmc.due_at IS NOT NULL
        AND lpmc.completed_at IS NULL
        AND lpmc.due_at <= ${maxDueAt}
        AND lpmc.unlocked_at IS NOT NULL
        AND lpm.removed_at IS NULL
        AND lpm.role_id = ${ROLE.STUDENT}
        AND lp.status = 'ACTIVE'
        AND lp.is_published
        AND lp.paused_at IS NULL
        AND p.email IS NOT NULL
        AND ${pathCourseIsActiveSql({ link: sql`lpc`, course: sql`c` })}
        AND (${afterId}::uuid IS NULL OR lpmc.id > ${afterId}::uuid)
      ORDER BY lpmc.id
      LIMIT ${limit}
    `);

    return rows.map((row) => ({
      memberCourseId: row.member_course_id,
      dueAt: new Date(row.due_at).toISOString(),
      lastReminderKind: row.last_reminder_kind,
      lastReminderSentAt: row.last_reminder_sent_at ? new Date(row.last_reminder_sent_at).toISOString() : null,
      overdueReminderCount: Number(row.overdue_reminder_count ?? 0),
      profileId: row.profile_id,
      email: row.email,
      pathId: row.path_id,
      pathPublicId: row.path_public_id,
      pathName: row.path_name,
      organizationId: row.organization_id,
      reminderDaysBefore: row.reminder_days_before ?? [],
      overdueReminderEveryDays: Number(row.overdue_reminder_every_days),
      overdueReminderLimit: Number(row.overdue_reminder_limit),
      courseId: row.course_id,
      courseTitle: row.course_title
    }));
  } catch (error) {
    console.error('listPathCourseReminderCandidates error:', error);
    throw new Error(
      `Failed to list path course reminder candidates: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Records a reminder sent for a member course. Only writes while the due date is the one the
 * reminder was for, so a due date moved mid-scan keeps its fresh reminder state.
 */
export async function recordPathCourseReminderSent(
  input: {
    memberCourseId: string;
    dueAt: string;
    kind: string;
    sentAt: string;
    isOverdue: boolean;
    expectedOverdueReminderCount: number;
  },
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient.execute(sql`
      UPDATE ${schema.learningPathMemberCourse}
      SET last_reminder_kind = ${input.kind},
        last_reminder_sent_at = ${input.sentAt},
        overdue_reminder_count = overdue_reminder_count + ${input.isOverdue ? 1 : 0}
      WHERE id = ${input.memberCourseId} AND due_at = ${input.dueAt}
        AND overdue_reminder_count = ${input.expectedOverdueReminderCount}
    `);
  } catch (error) {
    console.error('recordPathCourseReminderSent error:', error);
    throw new Error(
      `Failed to record path course reminder: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
