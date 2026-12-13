import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertEnrolledStudentCourseAccess: vi.fn(),
  listLessons: vi.fn(),
  hideLessonRecordingsFromLearners: vi.fn()
}));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
    c.set('user', { id: 'profile-1' });
    await next();
  }
}));

vi.mock('@api/middlewares/course-member', () => ({
  courseMemberMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/middlewares/lesson-in-course', () => ({
  lessonInCourseMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/middlewares/course-team-member', () => ({
  courseTeamMemberMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/services/course/access', () => ({
  assertEnrolledStudentContentAccess: vi.fn(),
  assertEnrolledStudentCourseAccess: mocks.assertEnrolledStudentCourseAccess
}));

vi.mock('@api/services/lesson', () => ({
  listLessons: mocks.listLessons,
  hideLessonRecordingsFromLearners: mocks.hideLessonRecordingsFromLearners
}));

vi.mock('@api/services/course/progress-completion', () => ({
  recordCourseCompletionFromProgress: vi.fn()
}));

vi.mock('@api/services/learning-path', () => ({
  syncCourseProgressInLearningPaths: vi.fn()
}));

vi.mock('@api/services/course/notify-session', () => ({
  notifyCourseSessionUpdateService: vi.fn()
}));

vi.mock('@api/utils/lesson', () => ({
  generateLessonPdf: vi.fn()
}));

vi.mock('@cio/core/services/course/course', () => ({
  ensureCourseGroupMemberId: vi.fn()
}));

vi.mock('@api/routes/course/lesson-language', async () => {
  const { Hono } = await import('@api/utils/hono');

  return { lessonLanguageRouter: new Hono() };
});

import { Hono } from '@api/utils/hono';
import { lessonRouter } from './lesson';

const app = new Hono().route('/:courseId/lesson', lessonRouter);

describe('GET /course/:courseId/lesson', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertEnrolledStudentCourseAccess.mockResolvedValue(undefined);
    mocks.listLessons.mockResolvedValue([]);
    mocks.hideLessonRecordingsFromLearners.mockImplementation(async (_courseId, _userId, lessons) => lessons);
  });

  it('lists the lessons of the authorized path course, ignoring a courseId query parameter', async () => {
    const response = await app.request('/authorized-course/lesson?courseId=other-tenant-course');

    expect(response.status).toBe(200);
    expect(mocks.assertEnrolledStudentCourseAccess).toHaveBeenCalledWith({
      courseId: 'authorized-course',
      profileId: 'profile-1'
    });
    expect(mocks.listLessons).toHaveBeenCalledWith('authorized-course', undefined);
    expect(mocks.listLessons).not.toHaveBeenCalledWith('other-tenant-course', expect.anything());
  });

  it('keeps the section filter scoped to the path course', async () => {
    const response = await app.request('/authorized-course/lesson?sectionId=section-1');

    expect(response.status).toBe(200);
    expect(mocks.listLessons).toHaveBeenCalledWith('authorized-course', 'section-1');
  });
});
