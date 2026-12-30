import {
  ZLessonVideoFollowUpAddBody,
  ZLessonVideoFollowUpParam,
  ZLessonVideoQuestionParam,
  ZLessonVideoQuestionSettingBody
} from '@cio/utils/validation/lesson-video';
import { zValidator } from '@hono/zod-validator';

import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { digDeeperMiddleware } from '@api/middlewares/dig-deeper';
import { handleLessonVideoError } from '@api/services/lesson-video/http';
import {
  getCourseLessonVideoQuestions,
  placeLessonVideoFollowUp,
  reviewLessonVideoFollowUp,
  switchLessonVideoQuestions
} from '@api/services/lesson-video/questions';
import { Hono } from '@api/utils/hono';

/**
 * The course team's side of students' questions about lesson videos: the switch, what was asked without
 * who asked it, and the follow-ups shown to everyone. Mounted at /course/:courseId/dig-deeper.
 */
export const courseDigDeeperRouter = new Hono()
  .use('*', digDeeperMiddleware)
  .get('/', authMiddleware, courseTeamMemberMiddleware, async (c) => {
    try {
      const data = await getCourseLessonVideoQuestions(c.req.param('courseId')!);

      return c.json({ success: true as const, data }, 200);
    } catch (error) {
      return handleLessonVideoError(c, error, 'Failed to read what students asked');
    }
  })
  .put(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('json', ZLessonVideoQuestionSettingBody),
    async (c) => {
      try {
        const { enabled } = c.req.valid('json');
        const data = await switchLessonVideoQuestions(c.req.param('courseId')!, enabled);

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to save the setting');
      }
    }
  )
  .post(
    '/questions/:questionId/review',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZLessonVideoQuestionParam),
    async (c) => {
      try {
        const { questionId } = c.req.valid('param');
        const data = await reviewLessonVideoFollowUp({ courseId: c.req.param('courseId')!, questionId });

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to open the follow-up');
      }
    }
  )
  .put(
    '/follow-ups/:followUpId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZLessonVideoFollowUpParam),
    zValidator('json', ZLessonVideoFollowUpAddBody),
    async (c) => {
      try {
        const { followUpId } = c.req.valid('param');
        const { title } = c.req.valid('json');
        const added = { title, profileId: c.get('user')!.id };
        const data = await placeLessonVideoFollowUp({ courseId: c.req.param('courseId')!, followUpId, added });

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to add the follow-up to the lesson');
      }
    }
  )
  .delete(
    '/follow-ups/:followUpId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZLessonVideoFollowUpParam),
    async (c) => {
      try {
        const { followUpId } = c.req.valid('param');
        const data = await placeLessonVideoFollowUp({ courseId: c.req.param('courseId')!, followUpId, added: null });

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to remove the follow-up from the lesson');
      }
    }
  );
