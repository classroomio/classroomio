import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getProfileById } from '@cio/db/queries/auth';
import {
  getLearningPathById,
  getLearningPathCertificate,
  getMemberByPathAndProfile,
  getMemberCourseProgress,
  getPathsContainingCourseForMember,
  issueLearningPathCertificate,
  listActivePathMemberIds,
  listLearningPathCourses,
  listMembersForProgressReconcile,
  lockLearningPathPublicationForShare,
  lockMemberForProgressSync,
  markMemberCompleted,
  updateMemberProgress,
  upsertMemberCourseProgress
} from '@cio/db/queries/learning-path';
import { getOrganizationById } from '@cio/db/queries/organization';
import { buildOrgEmailBranding } from '@cio/db/queries/organization/branding';
import type { TLearningPath, TLearningPathMember, TLearningPathMemberCourse } from '@cio/db/types';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import { buildEmailFromName } from '@cio/email';
import type { TLearningPathProgressReconcilePayload, TLearningPathProgressSyncPayload } from '@cio/jobs';
import { ROLE } from '@cio/utils/constants';

import { orgHasCertificatesEnabled } from '../organization/plan-features';
import { mapWithConcurrency } from './fanout';
import { reminderBaselineKind, OVERDUE_REMINDER_KIND } from '@cio/utils/functions/learning-path-course-rules';

import { evaluateMemberPathCourses, type TPathCourseState } from './path-course-state';
import { buildLearningPathLoginUrl } from './path-invite-utils';
import { enqueueWorkerTemplateEmail } from './template-email';

/**
 * Learning-path progress sync, shared by the API (after learner events) and
 * the worker (path-wide and reconcile syncs). Progress totals are read live
 * from `lesson_completion` and `submission`; this writes the
 * `learning_path_member` and `learning_path_member_course` caches that People,
 * analytics and the member detail page read, and it is where a path is marked
 * complete, its certificate issued and its completion email sent. Whether a
 * course counts as done, and whether it is open, comes from
 * `evaluateMemberPathCourses`: live progress against each slot's requirement,
 * over the courses learners see (published, switched on).
 */

export interface TProgressSyncOptions {
  /**
   * Stamp `learning_path_member.lastActivityAt` (shown as "last activity").
   * Only learner actions should: grading, resets and reconcile syncs pass false.
   */
  recordActivity?: boolean;
}

export interface TPathCompletionOptions extends TProgressSyncOptions {
  /** The member's course states, when the caller already evaluated them. */
  courseStates?: TPathCourseState[];
}

export interface TPathCompletionResult {
  isComplete: boolean;
  completedAt: string | null;
  certificateId: string | null;
  progressPercent: number;
}

/**
 * Whether a learner can open a course through one path: the path is not paused, the course is
 * visible in it, and it is unlocked for them. A non-sequential path needs no progress reads:
 * every visible course is open.
 */
export async function isCourseOpenInPath(
  path: TLearningPath,
  member: Pick<TLearningPathMember, 'id' | 'profileId' | 'enrolledAt'>,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  if (path.pausedAt) return false;

  if (!path.sequentialUnlock) {
    const slots = await listLearningPathCourses(path.id, dbClient);

    return slots.some((slot) => slot.courseId === courseId);
  }

  const states = await evaluateMemberPathCourses(path, member, dbClient);
  const state = states.find((candidate) => candidate.slot.courseId === courseId);

  return Boolean(state?.isUnlocked);
}

/**
 * Sends the learning-path completion email. Call only on first completion, after it has committed.
 * Fire-and-forget: delivery failure only logs.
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
    const branding = await buildOrgEmailBranding(organization);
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

/** Tracks a first path completion and sends its email. Call only after the completion has committed. */
function announcePathCompletion(
  path: TLearningPath,
  memberId: string,
  profileId: string,
  certificateId: string | null
): void {
  trackServerEvent({
    eventType: SERVER_EVENTS.COURSE_COMPLETED,
    orgId: path.organizationId,
    userId: profileId,
    props: { path: 'learning-path', learningPathId: path.id }
  });

  if (certificateId) {
    trackServerEvent({
      eventType: SERVER_EVENTS.CERTIFICATE_ISSUED,
      orgId: path.organizationId,
      userId: profileId,
      props: { path: 'learning-path', learningPathId: path.id, certificateId }
    });
  }

  void sendCompletionEmail(path, memberId, profileId, certificateId);
}

