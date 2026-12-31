import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertEnrolledStudentContentAccess: vi.fn(),
  getLessonLanguage: vi.fn(),
  listLessonLanguages: vi.fn()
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

vi.mock('@api/middlewares/course-team-member', () => ({
  courseTeamMemberMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/middlewares/lesson-in-course', () => ({
  lessonInCourseMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/services/course/access', () => ({
  assertEnrolledStudentContentAccess: mocks.assertEnrolledStudentContentAccess
}));

vi.mock('@cio/core/services/lesson-language', () => ({
  getLessonLanguage: mocks.getLessonLanguage,
  listLessonLanguages: mocks.listLessonLanguages,
  updateLessonLanguageService: vi.fn(),
  upsertLessonLanguageService: vi.fn()
}));

import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { ContentType } from '@cio/utils/constants';
import { lessonLanguageRouter } from './lesson-language';

const courseId = '11111111-1111-4111-8111-111111111111';
const lessonId = '22222222-2222-4222-8222-222222222222';
const app = new Hono().route('/:courseId/lesson/:lessonId/language', lessonLanguageRouter);
const basePath = `/${courseId}/lesson/${lessonId}/language`;

const contentAccess = {
  courseId,
  profileId: 'profile-1',
  contentId: lessonId,
  type: ContentType.Lesson
};

const languageRequests = [
  { name: 'GET /', path: basePath, serviceMock: mocks.listLessonLanguages },
  { name: 'GET /:locale', path: `${basePath}/en`, serviceMock: mocks.getLessonLanguage }
];

describe('lesson language routes refuse students who cannot open the lesson', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listLessonLanguages.mockResolvedValue([{ locale: 'en', content: 'Notes' }]);
    mocks.getLessonLanguage.mockResolvedValue({ locale: 'en', content: 'Notes' });
  });

  it.each(languageRequests)('$name returns 404 without reading content when access is refused', async (request) => {
    mocks.assertEnrolledStudentContentAccess.mockRejectedValue(
      new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404)
    );

    const response = await app.request(request.path);

    expect(response.status).toBe(404);
    expect(mocks.assertEnrolledStudentContentAccess).toHaveBeenCalledWith(contentAccess);
    expect(request.serviceMock).not.toHaveBeenCalled();
  });

  it.each(languageRequests)('$name returns the content when access is allowed', async (request) => {
    mocks.assertEnrolledStudentContentAccess.mockResolvedValue(undefined);

    const response = await app.request(request.path);

    expect(response.status).toBe(200);
    expect(mocks.assertEnrolledStudentContentAccess).toHaveBeenCalledWith(contentAccess);
    expect(request.serviceMock).toHaveBeenCalled();
  });
});
