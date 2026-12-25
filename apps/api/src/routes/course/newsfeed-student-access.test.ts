import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertEnrolledStudentCourseAccess: vi.fn(),
  assertStudentSeesNewsfeedCommentCourse: vi.fn(),
  ensureCourseGroupMemberId: vi.fn(),
  listNewsfeedPaginated: vi.fn(),
  getNewsfeedItem: vi.fn(),
  updateNewsfeedReactionService: vi.fn(),
  getNewsfeedCommentThreadService: vi.fn(),
  createNewsfeedCommentService: vi.fn(),
  updateNewsfeedCommentService: vi.fn(),
  deleteNewsfeedCommentService: vi.fn()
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

vi.mock('@api/middlewares/newsfeed-comment-author-only', () => ({
  newsfeedCommentAuthorOnlyMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/middlewares/newsfeed-comment-author-or-team', () => ({
  newsfeedCommentAuthorOrTeamMiddleware: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/services/course/access', () => ({
  assertEnrolledStudentCourseAccess: mocks.assertEnrolledStudentCourseAccess
}));

vi.mock('@cio/core/services/course/course', () => ({
  ensureCourseGroupMemberId: mocks.ensureCourseGroupMemberId
}));

vi.mock('@api/services/newsfeed', () => ({
  assertStudentSeesNewsfeedCommentCourse: mocks.assertStudentSeesNewsfeedCommentCourse,
  createNewsfeedCommentService: mocks.createNewsfeedCommentService,
  createNewsfeedService: vi.fn(),
  deleteNewsfeedCommentService: mocks.deleteNewsfeedCommentService,
  deleteNewsfeedService: vi.fn(),
  getNewsfeedCommentThreadService: mocks.getNewsfeedCommentThreadService,
  getNewsfeedItem: mocks.getNewsfeedItem,
  listNewsfeedPaginated: mocks.listNewsfeedPaginated,
  updateNewsfeedCommentService: mocks.updateNewsfeedCommentService,
  updateNewsfeedReactionService: mocks.updateNewsfeedReactionService,
  updateNewsfeedService: vi.fn()
}));

import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { newsfeedRouter } from './newsfeed';

const app = new Hono().route('/:courseId/newsfeed', newsfeedRouter);

const notFound = () => new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

function jsonRequest(method: string, body: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const FEED_ID = '22222222-2222-4222-8222-222222222222';

const courseRequests = [
  { name: 'GET /', path: '/course-1/newsfeed', init: { method: 'GET' } },
  { name: 'GET /:feedId', path: `/course-1/newsfeed/${FEED_ID}`, init: { method: 'GET' } },
  {
    name: 'PUT /:feedId/react',
    path: `/course-1/newsfeed/${FEED_ID}/react`,
    init: jsonRequest('PUT', { reaction: { clap: ['profile-1'], smile: [], thumbsup: [], thumbsdown: [] } })
  },
  { name: 'GET /:feedId/comments', path: `/course-1/newsfeed/${FEED_ID}/comments`, init: { method: 'GET' } },
  {
    name: 'POST /:feedId/comment',
    path: `/course-1/newsfeed/${FEED_ID}/comment`,
    init: jsonRequest('POST', { courseNewsfeedId: FEED_ID, content: 'Hello' })
  }
];

const commentRequests = [
  {
    name: 'PUT /comment/:commentId',
    path: '/course-1/newsfeed/comment/7',
    init: jsonRequest('PUT', { content: 'Edit' })
  },
  { name: 'DELETE /comment/:commentId', path: '/course-1/newsfeed/comment/7', init: { method: 'DELETE' } }
];

const newsfeedServices = [
  mocks.listNewsfeedPaginated,
  mocks.getNewsfeedItem,
  mocks.updateNewsfeedReactionService,
  mocks.getNewsfeedCommentThreadService,
  mocks.createNewsfeedCommentService,
  mocks.updateNewsfeedCommentService,
  mocks.deleteNewsfeedCommentService
];

describe('course newsfeed routes for a student the course does not open to', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertEnrolledStudentCourseAccess.mockResolvedValue(undefined);
    mocks.assertStudentSeesNewsfeedCommentCourse.mockResolvedValue(undefined);
    mocks.ensureCourseGroupMemberId.mockResolvedValue('member-1');
    for (const service of newsfeedServices) {
      service.mockResolvedValue({ id: 'feed-1' });
    }
  });

  it.each(courseRequests)('$name returns 404 and reads nothing', async ({ path, init }) => {
    mocks.assertEnrolledStudentCourseAccess.mockRejectedValue(notFound());

    const response = await app.request(path, init);

    expect(response.status).toBe(404);
    expect(mocks.assertEnrolledStudentCourseAccess).toHaveBeenCalledWith({
      courseId: 'course-1',
      profileId: 'profile-1'
    });
    for (const service of newsfeedServices) {
      expect(service).not.toHaveBeenCalled();
    }
  });

  it.each(courseRequests)('$name serves a member the course opens to', async ({ path, init }) => {
    const response = await app.request(path, init);

    expect(response.status).toBeLessThan(300);
  });

  it.each(commentRequests)("$name checks the comment's own course and returns 404", async ({ path, init }) => {
    mocks.assertStudentSeesNewsfeedCommentCourse.mockRejectedValue(notFound());

    const response = await app.request(path, init);

    expect(response.status).toBe(404);
    expect(mocks.assertStudentSeesNewsfeedCommentCourse).toHaveBeenCalledWith(7, 'profile-1');
    expect(mocks.updateNewsfeedCommentService).not.toHaveBeenCalled();
    expect(mocks.deleteNewsfeedCommentService).not.toHaveBeenCalled();
  });

  it.each(commentRequests)('$name lets the author act while the course opens to them', async ({ path, init }) => {
    const response = await app.request(path, init);

    expect(response.status).toBe(200);
  });
});
