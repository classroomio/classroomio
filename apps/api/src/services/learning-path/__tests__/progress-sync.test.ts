import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({
  listActivePathMemberIds: vi.fn(),
  listMembersForProgressReconcile: vi.fn(),
  getLearningPathById: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  getPathsContainingCourseForMember: vi.fn(),
  listLearningPathCourses: vi.fn(),
  getCourseCompletionStatsForProfile: vi.fn(),
  listCourseIdsWithLiveNonPathGrant: vi.fn(),
  getMemberCourseProgress: vi.fn(),
  upsertMemberCourseProgress: vi.fn(),
  updateMemberProgress: vi.fn(),
  markMemberCompleted: vi.fn(),
  lockLearningPathPublicationForShare: vi.fn(),
  lockMemberForProgressSync: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  issueLearningPathCertificate: vi.fn(),
  orgHasCertificatesEnabled: vi.fn(),
  transaction: vi.fn(),
  trackServerEvent: vi.fn(),
  getRequiredExerciseOutcomes: vi.fn(async () => new Map())
}));

const tx = { id: 'completion-tx' };

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: mocks.transaction } }));

vi.mock('@cio/db/queries/learning-path', () => ({
  listActivePathMemberIds: mocks.listActivePathMemberIds,
  listMembersForProgressReconcile: mocks.listMembersForProgressReconcile,
  getLearningPathById: mocks.getLearningPathById,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  getPathsContainingCourseForMember: mocks.getPathsContainingCourseForMember,
  listLearningPathCourses: mocks.listLearningPathCourses,
  getCourseCompletionStatsForProfile: mocks.getCourseCompletionStatsForProfile,
  listCourseCompletionStatsForProfile: async (courseIds: string[], profileId: string) => {
    const entries = await Promise.all(
      courseIds.map(
        async (courseId) => [courseId, await mocks.getCourseCompletionStatsForProfile(courseId, profileId)] as const
      )
    );

    return new Map(entries);
  },
  listCourseIdsWithLiveNonPathGrant: mocks.listCourseIdsWithLiveNonPathGrant,
  getMemberCourseProgress: mocks.getMemberCourseProgress,
  upsertMemberCourseProgress: mocks.upsertMemberCourseProgress,
  updateMemberProgress: mocks.updateMemberProgress,
  markMemberCompleted: mocks.markMemberCompleted,
  lockLearningPathPublicationForShare: mocks.lockLearningPathPublicationForShare,
  lockMemberForProgressSync: mocks.lockMemberForProgressSync,
  getRequiredExerciseOutcomes: mocks.getRequiredExerciseOutcomes,
  getLearningPathCertificate: mocks.getLearningPathCertificate,
  issueLearningPathCertificate: mocks.issueLearningPathCertificate
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: vi.fn().mockResolvedValue({ id: 'org-1', name: 'Org' })
}));

vi.mock('@cio/core/services/learning-path/template-email', () => ({
  enqueueWorkerTemplateEmail: vi.fn().mockResolvedValue(true)
}));