/** Returns the member's certificate id for the path, issuing the certificate when it is missing. */
async function ensurePathCertificate(
  path: TLearningPath,
  memberId: string,
  profileId: string,
  dbClient: DbOrTxClient
): Promise<string> {
  const existingCert = await getLearningPathCertificate(memberId, dbClient);
  if (existingCert) {
    return existingCert.certificateId;
  }

  const organization = await getOrganizationById(path.organizationId, dbClient);
  const certificateTitle = path.name;
  const certificateIssuer = organization?.name ?? '';
  const idFormat = path.certificate?.design?.idFormat;

  const cert = await issueLearningPathCertificate(
    {
      learningPathId: path.id,
      learningPathMemberId: memberId,
      profileId,
      title: certificateTitle,
      issuer: certificateIssuer,
      idFormat
    },
    dbClient
  );

  return cert.certificateId;
}

const NOT_COMPLETE: TPathCompletionResult = {
  isComplete: false,
  completedAt: null,
  certificateId: null,
  progressPercent: 0
};

interface TMemberPathProgress {
  completedCourseCount: number;
  currentCourseId: string | null;
  lastActivityAt?: string;
}

interface TPathCompletionRecord {
  isFirstCompletion: boolean;
  completedAt: string;
  certificateId: string | null;
}

function isCompletedRowCurrent(member: TLearningPathMember, progress: TMemberPathProgress): boolean {
  return (
    member.status === 'COMPLETED' &&
    member.progressPercent === 100 &&
    member.completedCourseCount === progress.completedCourseCount &&
    member.currentCourseId === progress.currentCourseId &&
    progress.lastActivityAt === undefined
  );
}

/**
 * Writes a finished member's row (COMPLETED at 100%, with the live course count and current course)
 * and, when `issuesCertificate`, issues their certificate if they have none. `isFirstCompletion` is
 * true only for the call that moved the row to COMPLETED, so overlapping syncs announce it once;
 * `completedAt` is the one stored on the row.
 */
async function recordPathCompletion(
  path: TLearningPath,
  member: TLearningPathMember,
  profileId: string,
  progress: TMemberPathProgress,
  issuesCertificate: boolean,
  dbClient: DbOrTxClient
): Promise<TPathCompletionRecord> {
  const nowIso = new Date().toISOString();
  const completedAt = member.completedAt ?? nowIso;
  const isRecordedComplete = member.status === 'COMPLETED' && Boolean(member.completedAt);
  const isFirstCompletion = isRecordedComplete
    ? false
    : await markMemberCompleted(member.id, { ...progress, completedAt }, dbClient);
  const needsProgressWrite = !isFirstCompletion && !isCompletedRowCurrent(member, progress);
  const updatedRow = needsProgressWrite
    ? await updateMemberProgress(member.id, { ...progress, progressPercent: 100 }, dbClient)
    : null;
  const recordedCompletedAt = updatedRow?.completedAt ?? completedAt;

  const certificateId = issuesCertificate ? await ensurePathCertificate(path, member.id, profileId, dbClient) : null;

  return { isFirstCompletion, completedAt: recordedCompletedAt, certificateId };
}

interface TMemberPathEvaluation {
  result: TPathCompletionResult;
  firstCompletion: { certificateId: string | null } | null;
}

/**
 * Writes the member row for the given course states: COMPLETED (with the certificate) when every
 * course is done or the member already completed the path, otherwise the live status and percent.
 * Announces nothing; `firstCompletion` is set when this call recorded the first completion.
 */
