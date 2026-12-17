import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertEnrolledStudentCourseAccess: vi.fn(),
  ensureCourseGroupMemberId: vi.fn(),
  getLessonCommentsPaginated: vi.fn(),
  createLessonCommentService: vi.fn(),
  updateLessonCommentService: vi.fn(),
  deleteLessonCommentService: vi.fn()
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

vi.mock('@api/middlewares/lesson-comment-author-or-team', () => ({
  lessonCommentAuthorOrTeamMiddleware: () => async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/services/course/access', () => ({
  assertEnrolledStudentContentAccess: vi.fn(),
  assertEnrolledStudentCourseAccess: mocks.assertEnrolledStudentCourseAccess
}));

vi.mock('@api/services/lesson', () => ({
  getLessonCommentsPaginated: mocks.getLessonCommentsPaginated,
  createLessonCommentService: mocks.createLessonCommentService,
  updateLessonCommentService: mocks.updateLessonCommentService,
  deleteLessonCommentService: mocks.deleteLessonCommentService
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
  ensureCourseGroupMemberId: mocks.ensureCourseGroupMemberId
}));

vi.mock('@api/routes/course/lesson-language', async () => {
  const { Hono } = await import('@api/utils/hono');

  return { lessonLanguageRouter: new Hono() };
});

import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { lessonRouter } from './lesson';

const app = new Hono().route('/:courseId/lesson', lessonRouter);

const courseAccess = { courseId: 'course-1', profileId: 'profile-1' };

function jsonRequest(method: string, body: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const LESSON_ID = '11111111-1111-4111-8111-111111111111';

const commentRequests = [
  { name: 'GET /:lessonId/comment', path: `/course-1/lesson/${LESSON_ID}/comment`, init: { method: 'GET' } },
  {
    name: 'POST /:lessonId/comment',
    path: `/course-1/lesson/${LESSON_ID}/comment`,
    init: jsonRequest('POST', { lessonId: LESSON_ID, comment: 'Hello' })
  },
  {
    name: 'PUT /comment/:commentId',
    path: '/course-1/lesson/comment/7',
    init: jsonRequest('PUT', { comment: 'Edit' })
  },
  { name: 'DELETE /comment/:commentId', path: '/course-1/lesson/comment/7', init: { method: 'DELETE' } }
];

const commentServices = [
  mocks.getLessonCommentsPaginated,
  mocks.createLessonCommentService,
  mocks.updateLessonCommentService,
  mocks.deleteLessonCommentService
];

describe('lesson comment routes for a student the course does not open to', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertEnrolledStudentCourseAccess.mockResolvedValue(undefined);
    mocks.ensureCourseGroupMemberId.mockResolvedValue('member-1');
    mocks.getLessonCommentsPaginated.mockResolvedValue({ items: [], nextCursor: null });
    mocks.createLessonCommentService.mockResolvedValue({ id: 7 });
    mocks.updateLessonCommentService.mockResolvedValue({ id: 7 });
    mocks.deleteLessonCommentService.mockResolvedValue({ id: 7 });
  });

  it.each(commentRequests)('$name returns 404 and leaves the comments untouched', async ({ path, init }) => {
    mocks.assertEnrolledStudentCourseAccess.mockRejectedValue(
      new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404)
    );

    const response = await app.request(path, init);

    expect(response.status).toBe(404);
    expect(mocks.assertEnrolledStudentCourseAccess).toHaveBeenCalledWith(courseAccess);
    for (const service of commentServices) {
      expect(service).not.toHaveBeenCalled();
    }
  });

  it.each(commentRequests)('$name serves a member the course opens to', async ({ path, init }) => {
    const response = await app.request(path, init);

    expect(response.status).toBeLessThan(300);
    expect(mocks.assertEnrolledStudentCourseAccess).toHaveBeenCalledWith(courseAccess);
  });
});
