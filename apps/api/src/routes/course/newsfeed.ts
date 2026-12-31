import {
  ZNewsfeedCommentCreate,
  ZNewsfeedCommentGetParam,
  ZNewsfeedCommentUpdate,
  ZNewsfeedCommentThreadQuery,
  ZNewsfeedCreate,
  ZNewsfeedGetParam,
  ZNewsfeedListQuery,
  ZNewsfeedReactionUpdate,
  ZNewsfeedUpdate
} from '@cio/utils/validation/newsfeed';
import {
  assertStudentSeesNewsfeedCommentCourse,
  createNewsfeedCommentService,
  createNewsfeedService,
  deleteNewsfeedCommentService,
  deleteNewsfeedService,
  getNewsfeedCommentThreadService,
  getNewsfeedItem,
  listNewsfeedPaginated,
  updateNewsfeedCommentService,
  updateNewsfeedReactionService,
  updateNewsfeedService
} from '@api/services/newsfeed';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { ensureCourseGroupMemberId } from '@cio/core/services/course/course';
import { assertEnrolledStudentCourseAccess } from '@api/services/course/access';
import { handleError } from '@api/utils/errors';
import { newsfeedCommentAuthorOnlyMiddleware } from '@api/middlewares/newsfeed-comment-author-only';
import { newsfeedCommentAuthorOrTeamMiddleware } from '@api/middlewares/newsfeed-comment-author-or-team';
import { invalidIdParamHook } from '@api/utils/id-validation';
import { zValidator } from '@hono/zod-validator';

export const newsfeedRouter = new Hono()
  // Newsfeed CRUD routes
  .get('/', authMiddleware, courseMemberMiddleware, zValidator('query', ZNewsfeedListQuery), async (c) => {
    try {
      const user = c.get('user')!;
      const courseId = c.req.param('courseId')!;
      const { cursor, limit = 10 } = c.req.valid('query');

      await assertEnrolledStudentCourseAccess({ courseId, profileId: user.id });

      const result = await listNewsfeedPaginated(courseId, { cursor, limit });

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list newsfeed');
    }
  })
  .get(
    '/:feedId',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZNewsfeedGetParam, invalidIdParamHook),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { feedId } = c.req.valid('param');

        await assertEnrolledStudentCourseAccess({ courseId, profileId: user.id });

        const feed = await getNewsfeedItem(courseId, feedId);

        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch newsfeed item');
      }
    }
  )
  .post('/', authMiddleware, courseTeamMemberMiddleware, zValidator('json', ZNewsfeedCreate), async (c) => {
    try {
      const user = c.get('user')!;
      const courseId = c.req.param('courseId')!;
      const data = c.req.valid('json');

      const groupMemberId = await ensureCourseGroupMemberId(courseId, user.id);
      if (!groupMemberId) {
        return c.json({ success: false, error: 'User is not a member of this course' }, 403);
      }

      const feed = await createNewsfeedService(courseId, groupMemberId, data);

      return c.json({ success: true, data: feed }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create newsfeed');
    }
  })
  .put(
    '/:feedId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZNewsfeedGetParam, invalidIdParamHook),
    zValidator('json', ZNewsfeedUpdate),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { feedId } = c.req.valid('param');
        const data = c.req.valid('json');

        const feed = await updateNewsfeedService(courseId, feedId, data);

        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update newsfeed');
      }
    }
  )
  .put(
    '/:feedId/react',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZNewsfeedGetParam, invalidIdParamHook),
    zValidator('json', ZNewsfeedReactionUpdate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { feedId } = c.req.valid('param');
        const { reaction } = c.req.valid('json');

        await assertEnrolledStudentCourseAccess({ courseId, profileId: user.id });

        const feed = await updateNewsfeedReactionService(courseId, feedId, reaction);

        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update newsfeed reaction');
      }
    }
  )
  .delete(
    '/:feedId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZNewsfeedGetParam, invalidIdParamHook),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { feedId } = c.req.valid('param');
        const feed = await deleteNewsfeedService(courseId, feedId);

        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete newsfeed');
      }
    }
  )
  // Newsfeed Comment routes
  .get(
    '/:feedId/comments',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZNewsfeedGetParam, invalidIdParamHook),
    zValidator('query', ZNewsfeedCommentThreadQuery),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { feedId } = c.req.valid('param');
        const { rootId, cursor, childCursor, limit = 5, childLimit = 3, maxDepth = 3 } = c.req.valid('query');

        await assertEnrolledStudentCourseAccess({ courseId, profileId: user.id });

        const result = await getNewsfeedCommentThreadService(courseId, feedId, {
          rootId,
          cursor,
          childCursor,
          rootLimit: limit,
          childLimit,
          maxDepth
        });

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch newsfeed comments');
      }
    }
  )
  .post(
    '/:feedId/comment',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZNewsfeedGetParam, invalidIdParamHook),
    zValidator('json', ZNewsfeedCommentCreate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { feedId } = c.req.valid('param');
        const { content, parentId } = c.req.valid('json');

        await assertEnrolledStudentCourseAccess({ courseId, profileId: user.id });

        const groupMemberId = await ensureCourseGroupMemberId(courseId, user.id);
        if (!groupMemberId) {
          return c.json({ success: false, error: 'User is not a member of this course' }, 403);
        }

        const comment = await createNewsfeedCommentService(courseId, feedId, groupMemberId, content, parentId);

        return c.json({ success: true, data: comment }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create newsfeed comment');
      }
    }
  )
  .put(
    '/comment/:commentId',
    authMiddleware,
    newsfeedCommentAuthorOnlyMiddleware,
    zValidator('param', ZNewsfeedCommentGetParam, invalidIdParamHook),
    zValidator('json', ZNewsfeedCommentUpdate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { commentId } = c.req.valid('param');
        const { content } = c.req.valid('json');

        await assertStudentSeesNewsfeedCommentCourse(Number(commentId), user.id);

        const updated = await updateNewsfeedCommentService(Number(commentId), content);

        return c.json({ success: true, data: updated }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update newsfeed comment');
      }
    }
  )
  .delete(
    '/comment/:commentId',
    authMiddleware,
    newsfeedCommentAuthorOrTeamMiddleware,
    zValidator('param', ZNewsfeedCommentGetParam, invalidIdParamHook),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { commentId } = c.req.valid('param');

        await assertStudentSeesNewsfeedCommentCourse(Number(commentId), user.id);

        const comment = await deleteNewsfeedCommentService(Number(commentId));

        return c.json({ success: true, data: comment }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete newsfeed comment');
      }
    }
  );