async function recordMemberPathState(
  path: TLearningPath,
  member: TLearningPathMember,
  profileId: string,
  states: TPathCourseState[],
  recordActivity: boolean,
  dbClient: DbOrTxClient
): Promise<TMemberPathEvaluation> {
  const completedCount = states.filter((state) => state.isDone).length;
  const currentCourseId = (states.find((state) => !state.isDone) ?? states.at(-1))?.pathCourse.courseId ?? null;
  const progressPercent = states.length > 0 ? Math.round((completedCount * 100) / states.length) : 0;
  const isComplete = states.length > 0 && completedCount === states.length;
  const nowIso = new Date().toISOString();
  const activityPatch = recordActivity ? { lastActivityAt: nowIso } : {};
  const progress: TMemberPathProgress = { completedCourseCount: completedCount, currentCourseId, ...activityPatch };

  if (states.length === 0) {
    await updateMemberProgress(
      member.id,
      { ...progress, status: 'NOT_STARTED', completedAt: null, progressPercent: 0 },
      dbClient
    );

    return {
      result: { isComplete: false, completedAt: null, certificateId: null, progressPercent: 0 },
      firstCompletion: null
    };
  }

  if (isComplete || member.status === 'COMPLETED') {
    const certificatesEnabled = await orgHasCertificatesEnabled(path.organizationId, dbClient);
    const issuesCertificate = certificatesEnabled && Boolean(path.certificate?.isDownloadable);
    const completion = await recordPathCompletion(path, member, profileId, progress, issuesCertificate, dbClient);
    const firstCompletion = completion.isFirstCompletion ? { certificateId: completion.certificateId } : null;

    return {
      result: {
        isComplete: true,
        completedAt: completion.completedAt,
        certificateId: completion.certificateId,
        progressPercent: 100
      },
      firstCompletion
    };
  }

  const newStatus = completedCount > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';

  await updateMemberProgress(
    member.id,
    { ...progress, status: newStatus, completedAt: null, progressPercent },
    dbClient
  );

  return {
    result: { isComplete: false, completedAt: null, certificateId: null, progressPercent },
    firstCompletion: null
  };
}

function announceFirstCompletion(
  path: TLearningPath,
  memberId: string,
  profileId: string,
  evaluation: TMemberPathEvaluation | null
): void {
  if (!evaluation?.firstCompletion) {
    return;
  }

  announcePathCompletion(path, memberId, profileId, evaluation.firstCompletion.certificateId);
}

/**
 * Evaluates a student's completion of a learning path and writes their member row. When every
 * course learners see is done, marks the member COMPLETED and issues the certificate (if enabled),
 * in one transaction unless the caller passes its own. A completed member stays completed whatever
 * changes later: courses added, published, reordered or unpublished, a progress reset, a lapsed
 * compliance cycle; its course count and current course still follow the path. A path with no
 * courses learners see is never completed for the first time. The completion email and events go
 * out once, after the write; inside a caller's transaction they go out before that commits.
 */
export async function evaluatePathCompletion(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  { recordActivity = true, courseStates }: TPathCompletionOptions = {}
): Promise<TPathCompletionResult> {
  const path = await getLearningPathById(pathId, dbClient);
  const member = path ? await getMemberByPathAndProfile(path.id, profileId, dbClient) : null;

  if (!path || !member) {
    return NOT_COMPLETE;
  }

  const states = courseStates ?? (await evaluateMemberPathCourses(path, member, dbClient));
  const recordState = (client: DbOrTxClient) =>
    recordMemberPathState(path, member, profileId, states, recordActivity, client);
  const evaluation = dbClient === db ? await db.transaction(recordState) : await recordState(dbClient);

  announceFirstCompletion(path, member.id, profileId, evaluation);

  return evaluation.result;
}

