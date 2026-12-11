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
  listMembersForProgressReconcile,
  updateMemberProgress,
  upsertMemberCourseProgress
} from '@cio/db/queries/learning-path';
import { getOrganizationById } from '@cio/db/queries/organization';
import type { TLearningPath } from '@cio/db/types';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import type { TLearningPathProgressReconcilePayload, TLearningPathProgressSyncPayload } from '@cio/jobs';
import { ROLE } from '@cio/utils/constants';

import { orgHasCertificatesEnabled } from '../organization/plan-features';
import { mapWithConcurrency } from './fanout';
import { evaluatePathCourses, hasNoRequiredItems, type TPathCourseState } from './path-course-state';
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
 * `evaluatePathCourses`, over the courses learners see (published ones).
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
  /**
   * Whether a course with required work that the member had completed is no longer complete (a
   * progress reset, a lapsed compliance cycle). Only that reopens a completed path: courses added,
   * published or reordered after the member finished it never do, nor does an empty course locked
   * again by such a change.
   */
  completionLost?: boolean;
}

export interface TPathCompletionResult {
  isComplete: boolean;
  completedAt: string | null;
  certificateId: string | null;
  progressPercent: number;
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

const NOT_COMPLETE: TPathCompletionResult = {
  isComplete: false,
  completedAt: null,
  certificateId: null,
  progressPercent: 0
};

/**
 * Evaluates a student's completion of a learning path and writes their member row. When every
 * course learners see is done, marks the member COMPLETED and issues the certificate (if enabled).
 * A completed member stays completed when the path gains courses (added, or published) they have
 * not done: only `completionLost` reopens their path. An empty path is never complete.
 */
export async function evaluatePathCompletion(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  { recordActivity = true, courseStates, completionLost = false }: TPathCompletionOptions = {}
): Promise<TPathCompletionResult> {
  const path = await getLearningPathById(pathId, dbClient);
  const member = path ? await getMemberByPathAndProfile(path.id, profileId, dbClient) : null;

  if (!path || !member) {
    return NOT_COMPLETE;
  }

  const states = courseStates ?? (await evaluatePathCourses(path, profileId, dbClient));
  if (states.length === 0) {
    return NOT_COMPLETE;
  }

  const completedCount = states.filter((state) => state.isDone).length;
  const currentCourseId = (states.find((state) => !state.isDone) ?? states[states.length - 1]).pathCourse.courseId;
  const progressPercent = Math.round((completedCount * 100) / states.length);
  const isComplete = completedCount === states.length;
  const keepsCompletion = member.status === 'COMPLETED' && !completionLost;

  if (isComplete || keepsCompletion) {
    const nowIso = new Date().toISOString();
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
          ...(recordActivity ? { lastActivityAt: nowIso } : {})
        },
        dbClient
      );
    } else if (recordActivity) {
      await updateMemberProgress(member.id, { lastActivityAt: nowIso }, dbClient);
    }

    let certificateId: string | null = null;
    const certificatesEnabled = await orgHasCertificatesEnabled(path.organizationId);

    if (certificatesEnabled && path.certificate?.isDownloadable) {
      const existingCert = await getLearningPathCertificate(member.id, dbClient);
      if (existingCert) {
        certificateId = existingCert.certificateId;
      } else {
        const organization = await getOrganizationById(path.organizationId, dbClient);
        const certificateTitle = path.name;
        const certificateIssuer = organization?.name ?? '';
        const idFormat = path.certificate?.design?.idFormat;

        const cert = await issueLearningPathCertificate(
          {
            learningPathId: path.id,
            learningPathMemberId: member.id,
            profileId,
            title: certificateTitle,
            issuer: certificateIssuer,
            idFormat
          },
          dbClient
        );
        certificateId = cert.certificateId;
      }
    }

    if (isFirstCompletion) {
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

      void sendCompletionEmail(path, member.id, profileId, certificateId);
    }

    return {
      isComplete: true,
      completedAt,
      certificateId,
      progressPercent: 100
    };
  }

  const newStatus = completedCount > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';

  await updateMemberProgress(
    member.id,
    {
      status: newStatus,
      completedAt: null,
      progressPercent,
      completedCourseCount: completedCount,
      currentCourseId,
      ...(recordActivity ? { lastActivityAt: new Date().toISOString() } : {})
    },
    dbClient
  );

  return {
    isComplete: false,
    completedAt: null,
    certificateId: null,
    progressPercent
  };
}

/**
 * Re-syncs a student's progress in every active learning path that shows the course to learners,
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

/**
 * Synchronizes the member progress cache for every course learners see in a learning path, then
 * evaluates path completion once. A course with required work whose cached row was completed and
 * is no longer done marks the completion lost, which is what reopens a completed path.
 */
export async function syncPathProgressForMember(
  pathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  { recordActivity = false }: TProgressSyncOptions = {}
): Promise<void> {
  const path = await getLearningPathById(pathId, dbClient);
  const member = path ? await getMemberByPathAndProfile(path.id, profileId, dbClient) : null;

  if (!path || !member) {
    return;
  }

  const [states, cachedRows] = await Promise.all([
    evaluatePathCourses(path, profileId, dbClient),
    getMemberCourseProgress(member.id, dbClient)
  ]);

  const cachedByPathCourseId = new Map(cachedRows.map((row) => [row.learningPathCourseId, row]));
  const nowIso = new Date().toISOString();
  let completionLost = false;

  for (const state of states) {
    const cached = cachedByPathCourseId.get(state.pathCourse.id) ?? null;
    const { stats } = state;

    if (cached?.completedAt && !state.isDone && !hasNoRequiredItems(stats)) {
      completionLost = true;
    }

    await upsertMemberCourseProgress(
      member.id,
      state.pathCourse.id,
      {
        status: state.status,
        progressPercent: state.progressPercent,
        lessonsCompleted: stats.completedLessons,
        lessonsTotal: stats.totalLessons,
        exercisesCompleted: stats.completedExercises,
        exercisesTotal: stats.totalExercises,
        completedAt: state.isDone ? (cached?.completedAt ?? nowIso) : null,
        startedAt: state.progressPercent > 0 ? (cached?.startedAt ?? nowIso) : null,
        unlockedAt: state.isUnlocked ? (cached?.unlockedAt ?? nowIso) : null
      },
      dbClient
    );
  }

  await evaluatePathCompletion(path.id, profileId, dbClient, { recordActivity, courseStates: states, completionLost });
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
