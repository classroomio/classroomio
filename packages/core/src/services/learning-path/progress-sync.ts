import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getProfileById } from '@cio/db/queries/auth';
import {
  getLearningPathById,
  getLearningPathCertificate,
  getMemberByPathAndProfile,
  getPathsContainingCourseForMember,
  issueLearningPathCertificate,
  listActivePathMemberIds,
  listMembersForProgressReconcile,
  updateMemberProgress,
  upsertMemberCourseProgress
} from '@cio/db/queries/learning-path';
import { getOrganizationById } from '@cio/db/queries/organization';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import type { TLearningPathProgressReconcilePayload, TLearningPathProgressSyncPayload } from '@cio/jobs';
import { ROLE } from '@cio/utils/constants';
import { reminderBaselineKind, OVERDUE_REMINDER_KIND } from '@cio/utils/functions/learning-path-course-rules';

import { orgHasCertificatesEnabled } from '../organization/plan-features';
import { mapWithConcurrency } from './fanout';
import { evaluateMemberPathCourses, type TPathCourseState } from './path-course-state';
import { buildLearningPathLoginUrl } from './path-invite-utils';
import { enqueueWorkerTemplateEmail } from './template-email';

/**
 * Learning-path progress sync, shared by the API (after learner events) and
 * the worker (path-wide and reconcile syncs). Progress totals are read live
 * from `lesson_completion` and `submission`; whether a course counts as done
 * is its slot's requirement in this path (`evaluateMemberPathCourses`). This
 * writes the `learning_path_member` and `learning_path_member_course` caches
 * that People, analytics, reminders and the member detail page read, and it is
 * where a path is marked complete, its certificate issued and its completion
 * email sent.
 */

export interface TProgressSyncOptions {
  /**
   * Stamp `learning_path_member.lastActivityAt` (shown as "last activity").
   * Only learner actions should: grading, resets and reconcile syncs pass false.
   */
  recordActivity?: boolean;
}

export interface TPathCompletionResult {
  isComplete: boolean;
  completedAt: string | null;
  certificateId: string | null;
  progressPercent: number;
}

const EMPTY_COMPLETION: TPathCompletionResult = {
  isComplete: false,
  completedAt: null,
  certificateId: null,
  progressPercent: 0
};

/**
 * Whether a learner can open a course through one path: the path is not paused, the course is
 * visible in it, and it is unlocked for them.
 */
export async function isCourseOpenInPath(
  path: TLearningPath,
  member: Pick<TLearningPathMember, 'id' | 'profileId' | 'enrolledAt'>,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  if (path.pausedAt) return false;

  const states = await evaluateMemberPathCourses(path, member, dbClient);
  const state = states.find((candidate) => candidate.slot.courseId === courseId);

  return Boolean(state?.isUnlocked);
}

/**
 * Sends the learning-path completion email. Call only on first completion —
 * the caller guards with `isFirstCompletion`. Fire-and-forget: delivery
 * failure only logs.
 */
async function sendCompletionEmail(
  path: TLearningPath,
  memberId: string,
  profileId: string,
  certificateId: string | null
): Promise<void> {
  try {
    const studentProfile = await getProfileById(profileId);

    if (!studentProfile?.email) {
      return;
    }

    const organization = await getOrganizationById(path.organizationId);

    if (!organization) {
      return;
    }

    const loginUrl = buildLearningPathLoginUrl(organization, path);
    const branding = buildEmailBranding(organization);
    const from = buildEmailFromName(`${organization.name} (via ClassroomIO.com)`);

    await enqueueWorkerTemplateEmail('studentLearningPathCompletion', {
      to: studentProfile.email,
      fields: {
        orgName: organization.name,
        learningPathName: path.name || 'Learning path',
        studentName: studentProfile.fullname || studentProfile.email,
        loginUrl,
        certificateAvailable: Boolean(certificateId),
        branding
      },
      from,
      idempotencyKey: `learning-path-completion:${memberId}`,
      preference: { organizationId: organization.id, recipientProfileId: profileId }
    });
  } catch (error) {
    console.error('sendCompletionEmail error', { pathId: path.id, profileId }, error);
  }
}

/** Returns the path certificate id for a completed member, issuing it when the path and plan allow. */
async function ensurePathCertificate(
  path: TLearningPath,
  member: TLearningPathMember,
  dbClient: DbOrTxClient
): Promise<string | null> {
  const certificatesEnabled = await orgHasCertificatesEnabled(path.organizationId);
  if (!certificatesEnabled || !path.certificate?.isDownloadable) return null;

  const existingCert = await getLearningPathCertificate(member.id, dbClient);
  if (existingCert) return existingCert.certificateId;

  const organization = await getOrganizationById(path.organizationId, dbClient);
  const cert = await issueLearningPathCertificate(
    {
      learningPathId: path.id,
      learningPathMemberId: member.id,
      profileId: member.profileId,
      title: path.name,
      issuer: organization?.name ?? '',
      idFormat: path.certificate?.design?.idFormat
    },
    dbClient
  );

  return cert.certificateId;
}

