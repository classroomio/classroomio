import {
  ZIntegrityExerciseSettingsUpdate,
  ZIntegrityMatchParam,
  ZIntegrityReviewUpdate,
  ZIntegrityStudentReportParam,
  ZIntegritySubmissionParam
} from '@cio/utils/validation/integrity';
import {
  getExerciseOriginalityClusters,
  getExerciseOriginalityOverview,
  getExerciseWritingProcessStatus,
  getExerciseOriginalitySettings,
  getStudentOriginalityReport,
  getSubmissionOriginalityReport,
  getSubmissionOriginalitySource,
  recheckExerciseOriginality,
  recheckSubmissionOriginality,
  reviewSubmissionOriginality,
  updateExerciseOriginalitySettings
} from '@api/services/integrity';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseGraderMiddleware } from '@api/middlewares/course-grader';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { exerciseInCourseMiddleware } from '@api/middlewares/exercise-in-course';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

/**
 * Originality (similarity) reports and actions for a course's graders, and each student's own report.
 * Reads stay open after an organization leaves Enterprise; every write checks the plan in its service.
 */
export const originalityRouter = new Hono()
  /**
   * GET /course/:courseId/exercise/:exerciseId/submission/:submissionId/originality
   * The caller's own Originality report, filtered by the exercise's student visibility. A course member
   * asking for a submission that is not theirs gets 404.
   */
  .get(
    '/exercise/:exerciseId/submission/:submissionId/originality',
    authMiddleware,
    courseMemberMiddleware,
    exerciseInCourseMiddleware,
    zValidator('param', ZIntegrityStudentReportParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { exerciseId, submissionId } = c.req.valid('param');
        const data = await getStudentOriginalityReport(courseId, exerciseId, submissionId, c.get('user')!.id);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load originality report');
      }
    }
  )
  .get(
    '/submission/:submissionId/originality',
    authMiddleware,
    courseGraderMiddleware,
    zValidator('param', ZIntegritySubmissionParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { submissionId } = c.req.valid('param');
        const data = await getSubmissionOriginalityReport(courseId, submissionId, c.get('user')!.id);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load originality report');
      }
    }
  )
  .get(
    '/submission/:submissionId/originality/sources/:matchId',
    authMiddleware,
    courseGraderMiddleware,
    zValidator('param', ZIntegrityMatchParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { submissionId, matchId } = c.req.valid('param');
        const data = await getSubmissionOriginalitySource(courseId, submissionId, matchId, c.get('user')!.id);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load matched source');
      }
    }
  )
  .post(
    '/submission/:submissionId/originality/checks',
    authMiddleware,
    courseGraderMiddleware,
    zValidator('param', ZIntegritySubmissionParam),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { submissionId } = c.req.valid('param');
        const data = await recheckSubmissionOriginality(courseId, submissionId, c.get('user')!.id);

        return c.json({ success: true, data }, 202);
      } catch (error) {
        return handleError(c, error, 'Failed to queue originality check');
      }
    }
  )
  .patch(
    '/submission/:submissionId/originality',
    authMiddleware,
    courseGraderMiddleware,
    zValidator('param', ZIntegritySubmissionParam),
    zValidator('json', ZIntegrityReviewUpdate),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const { submissionId } = c.req.valid('param');
        const data = await reviewSubmissionOriginality(courseId, submissionId, c.req.valid('json'), c.get('user')!.id);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to save originality review');
      }
    }
  )
  .get(
    '/exercise/:exerciseId/originality',
    authMiddleware,
    courseGraderMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const data = await getExerciseOriginalityOverview(courseId, exerciseId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load exercise originality');
      }
    }
  )
  .get(
    '/exercise/:exerciseId/originality/clusters',
    authMiddleware,
    courseGraderMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const data = await getExerciseOriginalityClusters(courseId, exerciseId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load exercise originality clusters');
      }
    }
  )
  /**
   * GET /course/:courseId/exercise/:exerciseId/originality/writing-process
   * Whether the exercise records writing-process evidence, for the notice students see before writing.
   */
  .get(
    '/exercise/:exerciseId/originality/writing-process',
    authMiddleware,
    courseMemberMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const data = await getExerciseWritingProcessStatus(courseId, exerciseId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load writing process status');
      }
    }
  )
  .post(
    '/exercise/:exerciseId/originality/checks',
    authMiddleware,
    courseGraderMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const data = await recheckExerciseOriginality(courseId, exerciseId, c.get('user')!.id);

        return c.json({ success: true, data }, 202);
      } catch (error) {
        return handleError(c, error, 'Failed to queue exercise recheck');
      }
    }
  )
  .get(
    '/exercise/:exerciseId/originality/settings',
    authMiddleware,
    courseGraderMiddleware,
    exerciseInCourseMiddleware,
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const data = await getExerciseOriginalitySettings(courseId, exerciseId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load exercise originality settings');
      }
    }
  )
  .put(
    '/exercise/:exerciseId/originality/settings',
    authMiddleware,
    courseTeamMemberMiddleware,
    exerciseInCourseMiddleware,
    zValidator('json', ZIntegrityExerciseSettingsUpdate),
    async (c) => {
      try {
        const courseId = c.req.param('courseId')!;
        const exerciseId = c.req.param('exerciseId')!;
        const data = await updateExerciseOriginalitySettings(courseId, exerciseId, c.req.valid('json'));

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to save exercise originality settings');
      }
    }
  );
