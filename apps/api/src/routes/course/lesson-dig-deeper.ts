import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { ContentType } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  ZLessonVideoFollowUpParam,
  ZLessonVideoInLessonQuery,
  ZLessonVideoQuestionBody,
  ZLessonVideoQuestionParam
} from '@cio/utils/validation/lesson-video';
import { zValidator } from '@hono/zod-validator';

import { authMiddleware } from '@api/middlewares/auth';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { digDeeperMiddleware } from '@api/middlewares/dig-deeper';
import { lessonInCourseMiddleware } from '@api/middlewares/lesson-in-course';
import { assertEnrolledStudentContentAccess } from '@api/services/course/access';
import { handleLessonVideoError } from '@api/services/lesson-video/http';
import {
  askLessonVideoQuestion,
  getLessonVideoQuestionState,
  getLessonVideoSuggestions,
  openAddedLessonVideoFollowUp,
  openOwnLessonVideoFollowUp
} from '@api/services/lesson-video/questions';
import { Hono } from '@api/utils/hono';

/** The lesson and organization a member may use, from the course itself. Throws when the lesson is locked for them. */
async function resolveMember(courseId: string, lessonId: string, profileId: string) {
  await assertEnrolledStudentContentAccess({ courseId, profileId, contentId: lessonId, type: ContentType.Lesson });

  const organizationId = await getOrgIdByCourseId(courseId);
  if (!organizationId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const isStudent = !(await isCourseTeamMemberOrOrgAdmin(courseId, profileId));

  return { organizationId, courseId, lessonId, profileId, isStudent };
}

async function resolveStudent(courseId: string, lessonId: string, profileId: string) {
  const member = await resolveMember(courseId, lessonId, profileId);
  if (!member.isStudent) {
    throw new AppError('Only students can ask', ErrorCodes.LESSON_VIDEO_QUESTIONS_OFF, 403);
  }

  return member;
}

/** A student's own questions about a lesson video. Mounted at /course/:courseId/lesson/:lessonId/dig-deeper. */
export const lessonDigDeeperRouter = new Hono()
  .use('*', digDeeperMiddleware)
  .get(
    '/',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoInLessonQuery),
    async (c) => {
      try {
        const { language, assetId = null } = c.req.valid('query');
        const member = await resolveMember(c.req.param('courseId')!, c.req.param('lessonId')!, c.get('user')!.id);
        const state = await getLessonVideoQuestionState({ ...member, assetId, language });

        return c.json({ success: true as const, data: state }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to read the questions of this lesson');
      }
    }
  )
  .get(
    '/suggestions',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('query', ZLessonVideoInLessonQuery),
    async (c) => {
      try {
        const { language, assetId = null } = c.req.valid('query');
        const student = await resolveStudent(c.req.param('courseId')!, c.req.param('lessonId')!, c.get('user')!.id);
        const scenes = await getLessonVideoSuggestions({ ...student, assetId, language });

        return c.json({ success: true as const, data: scenes }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to suggest questions');
      }
    }
  )
  .post(
    '/questions',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('json', ZLessonVideoQuestionBody),
    async (c) => {
      try {
        const { language, assetId = null, ...body } = c.req.valid('json');
        const student = await resolveStudent(c.req.param('courseId')!, c.req.param('lessonId')!, c.get('user')!.id);
        const answered = await askLessonVideoQuestion({ ...student, assetId, language }, body);

        return c.json({ success: true as const, data: answered }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to answer the question');
      }
    }
  )
  .post(
    '/questions/:questionId/video',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonVideoQuestionParam),
    async (c) => {
      try {
        const { questionId } = c.req.valid('param');
        const student = await resolveStudent(c.req.param('courseId')!, c.req.param('lessonId')!, c.get('user')!.id);
        const opened = await openOwnLessonVideoFollowUp(student, questionId);

        return c.json({ success: true as const, data: opened }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to make the follow-up');
      }
    }
  )
  .get(
    '/added/:followUpId',
    authMiddleware,
    courseMemberMiddleware,
    lessonInCourseMiddleware,
    zValidator('param', ZLessonVideoFollowUpParam),
    async (c) => {
      try {
        const { followUpId } = c.req.valid('param');
        const member = await resolveMember(c.req.param('courseId')!, c.req.param('lessonId')!, c.get('user')!.id);
        const opened = await openAddedLessonVideoFollowUp(member, followUpId);

        return c.json({ success: true as const, data: opened }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to play the follow-up');
      }
    }
  );
