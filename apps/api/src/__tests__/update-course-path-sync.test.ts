import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCourseById: vi.fn(),
  updateCourseQuery: vi.fn(),
  scheduleCoursePathsProgressSync: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: async (run: (tx: unknown) => unknown) => run({ __tx: true }) }
}));

vi.mock('@cio/db/queries/course', () => ({
  getCourseById: mocks.getCourseById,
  updateCourse: mocks.updateCourseQuery
}));

vi.mock('@cio/db/queries/block', () => ({
  sealLatestLessonRevisionsForCourse: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('@cio/core/services/block/block-version', () => ({
  sealBlockVersionsOnPublish: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('@cio/core/services/learning-path/progress-sync-jobs', () => ({
  scheduleCoursePathsProgressSync: mocks.scheduleCoursePathsProgressSync
}));

import { db } from '@cio/db/drizzle';
import { updateCourse } from '@cio/core/services/course/course';

const draftCourse = { id: 'course-1', format: 'standard', type: 'SELF_PACED', isPublished: false, cost: 0 };

describe('updateCourse learning-path sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseById.mockResolvedValue([draftCourse]);
    mocks.updateCourseQuery.mockResolvedValue({ ...draftCourse, isPublished: true });
  });

  it('schedules the sync of the paths holding a course it publishes', async () => {
    const result = await updateCourse('course-1', { isPublished: true });

    expect(result.publishChange).toBe('published');
    expect(mocks.scheduleCoursePathsProgressSync).toHaveBeenCalledWith('course-1');
  });

  it('leaves the sync to the caller when asked to defer it', async () => {
    const result = await updateCourse('course-1', { isPublished: true }, db, { deferPathSync: true });

    expect(result.publishChange).toBe('published');
    expect(mocks.scheduleCoursePathsProgressSync).not.toHaveBeenCalled();
  });
});
