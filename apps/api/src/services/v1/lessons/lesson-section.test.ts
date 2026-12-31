import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createLesson: vi.fn(),
  getCourseOrganizationId: vi.fn(),
  assertSectionInCourse: vi.fn()
}));

vi.mock('@cio/core/services/lesson/lesson', () => ({
  createLesson: mocks.createLesson,
  updateLessonService: vi.fn()
}));
vi.mock('@cio/db/queries/assets', () => ({ createAssetUsage: vi.fn(), deleteAssetUsagesByTargetSlots: vi.fn() }));
vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/lesson', () => ({ getLessonById: vi.fn() }));
vi.mock('@cio/db/queries/tag', () => ({ getCourseOrganizationId: mocks.getCourseOrganizationId }));
vi.mock('@api/services/v1/shared', () => ({
  assertAutomationActor: vi.fn(),
  assertSectionInCourse: mocks.assertSectionInCourse
}));
vi.mock('./videos', () => ({ resolveLessonVideos: vi.fn() }));

import { AppError } from '@api/utils/errors';
import { createPublicApiLessonService } from './lesson';

const params = { courseId: 'course-1' };

describe('createPublicApiLessonService section ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseOrganizationId.mockResolvedValue('org-1');
    mocks.assertSectionInCourse.mockResolvedValue({ id: 'section-1' });
    mocks.createLesson.mockResolvedValue({ id: 'lesson-1', createdVia: 'public_api' });
  });

  it('rejects a section that belongs to another course and creates nothing', async () => {
    mocks.assertSectionInCourse.mockRejectedValue(
      new AppError('Course section not found', 'COURSE_SECTION_NOT_FOUND', 404)
    );

    await expect(
      createPublicApiLessonService('org-1', 'actor-1', params, {
        title: 'x',
        order: 1,
        sectionId: 'foreign-section'
      } as never)
    ).rejects.toMatchObject({ statusCode: 404 });

    expect(mocks.assertSectionInCourse).toHaveBeenCalledWith('course-1', 'foreign-section');
    expect(mocks.createLesson).not.toHaveBeenCalled();
  });

  it('creates the lesson when the section belongs to the course', async () => {
    await createPublicApiLessonService('org-1', 'actor-1', params, {
      title: 'x',
      order: 1,
      sectionId: 'section-1'
    } as never);

    expect(mocks.createLesson).toHaveBeenCalledTimes(1);
  });

  it('skips the section check when no section is given', async () => {
    await createPublicApiLessonService('org-1', 'actor-1', params, { title: 'x', order: 1 } as never);

    expect(mocks.assertSectionInCourse).not.toHaveBeenCalled();
  });

  it('leaves the order out so the lesson is added last', async () => {
    await createPublicApiLessonService('org-1', 'actor-1', params, { title: 'x' } as never);

    expect(mocks.createLesson.mock.calls[0][1].order).toBeUndefined();
  });
});