/**
 * Writes the member's path status from evaluated course states: complete when every visible course
 * meets its requirement, issuing the certificate and completion email on first completion. An empty
 * path is never complete.
 */
async function applyPathCompletion(
  path: TLearningPath,
  member: TLearningPathMember,
  states: TPathCourseState[],
  dbClient: DbOrTxClient,
  { recordActivity = true }: TProgressSyncOptions
): Promise<TPathCompletionResult> {
  if (states.length === 0) return EMPTY_COMPLETION;

  const completedCount = states.filter((state) => state.isMet).length;
  const currentCourseId = (states.find((state) => !state.isMet) ?? states[states.length - 1]).slot.courseId;
  const progressPercent = Math.round((completedCount * 100) / states.length);
  const nowIso = new Date().toISOString();
  const activity = recordActivity ? { lastActivityAt: nowIso } : {};

  if (completedCount < states.length) {
    await updateMemberProgress(
      member.id,
      {
        status: completedCount > 0 ? 'IN_PROGRESS' : 'NOT_STARTED',
        completedAt: null,
        progressPercent,
        completedCourseCount: completedCount,
        currentCourseId,
        ...activity
      },
      dbClient
    );

    return { ...EMPTY_COMPLETION, progressPercent };
  }

  const completedAt = member.completedAt ?? nowIso;
  const isFirstCompletion = !member.completedAt || member.status !== 'COMPLETED';

  if (isFirstCompletion) {
    await updateMemberProgress(
      member.id,
      {
        status: 'COMPLETED',
        completedAt,
        progressPercent: 100,
        completedCourseCount: completedCount,
        currentCourseId,
        ...activity
      },
      dbClient
    );
  }

  const certificateId = await ensurePathCertificate(path, member, dbClient);

  if (isFirstCompletion) {
    trackServerEvent({
      eventType: SERVER_EVENTS.COURSE_COMPLETED,
      orgId: path.organizationId,
      userId: member.profileId,
      props: { path: 'learning-path', learningPathId: path.id }
    });

    if (certificateId) {
      trackServerEvent({
        eventType: SERVER_EVENTS.CERTIFICATE_ISSUED,
        orgId: path.organizationId,
        userId: member.profileId,
        props: { path: 'learning-path', learningPathId: path.id, certificateId }
      });
    }

    void sendCompletionEmail(path, member.id, member.profileId, certificateId);
  }

  return { isComplete: true, completedAt, certificateId, progressPercent: 100 };
}

async function loadPathAndMember(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient
): Promise<{ path: TLearningPath; member: TLearningPathMember } | null> {
  const path = await getLearningPathById(pathId, dbClient);
  const member = path ? await getMemberByPathAndProfile(path.id, profileId, dbClient) : null;

  if (!path || !member) return null;

  return { path, member };
}

/**
 * Evaluates a member's path status from live progress and writes it; see `applyPathCompletion`.
 * Leaves the per-course cache alone.
 */
export async function evaluatePathCompletion(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  options: TProgressSyncOptions = {}
): Promise<TPathCompletionResult> {
  const loaded = await loadPathAndMember(pathId, profileId, dbClient);
  if (!loaded) return EMPTY_COMPLETION;

  const states = await evaluateMemberPathCourses(loaded.path, loaded.member, dbClient);

  return applyPathCompletion(loaded.path, loaded.member, states, dbClient, options);
}

function cacheStatus(state: TPathCourseState): 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED' | 'LOCKED' {
  if (state.isMet) return 'COMPLETED';
  if (
    state.progressPercent > 0 &&
    state.stats.totalLessons + state.stats.totalExercises + state.stats.totalActivities > 0
  ) {
    return 'IN_PROGRESS';
  }

  return state.isUnlocked ? 'NOT_STARTED' : 'LOCKED';
}

function sameInstant(left: string | null, right: string | null): boolean {
  if (!left || !right) return left === right;

  return new Date(left).getTime() === new Date(right).getTime();
}

/**
 * Reminder bookkeeping for a member course whose due date was set or moved: thresholds already
 * reached at this moment count as sent, so the change itself never triggers a reminder.
 */
function reminderResetFor(dueAt: string | null, reminderDaysBefore: number[], nowIso: string) {
  const baseline = dueAt ? reminderBaselineKind(dueAt, reminderDaysBefore, new Date(nowIso)) : null;

  return {
    lastReminderKind: baseline,
    lastReminderSentAt: baseline === OVERDUE_REMINDER_KIND ? nowIso : null,
    overdueReminderCount: 0
  };
}