vi.mock('@cio/core/services/organization/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

vi.mock('@cio/jobs', () => ({ enqueueEmailSend: vi.fn(), isRedisConfigured: vi.fn().mockReturnValue(false) }));
vi.mock('@cio/tracking', () => ({
  trackServerEvent: mocks.trackServerEvent,
  SERVER_EVENTS: { COURSE_COMPLETED: 'course_completed', CERTIFICATE_ISSUED: 'certificate_issued' }
}));

import {
  evaluatePathCompletion,
  reconcileLearningPathProgress,
  runLearningPathProgressSyncJob,
  syncCourseProgressInLearningPaths,
  syncLearningPathMembersProgress,
  syncPathProgressForMember
} from '@cio/core/services/learning-path/progress-sync';

const PATH_ID = '11111111-1111-1111-1111-111111111111';

describe('learning-path progress fan-out', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLearningPathById.mockResolvedValue({ id: PATH_ID, organizationId: 'org-1', isPublished: true });
    // No member row means syncPathProgressForMember stops before writing, which is all these tests need.
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);
  });

  it('syncs every active student of the path when no profiles are given', async () => {
    mocks.listActivePathMemberIds.mockResolvedValue([
      { id: 'm-1', profileId: 'student-1', roleId: ROLE.STUDENT },
      { id: 'm-2', profileId: 'tutor-1', roleId: ROLE.TUTOR },
      { id: 'm-3', profileId: null, roleId: ROLE.STUDENT },
      { id: 'm-4', profileId: 'student-2', roleId: ROLE.STUDENT }
    ]);

    const result = await syncLearningPathMembersProgress({ pathId: PATH_ID });

    expect(result).toEqual({ synced: 2, failed: 0, failedProfileIds: [] });
    expect(mocks.getMemberByPathAndProfile.mock.calls.map((call) => call[1]).sort()).toEqual([
      'student-1',
      'student-2'
    ]);
  });

  it('syncs only the given profiles, and one failure never stops the rest', async () => {
    mocks.getMemberByPathAndProfile.mockImplementation(async (_pathId: string, profileId: string) => {
      if (profileId === 'broken') throw new Error('db blip');

      return null;
    });

    const result = await syncLearningPathMembersProgress({ pathId: PATH_ID, profileIds: ['a', 'broken', 'b'] });

    expect(result).toEqual({ synced: 2, failed: 1, failedProfileIds: ['broken'] });
    expect(mocks.listActivePathMemberIds).not.toHaveBeenCalled();
  });

  it('hands the failed members of a path-wide job to a retry job and completes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.listActivePathMemberIds.mockResolvedValue([
      { id: 'm-1', profileId: 'a', roleId: ROLE.STUDENT },
      { id: 'm-2', profileId: 'broken', roleId: ROLE.STUDENT }
    ]);
    mocks.getMemberByPathAndProfile.mockImplementation(async (_pathId: string, profileId: string) => {
      if (profileId === 'broken') throw new Error('db blip');

      return null;
    });
    const retryFailedMembers = vi.fn().mockResolvedValue(undefined);

    const result = await runLearningPathProgressSyncJob({ pathId: PATH_ID }, retryFailedMembers);

    expect(result).toEqual({ synced: 1, failed: 1, failedProfileIds: ['broken'] });
    expect(retryFailedMembers).toHaveBeenCalledWith(['broken']);
  });

  it('fails a path-wide job when its retry job cannot be enqueued', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.listActivePathMemberIds.mockResolvedValue([{ id: 'm-2', profileId: 'broken', roleId: ROLE.STUDENT }]);
    mocks.getMemberByPathAndProfile.mockRejectedValue(new Error('db blip'));
    const retryFailedMembers = vi.fn().mockRejectedValue(new Error('redis down'));

    await expect(runLearningPathProgressSyncJob({ pathId: PATH_ID }, retryFailedMembers)).rejects.toThrow('redis down');
  });

  it('fails a job for given members after syncing them all, so the queue retries the same members', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.getMemberByPathAndProfile.mockImplementation(async (_pathId: string, profileId: string) => {
      if (profileId === 'broken') throw new Error('db blip');

      return null;
    });
    const retryFailedMembers = vi.fn().mockResolvedValue(undefined);

    await expect(
      runLearningPathProgressSyncJob({ pathId: PATH_ID, profileIds: ['a', 'broken', 'b'] }, retryFailedMembers)
    ).rejects.toThrow('failed for 1 of 3 members');
    expect(mocks.getMemberByPathAndProfile).toHaveBeenCalledTimes(3);
    expect(retryFailedMembers).not.toHaveBeenCalled();
  });

  it('completes a worker job when every member synced', async () => {
    const retryFailedMembers = vi.fn();

    const result = await runLearningPathProgressSyncJob({ pathId: PATH_ID, profileIds: ['a'] }, retryFailedMembers);

    expect(result).toEqual({ synced: 1, failed: 0, failedProfileIds: [] });
    expect(retryFailedMembers).not.toHaveBeenCalled();
  });

  it('reconciles the members the reconcile query returns, over the configured windows', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z'));
    mocks.listMembersForProgressReconcile.mockResolvedValue([
      { learningPathId: PATH_ID, profileId: 'student-1' },
      { learningPathId: PATH_ID, profileId: 'student-2' }
    ]);

    const result = await reconcileLearningPathProgress({ activeWithinDays: 30, contentChangedWithinHours: 26 });

    expect(mocks.listMembersForProgressReconcile).toHaveBeenCalledWith({
      activeSinceIso: '2026-08-31T00:00:00.000Z',
      contentChangedSinceIso: '2026-09-28T22:00:00.000Z'
    });
    expect(result).toEqual({ synced: 2, failed: 0 });
    vi.useRealTimers();
  });
});

function courseStats(input: { total: number; completed: number; isRecordedComplete: boolean }) {
  return {
    totalLessons: input.total,
    completedLessons: input.completed,
    totalExercises: 0,
    completedExercises: 0,
    totalActivities: 0,
    completedActivities: 0,
    isRecordedComplete: input.isRecordedComplete,
    isComplete: input.isRecordedComplete || input.total === 0
  };
}