/**
 * Re-syncs a student's progress in every active, published learning path that shows the course to learners,
 * after a course-level event (a lesson completed, a submission graded, a progress reset). Finishing
 * a course can open the next one under sequential unlock and complete the path, issuing its
 * certificate. Records the learner's activity unless `recordActivity` is false.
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

type TCourseProgressRow = Pick<
  TLearningPathMemberCourse,
  | 'status'
  | 'progressPercent'
  | 'lessonsCompleted'
  | 'lessonsTotal'
  | 'exercisesCompleted'
  | 'exercisesTotal'
  | 'completedAt'
  | 'startedAt'
  | 'unlockedAt'
  | 'dueAt'
  | 'lastReminderKind'
  | 'lastReminderSentAt'
  | 'overdueReminderCount'
>;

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

/** The cache row for a course state, keeping the dates the cached row already recorded. */
function buildCourseProgressRow(
  path: TLearningPath,
  state: TPathCourseState,
  cached: TLearningPathMemberCourse | null,
  nowIso: string
): TCourseProgressRow {
  const { stats } = state;
  const completedAt = state.isDone ? (cached?.completedAt ?? nowIso) : null;
  const startedAt = state.progressPercent > 0 ? (cached?.startedAt ?? nowIso) : null;
  const unlockedAt = state.isUnlocked ? (cached?.unlockedAt ?? nowIso) : null;
  const dueChanged = !cached || !sameInstant(cached.dueAt, state.dueAt);
  const reminderFields = dueChanged
    ? reminderResetFor(state.dueAt, path.reminderDaysBefore, nowIso)
    : {
        lastReminderKind: cached.lastReminderKind,
        lastReminderSentAt: cached.lastReminderSentAt,
        overdueReminderCount: cached.overdueReminderCount
      };

  return {
    status: state.status,
    progressPercent: state.progressPercent,
    lessonsCompleted: stats.completedLessons,
    lessonsTotal: stats.totalLessons,
    exercisesCompleted: stats.completedExercises,
    exercisesTotal: stats.totalExercises,
    completedAt,
    startedAt,
    unlockedAt,
    dueAt: state.dueAt,
    ...reminderFields
  };
}

function isCourseRowCurrent(cached: TLearningPathMemberCourse, courseRow: TCourseProgressRow): boolean {
  const fields = Object.keys(courseRow) as Array<keyof TCourseProgressRow>;

  return fields.every((field) => cached[field] === courseRow[field]);
}

/**
 * Holds the path's publication (so an unpublish waits) and locks the member row, then writes the
 * course rows whose values changed and the member row, from data read after the locks. Returns null
 * when the path was unpublished or the member removed meanwhile.
 */
async function syncLockedMemberProgress(
  path: TLearningPath,
  memberId: string,
  profileId: string,
  recordActivity: boolean,
  dbClient: DbOrTxClient
): Promise<TMemberPathEvaluation | null> {
  const isPublished = await lockLearningPathPublicationForShare(path.id, dbClient);

  if (!isPublished) {
    return null;
  }

  const member = await lockMemberForProgressSync(memberId, dbClient);

  if (!member) {
    return null;
  }

  const states = await evaluateMemberPathCourses(path, member, dbClient);
  const cachedRows = await getMemberCourseProgress(member.id, dbClient);
  const cachedByPathCourseId = new Map(cachedRows.map((row) => [row.learningPathCourseId, row]));
  const nowIso = new Date().toISOString();

  for (const state of states) {
    const cached = cachedByPathCourseId.get(state.pathCourse.id) ?? null;
    const courseRow = buildCourseProgressRow(path, state, cached, nowIso);

    if (cached && isCourseRowCurrent(cached, courseRow)) {
      continue;
    }

    await upsertMemberCourseProgress(member.id, state.pathCourse.id, courseRow, dbClient);
  }

  return recordMemberPathState(path, member, profileId, states, recordActivity, dbClient);
}

