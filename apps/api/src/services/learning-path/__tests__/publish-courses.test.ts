import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  listLearningPathCourses: vi.fn(),
  isCourseTeamMemberOrOrgAdmin: vi.fn(),
  ensureCourseSlug: vi.fn(),
  updateCourse: vi.fn(),
  captureCoursePublished: vi.fn(),
  emitCoursePublishWebhookEvent: vi.fn(),
  scheduleCoursePathsProgressSync: vi.fn(),
  db: { id: 'db' }
}));

vi.mock('@cio/db/drizzle', () => ({ db: mocks.db }));

vi.mock('@cio/core/services/learning-path/progress-sync-jobs', () => ({
  scheduleCoursePathsProgressSync: mocks.scheduleCoursePathsProgressSync
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  listLearningPathCourses: mocks.listLearningPathCourses
}));

vi.mock('@cio/db/queries/group', () => ({
  isCourseTeamMemberOrOrgAdmin: mocks.isCourseTeamMemberOrOrgAdmin
}));

vi.mock('@cio/core/services/course/landing-page', () => ({
  ensureCourseSlug: mocks.ensureCourseSlug
}));

vi.mock('@cio/core/services/course/course', () => ({
  updateCourse: mocks.updateCourse,
  captureCoursePublished: mocks.captureCoursePublished
}));

vi.mock('@cio/core/services/webhook/emit', () => ({
  emitCoursePublishWebhookEvent: mocks.emitCoursePublishWebhookEvent
}));

import { publishPathCourses } from '../publish-courses';

function pathCourse(courseId: string, isPublished: boolean) {
  return { id: `link-${courseId}`, courseId, title: `Course ${courseId}`, isPublished };
}

describe('publishPathCourses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);
    mocks.ensureCourseSlug.mockImplementation(async (courseId: string) => `slug-${courseId}`);
    mocks.updateCourse.mockImplementation(async (courseId: string) => ({
      course: { id: courseId, isPublished: true, type: 'SELF_PACED', cost: 0 },
      publishedNow: true,
      publishChange: 'published'
    }));
    mocks.emitCoursePublishWebhookEvent.mockResolvedValue(undefined);
  });

  it('publishes only the unpublished courses, with a slug, and reports each publish', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', false), pathCourse('c2', true)]);

    const published = await publishPathCourses('path-1', 'user-1', 'dashboard');

    expect(published).toEqual(['c1']);
    expect(mocks.updateCourse).toHaveBeenCalledTimes(1);
    expect(mocks.updateCourse).toHaveBeenCalledWith('c1', { slug: 'slug-c1', isPublished: true }, mocks.db, {
      deferPathSync: true
    });
    expect(mocks.captureCoursePublished).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1' }),
      'user-1',
      'dashboard'
    );
    expect(mocks.emitCoursePublishWebhookEvent).toHaveBeenCalledWith('c1', 'published', 'user-1');
  });

  it('schedules the path syncs once, after every course has been published', async () => {
    const order: string[] = [];
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', false), pathCourse('c2', false)]);
    mocks.updateCourse.mockImplementation(async (courseId: string) => {
      order.push(`publish ${courseId}`);

      return { course: { id: courseId }, publishedNow: true, publishChange: 'published' };
    });
    mocks.scheduleCoursePathsProgressSync.mockImplementation((courseId: string) => order.push(`sync ${courseId}`));

    await publishPathCourses('path-1', 'user-1', 'dashboard');

    expect(order).toEqual(['publish c1', 'publish c2', 'sync c1', 'sync c2']);
  });

  it('skips courses the caller does not teach or administer', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', false), pathCourse('c2', false)]);
    mocks.isCourseTeamMemberOrOrgAdmin.mockImplementation(async (courseId: string) => courseId === 'c2');

    const published = await publishPathCourses('path-1', 'tutor-1', 'dashboard');

    expect(published).toEqual(['c2']);
    expect(mocks.isCourseTeamMemberOrOrgAdmin).toHaveBeenCalledWith('c1', 'tutor-1');
    expect(mocks.updateCourse).not.toHaveBeenCalledWith('c1', expect.anything());
  });

  it('leaves a course that cannot go live unpublished and keeps publishing the rest', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', false), pathCourse('c2', false)]);
    mocks.updateCourse.mockImplementationOnce(async () => {
      throw new AppError('Paid courses require a payment link', ErrorCodes.VALIDATION_ERROR, 400);
    });

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const published = await publishPathCourses('path-1', 'user-1', 'mcp');

    expect(published).toEqual(['c2']);
    expect(mocks.emitCoursePublishWebhookEvent).toHaveBeenCalledTimes(1);
    expect(mocks.emitCoursePublishWebhookEvent).toHaveBeenCalledWith('c2', 'published', 'user-1');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('logs an internal publish failure with the course id', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', false), pathCourse('c2', false)]);
    mocks.updateCourse.mockImplementationOnce(async () => {
      throw new AppError('connection reset', ErrorCodes.INTERNAL_ERROR, 500);
    });

    const published = await publishPathCourses('path-1', 'user-1', 'dashboard');

    expect(published).toEqual(['c2']);
    expect(consoleError).toHaveBeenCalledWith('publishPathCourse error:', expect.objectContaining({ courseId: 'c1' }));
  });

  it('returns no courses instead of throwing when the path courses cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.listLearningPathCourses.mockRejectedValue(new Error('db down'));

    await expect(publishPathCourses('path-1', 'user-1', 'dashboard')).resolves.toEqual([]);
    expect(mocks.updateCourse).not.toHaveBeenCalled();
  });

  it('skips a course whose permission check fails and keeps publishing the rest', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', false), pathCourse('c2', false)]);
    mocks.isCourseTeamMemberOrOrgAdmin.mockRejectedValueOnce(new Error('db down'));

    await expect(publishPathCourses('path-1', 'user-1', 'dashboard')).resolves.toEqual(['c2']);
  });

  it('does nothing when every course is already published', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([pathCourse('c1', true)]);

    const published = await publishPathCourses('path-1', 'user-1', 'dashboard');

    expect(published).toEqual([]);
    expect(mocks.isCourseTeamMemberOrOrgAdmin).not.toHaveBeenCalled();
    expect(mocks.updateCourse).not.toHaveBeenCalled();
    expect(mocks.scheduleCoursePathsProgressSync).not.toHaveBeenCalled();
  });
});