describe('syncPathProgressForMember', () => {
  const sequentialPath = {
    id: PATH_ID,
    organizationId: 'org-1',
    sequentialUnlock: true,
    certificate: {},
    isPublished: true
  };
  const pathCourses = [
    { id: 'pc-a', courseId: 'course-a', order: 1 },
    { id: 'pc-empty', courseId: 'course-empty', order: 2 }
  ];

  function writtenStatus(pathCourseId: string) {
    const call = mocks.upsertMemberCourseProgress.mock.calls.find((args) => args[1] === pathCourseId);

    return call?.[2];
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLearningPathById.mockResolvedValue(sequentialPath);
    mocks.listLearningPathCourses.mockResolvedValue(pathCourses);
    mocks.listCourseIdsWithLiveNonPathGrant.mockResolvedValue(new Set());
    mocks.getMemberCourseProgress.mockResolvedValue([]);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);
    mocks.markMemberCompleted.mockResolvedValue(true);
    mocks.transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => callback(tx));
    mocks.lockLearningPathPublicationForShare.mockResolvedValue(true);
    mocks.lockMemberForProgressSync.mockImplementation(
      async () => mocks.getMemberByPathAndProfile.mock.results.at(-1)?.value ?? null
    );
  });

  it('keeps an empty course locked and not done until the learner reaches it', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'NOT_STARTED', completedAt: null });
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseId === 'course-a'
        ? courseStats({ total: 3, completed: 0, isRecordedComplete: false })
        : courseStats({ total: 0, completed: 0, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(writtenStatus('pc-empty')).toMatchObject({ status: 'LOCKED', progressPercent: 0, completedAt: null });
    expect(writtenStatus('pc-a')).toMatchObject({ status: 'NOT_STARTED' });
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      expect.objectContaining({ status: 'NOT_STARTED', progressPercent: 0, completedCourseCount: 0 }),
      expect.anything()
    );
  });

  it('counts an empty course done once the learner reaches it, completing the path', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseId === 'course-a'
        ? courseStats({ total: 3, completed: 3, isRecordedComplete: true })
        : courseStats({ total: 0, completed: 0, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(writtenStatus('pc-empty')).toMatchObject({ status: 'COMPLETED', progressPercent: 100 });
    expect(mocks.markMemberCompleted).toHaveBeenCalledWith(
      'm-1',
      expect.objectContaining({ completedCourseCount: 2, completedAt: expect.any(String) }),
      tx
    );
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
  });

  it('opens a course the learner holds outside learning paths, whatever the order', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'NOT_STARTED', completedAt: null });
    mocks.listLearningPathCourses.mockResolvedValue([
      { id: 'pc-a', courseId: 'course-a', order: 1 },
      { id: 'pc-b', courseId: 'course-b', order: 2 }
    ]);
    mocks.listCourseIdsWithLiveNonPathGrant.mockResolvedValue(new Set(['course-b']));
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 0, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(writtenStatus('pc-b')).toMatchObject({ status: 'NOT_STARTED', unlockedAt: expect.any(String) });
  });

  it('keeps a completed member complete when the path gained a course they have not done', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({
      id: 'm-1',
      status: 'COMPLETED',
      completedAt: '2026-09-01T00:00:00.000Z'
    });
    mocks.listLearningPathCourses.mockResolvedValue([
      { id: 'pc-a', courseId: 'course-a', order: 1 },
      { id: 'pc-new', courseId: 'course-new', order: 2 }
    ]);
    mocks.getMemberCourseProgress.mockResolvedValue([
      { learningPathCourseId: 'pc-a', completedAt: '2026-09-01T00:00:00.000Z', startedAt: null, unlockedAt: null }
    ]);
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseId === 'course-a'
        ? courseStats({ total: 2, completed: 2, isRecordedComplete: true })
        : courseStats({ total: 2, completed: 0, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(writtenStatus('pc-new')).toMatchObject({ status: 'NOT_STARTED' });
    expect(mocks.markMemberCompleted).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 1, currentCourseId: 'course-new', progressPercent: 100 },
      tx
    );
  });

  it('keeps a completed path complete when a course the member had completed is no longer done', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({
      id: 'm-1',
      status: 'COMPLETED',
      completedAt: '2026-09-01T00:00:00.000Z'
    });
    mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-a', courseId: 'course-a', order: 1 }]);
    mocks.getMemberCourseProgress.mockResolvedValue([
      { learningPathCourseId: 'pc-a', completedAt: '2026-09-01T00:00:00.000Z', startedAt: null, unlockedAt: null }
    ]);
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 0, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(writtenStatus('pc-a')).toMatchObject({ status: 'NOT_STARTED', completedAt: null });
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 0, currentCourseId: 'course-a', progressPercent: 100 },
      tx
    );
  });

  it('leaves an unpublished path as it is, writing no course or member progress', async () => {
    mocks.getLearningPathById.mockResolvedValue({ ...sequentialPath, isPublished: false });
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 3, completed: 3, isRecordedComplete: true })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.getMemberByPathAndProfile).not.toHaveBeenCalled();
    expect(mocks.upsertMemberCourseProgress).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
  });

  it('keeps a completed path complete when a newly published course locks an empty course again', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({
      id: 'm-1',
      status: 'COMPLETED',
      completedAt: '2026-09-01T00:00:00.000Z'
    });
    mocks.listLearningPathCourses.mockResolvedValue([
      { id: 'pc-published', courseId: 'course-published', order: 1 },
      { id: 'pc-empty', courseId: 'course-empty', order: 2 }
    ]);
    mocks.getMemberCourseProgress.mockResolvedValue([
      { learningPathCourseId: 'pc-empty', completedAt: '2026-09-01T00:00:00.000Z', startedAt: null, unlockedAt: null }
    ]);
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseId === 'course-empty'
        ? courseStats({ total: 0, completed: 0, isRecordedComplete: false })
        : courseStats({ total: 2, completed: 0, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(writtenStatus('pc-empty')).toMatchObject({ status: 'LOCKED', completedAt: null });
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      expect.not.objectContaining({ status: expect.anything() }),
      tx
    );
  });

  it('resets an unfinished member when no course of the path is visible, without completing the path', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({
      id: 'm-1',
      status: 'IN_PROGRESS',
      completedAt: null,
      progressPercent: 50,
      completedCourseCount: 1,
      currentCourseId: 'course-b'
    });
    mocks.listLearningPathCourses.mockResolvedValue([]);

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { status: 'NOT_STARTED', completedAt: null, progressPercent: 0, completedCourseCount: 0, currentCourseId: null },
      expect.anything()
    );
    expect(mocks.markMemberCompleted).not.toHaveBeenCalled();
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
  });

  it('rewrites only the course rows whose values changed', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.listLearningPathCourses.mockResolvedValue([
      { id: 'pc-a', courseId: 'course-a', order: 1 },
      { id: 'pc-b', courseId: 'course-b', order: 2 }
    ]);
    mocks.getCourseCompletionStatsForProfile.mockImplementation(async (courseId: string) =>
      courseId === 'course-a'
        ? courseStats({ total: 2, completed: 2, isRecordedComplete: true })
        : courseStats({ total: 2, completed: 1, isRecordedComplete: false })
    );
    const cachedA = {
      learningPathCourseId: 'pc-a',
      status: 'COMPLETED',
      progressPercent: 100,
      lessonsCompleted: 2,
      lessonsTotal: 2,
      exercisesCompleted: 0,
      exercisesTotal: 0,
      completedAt: '2026-09-01T00:00:00.000Z',
      startedAt: '2026-08-01T00:00:00.000Z',
      unlockedAt: '2026-08-01T00:00:00.000Z'
    };
    const staleB = {
      learningPathCourseId: 'pc-b',
      status: 'NOT_STARTED',
      progressPercent: 0,
      lessonsCompleted: 0,
      lessonsTotal: 2,
      exercisesCompleted: 0,
      exercisesTotal: 0,
      completedAt: null,
      startedAt: null,
      unlockedAt: '2026-09-01T00:00:00.000Z'
    };
    mocks.getMemberCourseProgress.mockResolvedValue([cachedA, staleB]);

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.upsertMemberCourseProgress).toHaveBeenCalledTimes(1);
    expect(writtenStatus('pc-b')).toMatchObject({
      status: 'IN_PROGRESS',
      progressPercent: 50,
      lessonsCompleted: 1,
      unlockedAt: '2026-09-01T00:00:00.000Z',
      startedAt: expect.any(String)
    });
  });

  it('records the completion and certificate in one transaction, and announces it only after', async () => {
    const order: string[] = [];
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-a', courseId: 'course-a', order: 1 }]);
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 2, isRecordedComplete: true })
    );
    mocks.getLearningPathById.mockResolvedValue({ ...sequentialPath, certificate: { isDownloadable: true } });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.issueLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => {
      const result = await callback(tx);
      order.push('commit');

      return result;
    });
    mocks.trackServerEvent.mockImplementation(() => order.push('event'));

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.markMemberCompleted).toHaveBeenCalledWith('m-1', expect.anything(), tx);
    expect(mocks.issueLearningPathCertificate).toHaveBeenCalledWith(
      expect.objectContaining({ learningPathMemberId: 'm-1' }),
      tx
    );
    expect(order).toEqual(['commit', 'event', 'event']);
  });

  it('announces nothing when an overlapping sync recorded the completion first, but keeps the certificate', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-a', courseId: 'course-a', order: 1 }]);
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 2, isRecordedComplete: true })
    );
    mocks.getLearningPathById.mockResolvedValue({ ...sequentialPath, certificate: { isDownloadable: true } });
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'cert-1' });
    mocks.markMemberCompleted.mockResolvedValue(false);

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
    expect(mocks.getLearningPathCertificate).toHaveBeenCalledWith('m-1', tx);
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      { completedCourseCount: 1, currentCourseId: 'course-a', progressPercent: 100 },
      tx
    );
  });

  it('locks the member row in a transaction before reading progress, and syncs the locked row', async () => {
    const order: string[] = [];
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.lockMemberForProgressSync.mockImplementation(async () => {
      order.push('lock');

      return { id: 'm-1', status: 'COMPLETED', completedAt: '2026-09-01T00:00:00.000Z' };
    });
    mocks.listLearningPathCourses.mockImplementation(async () => {
      order.push('read-courses');

      return [{ id: 'pc-a', courseId: 'course-a', order: 1 }];
    });
    mocks.getMemberCourseProgress.mockImplementation(async () => {
      order.push('read-cache');

      return [];
    });
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 2, isRecordedComplete: true })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.lockMemberForProgressSync).toHaveBeenCalledWith('m-1', tx);
    expect(order.indexOf('lock')).toBe(0);
    expect(order).toEqual(expect.arrayContaining(['read-courses', 'read-cache']));
    expect(mocks.getMemberCourseProgress).toHaveBeenCalledWith('m-1', tx);
    expect(mocks.markMemberCompleted).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      expect.objectContaining({ progressPercent: 100 }),
      tx
    );
  });

  it('writes nothing when the member was removed before the lock was granted', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.lockMemberForProgressSync.mockResolvedValue(null);

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.upsertMemberCourseProgress).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
    expect(mocks.markMemberCompleted).not.toHaveBeenCalled();
  });

  it('writes nothing when the path was unpublished before its lock was granted', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.lockLearningPathPublicationForShare.mockResolvedValue(false);

    await syncPathProgressForMember(PATH_ID, 'student-1');

    expect(mocks.lockMemberForProgressSync).not.toHaveBeenCalled();
    expect(mocks.upsertMemberCourseProgress).not.toHaveBeenCalled();
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
  });

  it('syncs inside the caller transaction without opening its own', async () => {
    const callerTx = { id: 'caller-tx' };
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-a', courseId: 'course-a', order: 1 }]);
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 1, isRecordedComplete: false })
    );

    await syncPathProgressForMember(PATH_ID, 'student-1', callerTx as never);

    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.lockMemberForProgressSync).toHaveBeenCalledWith('m-1', callerTx);
  });

  it('returns the stored completion time when an overlapping sync recorded the completion first', async () => {
    const storedCompletedAt = '2026-09-01T00:00:00.000Z';
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', status: 'IN_PROGRESS', completedAt: null });
    mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-a', courseId: 'course-a', order: 1 }]);
    mocks.getCourseCompletionStatsForProfile.mockResolvedValue(
      courseStats({ total: 2, completed: 2, isRecordedComplete: true })
    );
    mocks.markMemberCompleted.mockResolvedValue(false);
    mocks.updateMemberProgress.mockResolvedValue({ id: 'm-1', status: 'COMPLETED', completedAt: storedCompletedAt });

    const result = await evaluatePathCompletion(PATH_ID, 'student-1');

    expect(result).toMatchObject({ isComplete: true, completedAt: storedCompletedAt });
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
  });
});

describe('syncCourseProgressInLearningPaths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('re-syncs every path that shows the course, recording learner activity by default', async () => {
    mocks.getPathsContainingCourseForMember.mockResolvedValue([{ id: 'path-a' }, { id: 'path-b' }]);
    mocks.getLearningPathById.mockResolvedValue(null);

    await syncCourseProgressInLearningPaths('course-1', 'student-1');

    expect(mocks.getLearningPathById.mock.calls.map((call) => call[0])).toEqual(['path-a', 'path-b']);
  });
});