/**
 * Synchronizes the member progress cache for every course learners see in a learning path, writing
 * only rows whose values changed, then evaluates path completion once. Overlapping syncs of one
 * member run one after the other, in one transaction unless the caller passes its own. Course rows
 * follow the learner's current state; a completed member stays completed (see
 * `evaluatePathCompletion`). A first completion is announced after the write. An unpublished path is
 * hidden from its learners and is left as it is until it is published again, which re-syncs every student.
 */
export async function syncPathProgressForMember(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  { recordActivity = false }: TProgressSyncOptions = {}
): Promise<void> {
  const path = await getLearningPathById(pathId, dbClient);
  const member = path?.isPublished ? await getMemberByPathAndProfile(path.id, profileId, dbClient) : null;

  if (!path || !member) {
    return;
  }

  const syncMember = (client: DbOrTxClient) =>
    syncLockedMemberProgress(path, member.id, profileId, recordActivity, client);
  const evaluation = dbClient === db ? await db.transaction(syncMember) : await syncMember(dbClient);

  announceFirstCompletion(path, member.id, profileId, evaluation);
}

/** Members synced in parallel by a path-wide or reconcile run. */
const PROGRESS_SYNC_CONCURRENCY = 5;

interface TMemberSyncTarget {
  pathId: string;
  profileId: string;
}

interface TMemberSyncOutcome {
  synced: number;
  failed: number;
  failedMembers: TMemberSyncTarget[];
}

export interface TPathMembersSyncResult {
  synced: number;
  failed: number;
  failedProfileIds: string[];
}

/** Syncs each member's cached progress, collecting (not throwing) failures. */
async function syncMembers(members: TMemberSyncTarget[]): Promise<TMemberSyncOutcome> {
  const failedMembers: TMemberSyncTarget[] = [];

  await mapWithConcurrency(members, PROGRESS_SYNC_CONCURRENCY, async (target) => {
    try {
      await syncPathProgressForMember(target.pathId, target.profileId);
    } catch (error) {
      failedMembers.push(target);
      console.error('syncPathProgressForMember failed', target, error);
    }
  });

  return { synced: members.length - failedMembers.length, failed: failedMembers.length, failedMembers };
}

/**
 * Syncs the given students of a path, or every active student when
 * `profileIds` is omitted. One member's failure never stops the rest; the
 * result lists the students whose sync failed.
 */
export async function syncLearningPathMembersProgress({
  pathId,
  profileIds
}: TLearningPathProgressSyncPayload): Promise<TPathMembersSyncResult> {
  const activeMembers = profileIds ? [] : await listActivePathMemberIds(pathId);
  const studentProfileIds =
    profileIds ??
    activeMembers
      .filter((member) => member.roleId === ROLE.STUDENT && member.profileId)
      .map((member) => member.profileId as string);

  const { synced, failed, failedMembers } = await syncMembers(
    studentProfileIds.map((profileId) => ({ pathId, profileId }))
  );
  const failedProfileIds = failedMembers.map((member) => member.profileId);

  return { synced, failed, failedProfileIds };
}

/**
 * Worker entry for a path progress sync. Syncs every member first. When some fail, a path-wide job
 * hands their ids to `retryFailedMembers` (a separate retry job) and completes, so its dedup id never
 * carries a narrowed payload; a job for given members throws so the queue retries the same members.
 */
export async function runLearningPathProgressSyncJob(
  payload: TLearningPathProgressSyncPayload,
  retryFailedMembers: (profileIds: string[]) => Promise<void>
): Promise<TPathMembersSyncResult> {
  const result = await syncLearningPathMembersProgress(payload);

  if (result.failed === 0) {
    return result;
  }

  if (!payload.profileIds) {
    await retryFailedMembers(result.failedProfileIds);

    return result;
  }

  const attempted = result.synced + result.failed;
  throw new Error(
    `Learning-path progress sync failed for ${result.failed} of ${attempted} members of path ${payload.pathId}`
  );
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
  const { synced, failed } = await syncMembers(
    members.map((member) => ({ pathId: member.learningPathId, profileId: member.profileId }))
  );

  return { synced, failed };
}
