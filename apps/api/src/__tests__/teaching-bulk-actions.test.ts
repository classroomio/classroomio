import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getGradableCoursesInOrg: vi.fn(),
  listOrgLearningPaths: vi.fn(),
  listLearningPathCourseIds: vi.fn(),
  listLearnerProgress: vi.fn(),
  recordLearnerNudge: vi.fn(),
  notifyLearnerNudged: vi.fn(),
  getExerciseSubmissionStatus: vi.fn(),
  listStudentsWithoutSubmission: vi.fn(),
  notifyExerciseReminder: vi.fn()
}));

vi.mock('@cio/db/queries/submission/grading-queue', () => ({
  getGradableCoursesInOrg: mocks.getGradableCoursesInOrg
}));
vi.mock('@cio/db/queries/learning-path/learning-path', () => ({
  listOrgLearningPaths: mocks.listOrgLearningPaths
}));
vi.mock('@cio/db/queries/teaching/paths', () => ({
  listLearningPathCourseIds: mocks.listLearningPathCourseIds
}));
vi.mock('@cio/db/queries/teaching/learner-progress', () => ({
  getLearnerProgressSummary: vi.fn(),
  listLearnerProgress: mocks.listLearnerProgress
}));
vi.mock('@cio/db/queries/teaching/nudge', () => ({
  isCourseStudent: vi.fn(),
  recordLearnerNudge: mocks.recordLearnerNudge
}));
vi.mock('@cio/core/services/notification/staff-events', () => ({
  notifyLearnerNudged: mocks.notifyLearnerNudged
}));
vi.mock('@cio/core/services/notification/course-events', () => ({
  notifyExerciseReminder: mocks.notifyExerciseReminder
}));
vi.mock('@cio/db/queries/teaching/submissions', () => ({
  countGradedSubmissions: vi.fn(),
  countUngradedSubmissions: vi.fn(),
  getAverageGradedScore: vi.fn(),
  getExerciseSubmissionStatus: mocks.getExerciseSubmissionStatus,
  listGradedSubmissions: vi.fn(),
  listStudentsWithoutSubmission: mocks.listStudentsWithoutSubmission,
  listUpcomingExercises: vi.fn()
}));

import {
  getUpcomingSubmission,
  listTeachingPaths,
  nudgeAllLearners,
  remindPendingLearners
} from '@api/services/account/teaching-insights';

const tutor = { orgId: 'org-1', profileId: 'tutor-1', isOrgAdmin: false };
const admin = { ...tutor, isOrgAdmin: true };

function path(id: string, learnerCount: number, completedCount: number) {
  return {
    id,
    name: `Path ${id}`,
    description: null,
    coverImage: null,
    status: 'PUBLISHED',
    courseCount: 2,
    learnerCount,
    completedCount
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getGradableCoursesInOrg.mockResolvedValue([{ id: 'course-a' }, { id: 'course-b' }]);
});

describe('listTeachingPaths', () => {
  beforeEach(() => {
    mocks.listOrgLearningPaths.mockResolvedValue([path('taught', 4, 1), path('other', 0, 0)]);
    mocks.listLearningPathCourseIds.mockResolvedValue(
      new Map([
        ['taught', ['course-x', 'course-a']],
        ['other', ['course-z']]
      ])
    );
  });

  it('keeps only paths that contain a taught course for a tutor', async () => {
    const paths = await listTeachingPaths(tutor);

    expect(paths.map((item) => item.id)).toEqual(['taught']);
    expect(paths[0]).toMatchObject({ completionRate: 25, courseIds: ['course-x', 'course-a'] });
  });

  it('returns every path for an org admin, with a zero rate when nobody is enrolled', async () => {
    const paths = await listTeachingPaths(admin);

    expect(paths.map((item) => item.id)).toEqual(['taught', 'other']);
    expect(paths[1]!.completionRate).toBe(0);
  });
});