/** Writes one member course cache row from its evaluated state. */
async function writeMemberCourseCache(
  path: TLearningPath,
  memberId: string,
  state: TPathCourseState,
  nowIso: string,
  dbClient: DbOrTxClient
): Promise<void> {
  const existing = state.cached;
  const status = cacheStatus(state);
  const dueChanged = !existing || !sameInstant(existing.dueAt, state.dueAt);

  await upsertMemberCourseProgress(
    memberId,
    state.slot.id,
    {
      status,
      progressPercent: state.progressPercent,
      lessonsCompleted: state.stats.completedLessons,
      lessonsTotal: state.stats.totalLessons,
      exercisesCompleted: state.stats.completedExercises,
      exercisesTotal: state.stats.totalExercises,
      completedAt: state.isMet ? (existing?.completedAt ?? nowIso) : null,
      startedAt: status === 'IN_PROGRESS' || state.isMet ? (existing?.startedAt ?? nowIso) : null,
      unlockedAt: state.isUnlocked ? (existing?.unlockedAt ?? nowIso) : null,
      dueAt: state.dueAt,
      ...(dueChanged ? reminderResetFor(state.dueAt, path.reminderDaysBefore, nowIso) : {})
    },
    dbClient
  );
}

/**
 * Rebuilds a member's per-course cache for one path (status, counts, unlock, due date) and then
 * the path status, from one evaluation.
 */
export async function syncPathProgressForMember(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  { recordActivity = false }: TProgressSyncOptions = {}
): Promise<TPathCompletionResult> {
  const loaded = await loadPathAndMember(pathId, profileId, dbClient);
  if (!loaded) return EMPTY_COMPLETION;

  const { path, member } = loaded;
  const states = await evaluateMemberPathCourses(path, member, dbClient);
  const nowIso = new Date().toISOString();

  for (const state of states) {
    await writeMemberCourseCache(path, member.id, state, nowIso, dbClient);
  }

  return applyPathCompletion(path, member, states, dbClient, { recordActivity });
}

/**
 * Re-syncs every path the learner belongs to that holds this course, after a course-level event
 * (lesson completion, submission, enrolment). A course meeting its requirement can unlock the next
 * one and complete the path.
 */
export async function syncCourseProgressInLearningPaths(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  { recordActivity = true }: TProgressSyncOptions = {}
): Promise<void> {
  const enrolledPaths = await getPathsContainingCourseForMember(courseId, profileId, dbClient);

  for (const path of enrolledPaths) {
    await syncPathProgressForMember(path.id, profileId, dbClient, { recordActivity });
  }
}

/** Members synced in parallel by a path-wide or reconcile run. */
const PROGRESS_SYNC_CONCURRENCY = 5;

/** Syncs each member's cached progress, counting (not throwing) failures. */
async function syncMembers(
  members: Array<{ pathId: string; profileId: string }>
): Promise<{ synced: number; failed: number }> {
  let failed = 0;

  await mapWithConcurrency(members, PROGRESS_SYNC_CONCURRENCY, async ({ pathId, profileId }) => {
    try {
      await syncPathProgressForMember(pathId, profileId);
    } catch (error) {
      failed += 1;
      console.error('syncPathProgressForMember failed', { pathId, profileId }, error);
    }
  });

  return { synced: members.length - failed, failed };
}

/**
 * Syncs the given students of a path, or every active student when
 * `profileIds` is omitted. One member's failure never stops the rest.
 */
export async function syncLearningPathMembersProgress({
  pathId,
  profileIds
}: TLearningPathProgressSyncPayload): Promise<{ synced: number; failed: number }> {
  const activeMembers = profileIds ? [] : await listActivePathMemberIds(pathId);
  const studentProfileIds =
    profileIds ??
    activeMembers
      .filter((member) => member.roleId === ROLE.STUDENT && member.profileId)
      .map((member) => member.profileId as string);

  return syncMembers(studentProfileIds.map((profileId) => ({ pathId, profileId })));
}

/**
 * Daily safety net: re-syncs unfinished students whose cache may have drifted
 * without an event (see `listMembersForProgressReconcile`).
 */
export async function reconcileLearningPathProgress({
  activeWithinDays,
  contentChangedWithinHours
}: TLearningPathProgressReconcilePayload): Promise<{ synced: number; failed: number }> {
  const now = Date.now();
  const activeSinceIso = new Date(now - activeWithinDays * 86_400_000).toISOString();
  const contentChangedSinceIso = new Date(now - contentChangedWithinHours * 3_600_000).toISOString();

  const members = await listMembersForProgressReconcile({ activeSinceIso, contentChangedSinceIso });

  return syncMembers(members.map((member) => ({ pathId: member.learningPathId, profileId: member.profileId })));
}
