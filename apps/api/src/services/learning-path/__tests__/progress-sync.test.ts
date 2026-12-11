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
  getLearningPathCertificate: vi.fn(),
  orgHasCertificatesEnabled: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));

vi.mock('@cio/db/queries/learning-path', () => ({
  listActivePathMemberIds: mocks.listActivePathMemberIds,
  listMembersForProgressReconcile: mocks.listMembersForProgressReconcile,
  getLearningPathById: mocks.getLearningPathById,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  getPathsContainingCourseForMember: mocks.getPathsContainingCourseForMember,
  listLearningPathCourses: mocks.listLearningPathCourses,
  getCourseCompletionStatsForProfile: mocks.getCourseCompletionStatsForProfile,
  listCourseIdsWithLiveNonPathGrant: mocks.listCourseIdsWithLiveNonPathGrant,
  getMemberCourseProgress: mocks.getMemberCourseProgress,
  upsertMemberCourseProgress: mocks.upsertMemberCourseProgress,
  updateMemberProgress: mocks.updateMemberProgress,
  getLearningPathCertificate: mocks.getLearningPathCertificate
}));

vi.mock('@cio/core/services/organization/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

vi.mock('@cio/jobs', () => ({ enqueueEmailSend: vi.fn(), isRedisConfigured: vi.fn().mockReturnValue(false) }));
vi.mock('@cio/tracking', () => ({ trackServerEvent: vi.fn(), SERVER_EVENTS: {} }));

import {
  reconcileLearningPathProgress,
  syncCourseProgressInLearningPaths,
  syncLearningPathMembersProgress,
  syncPathProgressForMember
} from '@cio/core/services/learning-path/progress-sync';

const PATH_ID = '11111111-1111-1111-1111-111111111111';

describe('learning-path progress fan-out', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLearningPathById.mockResolvedValue({ id: PATH_ID, organizationId: 'org-1' });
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

    expect(result).toEqual({ synced: 2, failed: 0 });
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

    expect(result).toEqual({ synced: 2, failed: 1 });
    expect(mocks.listActivePathMemberIds).not.toHaveBeenCalled();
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
  const sequentialPath = { id: PATH_ID, organizationId: 'org-1', sequentialUnlock: true, certificate: {} };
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
    expect(mocks.updateMemberProgress).toHaveBeenCalledWith(
      'm-1',
      expect.objectContaining({ status: 'COMPLETED', progressPercent: 100 }),
      expect.anything()
    );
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
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
  });

  it('reopens a completed path when a course the member had completed is no longer done', async () => {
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
      expect.objectContaining({ status: 'NOT_STARTED', completedAt: null }),
      expect.anything()
    );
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
    expect(mocks.updateMemberProgress).not.toHaveBeenCalled();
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
