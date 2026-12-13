import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/jobs', () => ({
  QUEUE_NAMES: { notifications: 'notifications' },
  JOB_NAMES: { notifications: { notifyCourseExercise: 'notify-course-exercise' } },
  enqueueNotifyCourseExercise: vi.fn(),
  getQueueJobEnvelope: vi.fn(),
  getQueueJobMeta: vi.fn()
}));
vi.mock('@cio/db/queries/course', () => ({ getCourseById: vi.fn(), getCourseWithOrgData: vi.fn() }));
vi.mock('@cio/db/queries/exercise', () => ({ getExerciseById: vi.fn() }));

import { getQueueJobEnvelope, getQueueJobMeta } from '@cio/jobs';
import { getNotifyCourseExerciseStatusService } from '@api/services/course/notify-exercise';

const COURSE_ID = 'course-1';
const EXERCISE_ID = 'exercise-1';

describe('getNotifyCourseExerciseStatusService', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    ['a missing job', null],
    ['another course', { name: 'notify-course-exercise', data: { courseId: 'course-2', exerciseId: EXERCISE_ID } }],
    [
      'another exercise in the same course',
      { name: 'notify-course-exercise', data: { courseId: COURSE_ID, exerciseId: 'exercise-2' } }
    ],
    ['another job type', { name: 'notify-course-session-update', data: { courseId: COURSE_ID } }]
  ])('returns 404 for %s', async (_case, job) => {
    vi.mocked(getQueueJobMeta).mockResolvedValue(job);

    await expect(getNotifyCourseExerciseStatusService(COURSE_ID, EXERCISE_ID, 'job-1')).rejects.toMatchObject({
      statusCode: 404
    });
    expect(getQueueJobEnvelope).not.toHaveBeenCalled();
  });

  it("returns the envelope of this exercise's job", async () => {
    const envelope = { job: { id: 'job-1' }, events: [], nextPollMs: 0 };
    vi.mocked(getQueueJobMeta).mockResolvedValue({
      name: 'notify-course-exercise',
      data: { courseId: COURSE_ID, exerciseId: EXERCISE_ID }
    });
    vi.mocked(getQueueJobEnvelope).mockResolvedValue(envelope as never);

    await expect(getNotifyCourseExerciseStatusService(COURSE_ID, EXERCISE_ID, 'job-1', 3)).resolves.toBe(envelope);
  });
});
