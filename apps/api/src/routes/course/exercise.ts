import { handleError } from '@api/utils/errors';
import { getEventSource } from '@api/utils/event-source';
import {
  ZExerciseCreate,
  ZExerciseFromTemplate,
  ZExerciseGetParam,
  ZExerciseListQuery,
  ZExerciseSubmissionCreate,
  ZExerciseUpdate,
  ZExerciseVideoRecordingParam,
  ZExerciseVideoRecordingPlaybackParam,
  ZExerciseVideoRecordingUploadComplete,
  ZExerciseVideoRecordingUploadInit
} from '@cio/utils/validation/exercise';
import { ZTemplateById, ZTemplateByTag } from '@cio/utils/validation/mocks';
import {
  createExercise,
  createExerciseFromTemplate,
  deleteExerciseForCourseService,
  getExercise,
  listExercises,
  updateExerciseService
} from '@cio/core/services/exercise/exercise';
import { fetchAllTemplatesMetadata, fetchTemplateById, fetchTemplatesByTag } from '@api/services/exercise/template';
import { getGroupMemberIdByCourseAndProfile, isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { sanitizePluginQuestionForLearner } from '@cio/question-types';
import {
  completeVideoRecordingUpload,
  getVideoRecordingPlaybackUrl,
  initVideoRecordingUpload
} from '@api/services/exercise/video-recording';

import {
  getNotifyCourseExerciseStatusService,
  notifyCourseExerciseService
} from '@api/services/course/notify-exercise';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { authOrAutomationKeyMiddleware } from '@api/middlewares/auth-or-automation-key';
import {
  courseMemberGraderOrAutomationKeyMiddleware,
  courseMemberOrGraderMiddleware
} from '@api/middlewares/course-grader';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { exerciseInCourseMiddleware } from '@api/middlewares/exercise-in-course';
import { courseTeamMemberOrAutomationKeyMiddleware } from '@api/middlewares/course-team-member-or-automation-key';
import { assertPlacementBelongsToCourse } from '@api/services/course/content-scope';
import { courseMemberOrAutomationKeyMiddleware } from '@api/middlewares/course-member-or-automation-key';
import { assertMcpAutomationUsageAllowed, recordMcpAutomationUsage } from '@api/services/organization/automation-usage';
import { createSubmissionService, listExerciseSubmissionsOverview } from '@api/services/submission';
import { assertEnrolledStudentContentAccess, assertEnrolledStudentCourseAccess } from '@api/services/course/access';
import { invalidIdParamHook } from '@api/utils/id-validation';
import { ContentType } from '@cio/utils/constants';
import { zValidator } from '@hono/zod-validator';

// Published @classroomio/mcp clients up to 0.0.10 call these routes with a cio_mcp_ key. Key support stays for one
// release so they can move to /public-api/v1/courses/:courseId/exercises, then goes with the middlewares it uses.
export const exerciseRouter = new Hono()
  // Exercise CRUD routes
  .get(
    '/',
    authOrAutomationKeyMiddleware,
    courseMemberOrAutomationKeyMiddleware(['course:exercise:read']),
    zValidator('query', ZExerciseListQuery),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const user = c.get('user');
        const automationKey = c.get('automationKey');
        const { lessonId, sectionId } = c.req.valid('query');

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'list_course_exercises');
        }

        if (user?.id) {
          await assertEnrolledStudentCourseAccess({ courseId, profileId: user.id });
        }

        const exercises = await listExercises(courseId, { lessonId, sectionId }, user?.id);

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'list_course_exercises', { courseId, lessonId, sectionId });
        }

        return c.json({ success: true, data: exercises }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list exercises');
      }
    }
  )
  .get(
    '/:exerciseId/submissions',
    authMiddleware,
    courseMemberOrGraderMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const user = c.get('user')!;

        const data = await listExerciseSubmissionsOverview(courseId, exerciseId, user.id);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch exercise submissions overview');
      }
    }
  )
  .post('/:exerciseId/notify', authMiddleware, courseTeamMemberMiddleware, exerciseInCourseMiddleware, async (c) => {
    try {
      const courseId = c.req.param('courseId')!;
      const exerciseId = c.req.param('exerciseId')!;

      const result = await notifyCourseExerciseService(courseId, exerciseId);
      return c.json({ success: true, data: result }, 202);
    } catch (error) {
      return handleError(c, error, 'Failed to notify students');
    }
  })
  .get(
    '/:exerciseId/notify/:jobId',
    authMiddleware,
    courseTeamMemberMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const jobId = c.req.param('jobId')!;
        const pollCount = Number.parseInt(c.req.query('pollCount') ?? '0', 10) || 0;

        const envelope = await getNotifyCourseExerciseStatusService(jobId, pollCount);
        return c.json({ success: true, data: envelope }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch notification status');
      }
    }
  )
  .get(
    '/:exerciseId',
    authOrAutomationKeyMiddleware,
    courseMemberGraderOrAutomationKeyMiddleware(['course:exercise:read']),
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseGetParam, invalidIdParamHook),
    async (c) => {
      try {
        const { exerciseId } = c.req.valid('param');
        const user = c.get('user');
        const automationKey = c.get('automationKey');

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'get_course_exercise');
        }

        if (user?.id && !automationKey) {
          await assertEnrolledStudentContentAccess({
            courseId: c.req.param('courseId')!,
            profileId: user.id,
            contentId: exerciseId,
            type: ContentType.Exercise
          });
        }

        const exercise = await getExercise(exerciseId, undefined, user?.id);

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'get_course_exercise', {
            courseId: c.req.param('courseId')!,
            exerciseId
          });
        }

        const courseId = c.req.param('courseId')!;
        const isStaff = user?.id ? await isCourseTeamMemberOrOrgAdmin(courseId, user.id) : false;

        let responseExercise = exercise;
        if (!isStaff && responseExercise.questions) {
          responseExercise = {
            ...responseExercise,
            questions: responseExercise.questions.map((q) => ({
              ...q,
              settings: sanitizePluginQuestionForLearner(q.settings)
            }))
          };
        }

        return c.json({ success: true, data: responseExercise }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to fetch exercise');
      }
    }
  )
  .post(
    '/',
    authOrAutomationKeyMiddleware,
    courseTeamMemberOrAutomationKeyMiddleware(['course:exercise:write']),
    zValidator('json', ZExerciseCreate),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const data = c.req.valid('json');
        const automationKey = c.get('automationKey');

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'create_course_exercise');
        }

        await assertPlacementBelongsToCourse(courseId, data);
        const exercise = await createExercise({ ...data, courseId }, getEventSource(c));

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'create_course_exercise', {
            courseId,
            exerciseId: exercise.id
          });
        }

        return c.json({ success: true, data: exercise }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create exercise');
      }
    }
  )
  /**
   * POST /course/:courseId/exercise/from-template
   * Creates an exercise from a template
   * Requires authentication and course membership (admin/tutor role)
   */
  .post(
    '/from-template',
    authOrAutomationKeyMiddleware,
    courseTeamMemberOrAutomationKeyMiddleware(['course:exercise:write']),
    zValidator('json', ZExerciseFromTemplate),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const automationKey = c.get('automationKey');
        const { lessonId, sectionId, order, templateId } = c.req.valid('json');

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'create_course_exercise_from_template');
        }

        await assertPlacementBelongsToCourse(courseId, { lessonId, sectionId });

        // Fetch template from database
        const template = await fetchTemplateById(templateId);
        if (!template) {
          return c.json({ success: false, error: 'Template not found' }, 404);
        }

        if (!template.questionnaire) {
          return c.json({ success: false, error: 'Template is missing questionnaire data' }, 400);
        }

        const exercise = await createExerciseFromTemplate(
          courseId,
          lessonId,
          sectionId,
          order,
          template,
          getEventSource(c)
        );

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'create_course_exercise_from_template', {
            courseId,
            exerciseId: exercise.id,
            templateId
          });
        }

        return c.json({ success: true, data: exercise }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create exercise from template');
      }
    }
  )
  .put(
    '/:exerciseId',
    authOrAutomationKeyMiddleware,
    courseTeamMemberOrAutomationKeyMiddleware(['course:exercise:write']),
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseGetParam, invalidIdParamHook),
    zValidator('json', ZExerciseUpdate),
    async (c) => {
      try {
        const { exerciseId } = c.req.valid('param');
        const data = c.req.valid('json');
        const courseId = c.req.param('courseId')!;
        const automationKey = c.get('automationKey');

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'update_course_exercise');
        }

        await assertPlacementBelongsToCourse(courseId, data);

        const exercise = await updateExerciseService(exerciseId, data, getEventSource(c));

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'update_course_exercise', { courseId, exerciseId });
        }

        return c.json({ success: true, data: exercise }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update exercise');
      }
    }
  )
  .delete(
    '/:exerciseId',
    authMiddleware,
    courseTeamMemberMiddleware,
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseGetParam, invalidIdParamHook),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { exerciseId } = c.req.valid('param');
        const exercise = await deleteExerciseForCourseService(courseId, exerciseId);

        return c.json({ success: true, data: exercise }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete exercise');
      }
    }
  )
  // Exercise Submission routes
  .post(
    '/:exerciseId/submission',
    authMiddleware,
    courseMemberMiddleware,
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseGetParam, invalidIdParamHook),
    zValidator('json', ZExerciseSubmissionCreate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { exerciseId } = c.req.valid('param');
        const { answers } = c.req.valid('json');

        const groupMemberId = await getGroupMemberIdByCourseAndProfile(courseId, user.id);
        if (!groupMemberId) {
          return c.json({ success: false, error: 'User is not a member of this course' }, 403);
        }

        await assertEnrolledStudentContentAccess({
          courseId,
          profileId: user.id,
          contentId: exerciseId,
          type: ContentType.Exercise
        });

        const submission = await createSubmissionService(courseId, exerciseId, groupMemberId, answers);

        return c.json({ success: true, data: submission }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to submit exercise');
      }
    }
  )
  .post(
    '/:exerciseId/question/:questionId/video-recording/upload/init',
    authMiddleware,
    courseMemberMiddleware,
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseVideoRecordingParam, invalidIdParamHook),
    zValidator('json', ZExerciseVideoRecordingUploadInit),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { exerciseId, questionId } = c.req.valid('param');
        const data = c.req.valid('json');

        const upload = await initVideoRecordingUpload(courseId, exerciseId, questionId, user.id, data);

        return c.json({ success: true, data: upload }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to initialize video recording upload');
      }
    }
  )
  .post(
    '/:exerciseId/question/:questionId/video-recording/upload/complete',
    authMiddleware,
    courseMemberMiddleware,
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseVideoRecordingParam, invalidIdParamHook),
    zValidator('json', ZExerciseVideoRecordingUploadComplete),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { exerciseId, questionId } = c.req.valid('param');
        const data = c.req.valid('json');

        const answer = await completeVideoRecordingUpload(courseId, exerciseId, questionId, user.id, data);

        return c.json({ success: true, data: answer }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to complete video recording upload');
      }
    }
  )
  .get(
    '/:exerciseId/submission/:submissionId/question/:questionId/video-recording/playback',
    authMiddleware,
    courseMemberOrGraderMiddleware,
    exerciseInCourseMiddleware,
    zValidator('param', ZExerciseVideoRecordingPlaybackParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const courseId = c.req.param('courseId')!;
        const { exerciseId, submissionId, questionId } = c.req.valid('param');

        const playback = await getVideoRecordingPlaybackUrl(courseId, exerciseId, submissionId, questionId, user.id);

        return c.json({ success: true, data: playback }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to get video recording playback URL');
      }
    }
  )
  // Template routes
  .get('/template', authMiddleware, courseMemberMiddleware, async (c) => {
    try {
      const result = await fetchAllTemplatesMetadata();

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load template metadata');
    }
  })
  .get('/template/:id', authMiddleware, courseMemberMiddleware, zValidator('param', ZTemplateById), async (c) => {
    try {
      const { id } = c.req.valid('param');

      const result = await fetchTemplateById(id);
      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load template');
    }
  })
  .get('/template/tag/:tag', authMiddleware, courseMemberMiddleware, zValidator('param', ZTemplateByTag), async (c) => {
    try {
      const { tag } = c.req.valid('param');

      const result = await fetchTemplatesByTag(tag);
      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load template');
    }
  });