describe('nudgeAllLearners', () => {
  const rows = [
    { courseId: 'course-a', profileId: 'learner-1' },
    { courseId: 'course-b', profileId: 'learner-2' }
  ];

  beforeEach(() => {
    mocks.listLearnerProgress.mockResolvedValue({ rows, total: rows.length });
  });

  it('nudges each learner who needs one and counts those nudged inside the window as skipped', async () => {
    mocks.recordLearnerNudge
      .mockResolvedValueOnce({ created: true, nudge: { id: 'nudge-1', createdAt: new Date().toISOString() } })
      .mockResolvedValueOnce({ created: false, lastNudgedAt: new Date().toISOString() });

    const result = await nudgeAllLearners(tutor, {});

    expect(mocks.listLearnerProgress).toHaveBeenCalledWith({
      courseIds: ['course-a', 'course-b'],
      needsNudgeOnly: true
    });
    expect(result).toEqual({ sent: 1, skipped: 1 });
    expect(mocks.notifyLearnerNudged).toHaveBeenCalledTimes(1);
    expect(mocks.notifyLearnerNudged).toHaveBeenCalledWith(
      expect.objectContaining({ courseId: 'course-a', learnerProfileId: 'learner-1', nudgeId: 'nudge-1' })
    );
  });

  it('limits the nudge to one taught course when a course id is given', async () => {
    mocks.listLearnerProgress.mockResolvedValue({ rows: [], total: 0 });

    await expect(nudgeAllLearners(tutor, { courseId: 'course-b' })).resolves.toEqual({ sent: 0, skipped: 0 });
    expect(mocks.listLearnerProgress).toHaveBeenCalledWith({ courseIds: ['course-b'], needsNudgeOnly: true });
  });

  it('refuses a course the caller does not teach', async () => {
    await expect(nudgeAllLearners(tutor, { courseId: 'course-z' })).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.recordLearnerNudge).not.toHaveBeenCalled();
  });
});

describe('upcoming exercise and reminders', () => {
  const status = { exerciseId: 'exercise-1', courseId: 'course-a', submitted: 3, enrolled: 5 };
  const pending = [{ profileId: 'learner-1' }, { profileId: 'learner-2' }];

  beforeEach(() => {
    mocks.getExerciseSubmissionStatus.mockResolvedValue(status);
    mocks.listStudentsWithoutSubmission.mockResolvedValue(pending);
  });

  it('returns the exercise status with the students who have not submitted', async () => {
    await expect(getUpcomingSubmission(tutor, 'exercise-1')).resolves.toEqual({ ...status, pending });
    expect(mocks.listStudentsWithoutSubmission).toHaveBeenCalledWith('course-a', 'exercise-1');
  });

  it('returns 404 for a missing exercise and 403 for one in a course the caller does not teach', async () => {
    mocks.getExerciseSubmissionStatus.mockResolvedValueOnce(null);
    await expect(getUpcomingSubmission(tutor, 'exercise-1')).rejects.toMatchObject({ statusCode: 404 });

    mocks.getExerciseSubmissionStatus.mockResolvedValueOnce({ ...status, courseId: 'course-z' });
    await expect(remindPendingLearners(tutor, 'exercise-1')).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.notifyExerciseReminder).not.toHaveBeenCalled();
  });

  it('reminds every pending student once per day and reports how many were reminded', async () => {
    mocks.notifyExerciseReminder.mockResolvedValue(2);

    await expect(remindPendingLearners(tutor, 'exercise-1')).resolves.toEqual({ sent: 2 });
    expect(mocks.notifyExerciseReminder).toHaveBeenCalledWith({
      organizationId: 'org-1',
      courseId: 'course-a',
      exerciseId: 'exercise-1',
      profileIds: ['learner-1', 'learner-2'],
      actorProfileId: 'tutor-1',
      day: new Date().toISOString().slice(0, 10)
    });
  });
});
