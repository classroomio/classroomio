import {
  ZCommunityComment,
  ZCommunityCommentDelete,
  ZCommunityQuestion,
  ZCommunityQuestionUpdate,
  ZCommunityQuestions,
  ZGetCommunity,
  ZGetCommunityCommentQuestionId,
  ZNewCommunityQuestion,
  ZUpvotePost,
  ZUpvotePostParam
} from '@cio/utils/validation/community';
import {
  createComment,
  createQuestion,
  deleteComment,
  deleteCommentsByQuestionId,
  deleteQuestion,
  editQuestion,
  fetchCommunityQuestion,
  fetchCommunityQuestions,
  upvote
} from '@api/services/community';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { commentAuthorOrTeamMiddleware } from './middlewares/comment-author-or-team';
import { handleError } from '@api/utils/errors';
import { orgMemberMiddleware } from '@api/middlewares/org-member';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { questionAuthorOrTeamMiddleware } from './middlewares/question-author-or-team';
import { zValidator } from '@hono/zod-validator';

export const communityRouter = new Hono()
  .get('/', authMiddleware, orgMemberMiddleware, zValidator('query', ZCommunityQuestions), async (c) => {
    try {
      const { orgId } = c.req.valid('query');
      const user = c.get('user')!;
      const userRole = c.get('userRole');

      if (userRole === null) {
        return c.json(
          {
            success: false,
            error: 'Organization context not available',
            code: 'ORG_CONTEXT_MISSING'
          },
          500
        );
      }

      const result = await fetchCommunityQuestions(orgId, user.id, userRole);

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load community posts');
    }
  })
  .get('/:slug', authMiddleware, orgMemberMiddleware, zValidator('param', ZCommunityQuestion), async (c) => {
    try {
      const viewer = { orgId: c.get('orgId')!, profileId: c.get('user')!.id };
      const { slug } = c.req.valid('param');

      const result = await fetchCommunityQuestion(slug, viewer);

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load community post');
    }
  })
  .post('/', authMiddleware, orgMemberMiddleware, zValidator('json', ZNewCommunityQuestion), async (c) => {
    try {
      const viewer = { orgId: c.get('orgId')!, profileId: c.get('user')!.id };
      const question = c.req.valid('json');

      const result = await createQuestion(question, viewer);

      return c.json({ success: true, data: result }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create community post');
    }
  })
  .put(
    '/:id',
    authMiddleware,
    questionAuthorOrTeamMiddleware,
    zValidator('param', ZGetCommunity),
    zValidator('json', ZCommunityQuestionUpdate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { id } = c.req.valid('param');
        const { title, body, courseId } = c.req.valid('json');

        const result = await editQuestion({ id, title, body, courseId }, user.id);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update community post');
      }
    }
  )
  .delete('/:id', authMiddleware, questionAuthorOrTeamMiddleware, zValidator('param', ZGetCommunity), async (c) => {
    try {
      const { id } = c.req.valid('param');

      const result = await deleteQuestion({ id });

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to delete community post');
    }
  })

  .post(
    '/:id/comment',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZGetCommunity),
    zValidator('json', ZCommunityComment),
    async (c) => {
      try {
        const viewer = { orgId: c.get('orgId')!, profileId: c.get('user')!.id };
        const { id } = c.req.valid('param');
        const { body } = c.req.valid('json');

        const result = await createComment(id, body, viewer);

        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to submit comment');
      }
    }
  )
  .post(
    '/:id/upvote',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZUpvotePostParam),
    zValidator('json', ZUpvotePost),
    async (c) => {
      try {
        const viewer = { orgId: c.get('orgId')!, profileId: c.get('user')!.id };
        const { id } = c.req.valid('param');
        const { isQuestion } = c.req.valid('json');

        const result = await upvote({ id, isQuestion }, viewer);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to upvote post');
      }
    }
  )
  .delete(
    '/:id/comment',
    authMiddleware,
    commentAuthorOrTeamMiddleware,
    zValidator('param', ZCommunityCommentDelete),
    async (c) => {
      const { id } = c.req.valid('param');
      const result = await deleteComment({ id });
      return c.json({ success: true, data: result }, 200);
    }
  )
  .delete(
    '/:questionId/comments',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZGetCommunityCommentQuestionId),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { questionId } = c.req.valid('param');
        const result = await deleteCommentsByQuestionId({ orgId, questionId });

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete comments');
      }
    }
  );
