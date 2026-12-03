import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

import { lessonCommentAuthorOrTeamMiddleware } from './lesson-comment-author-or-team';

const mocks = vi.hoisted(() => ({
  getLessonCommentById: vi.fn(),
  getLessonRowById: vi.fn(),
  getGroupMemberIdByCourseAndProfile: vi.fn(),
  isCourseTeamMemberOrOrgAdmin: vi.fn()
}));

vi.mock('@cio/db/queries/lesson', () => ({
  getLessonCommentById: (commentId: number) => mocks.getLessonCommentById(commentId),
  getLessonRowById: (lessonId: string) => mocks.getLessonRowById(lessonId)
}));

vi.mock('@cio/db/queries/group', () => ({
  getGroupMemberIdByCourseAndProfile: (courseId: string, profileId: string) =>
    mocks.getGroupMemberIdByCourseAndProfile(courseId, profileId),
  isCourseTeamMemberOrOrgAdmin: (courseId: string, profileId: string) =>
    mocks.isCourseTeamMemberOrOrgAdmin(courseId, profileId)
}));

const COURSE_A = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const COURSE_B = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';
const LESSON_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const AUTHOR_MEMBER_ID = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
const OTHER_MEMBER_ID = 'd1e2f3a4-b5c6-4d7e-8f9a-0b1c2d3e4f5a';
const PROFILE_ID = 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b';

function buildApp() {
  const setUser = async (c: Context, next: Next) => {
    c.set('user', { id: PROFILE_ID });
    await next();
  };
  const handler = (c: Context) => c.json({ success: true });

  return new Hono()
    .use(setUser)
    .put('/course/:courseId/lesson/comment/:commentId', lessonCommentAuthorOrTeamMiddleware('edit'), handler)
    .delete('/course/:courseId/lesson/comment/:commentId', lessonCommentAuthorOrTeamMiddleware('delete'), handler);
}

function request(method: 'PUT' | 'DELETE', commentId = '42') {
  return buildApp().request(`/course/${COURSE_A}/lesson/comment/${commentId}`, { method });
}

describe('lessonCommentAuthorOrTeamMiddleware', () => {
  beforeEach(() => {
    mocks.getLessonCommentById
      .mockReset()
      .mockResolvedValue({ id: 42, lessonId: LESSON_ID, groupmemberId: AUTHOR_MEMBER_ID });
    mocks.getLessonRowById.mockReset().mockResolvedValue({ id: LESSON_ID, courseId: COURSE_A });
    mocks.getGroupMemberIdByCourseAndProfile.mockReset().mockResolvedValue(OTHER_MEMBER_ID);
    mocks.isCourseTeamMemberOrOrgAdmin.mockReset().mockResolvedValue(false);
  });

  it('lets the author edit and delete their comment', async () => {
    mocks.getGroupMemberIdByCourseAndProfile.mockResolvedValue(AUTHOR_MEMBER_ID);

    expect((await request('PUT')).status).toBe(200);
    expect((await request('DELETE')).status).toBe(200);
  });

  it('refuses another member', async () => {
    const edit = await request('PUT');
    const remove = await request('DELETE');

    expect(edit.status).toBe(403);
    expect(remove.status).toBe(403);
    expect((await remove.json()).code).toBe(ErrorCodes.FORBIDDEN);
  });

  it('lets the course team delete but not edit someone else’s comment', async () => {
    mocks.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);

    expect((await request('PUT')).status).toBe(403);
    expect((await request('DELETE')).status).toBe(200);
  });

  it('answers 404 for a comment on another course’s lesson, even for its author', async () => {
    mocks.getLessonRowById.mockResolvedValue({ id: LESSON_ID, courseId: COURSE_B });
    mocks.getGroupMemberIdByCourseAndProfile.mockResolvedValue(AUTHOR_MEMBER_ID);
    mocks.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);

    const response = await request('DELETE');

    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe(ErrorCodes.COMMENT_NOT_FOUND);
  });

  it('answers 404 for a comment that does not exist', async () => {
    mocks.getLessonCommentById.mockResolvedValue(null);

    expect((await request('PUT')).status).toBe(404);
  });

  it('rejects a non-numeric comment id', async () => {
    expect((await request('PUT', 'abc')).status).toBe(400);
    expect(mocks.getLessonCommentById).not.toHaveBeenCalled();
  });
});
