import { Hono } from '@api/utils/hono';
import { v1CourseSaveTemplateRouter } from '../course-templates/template';
import { v1CourseActivitiesRouter, v1CourseConvertRouter } from './activities';
import { v1CourseAnalyticsRouter } from './analytics';
import {
  v1CourseCertificateRequestsRouter,
  v1CourseCertificateRouter,
  v1CourseCertificatesRouter
} from './certificates';
import { v1CourseContentRouter } from './content';
import { v1CourseRouter } from './course';
import { v1CourseExerciseQuestionsRouter } from './exercise-questions';
import { v1CourseExerciseSectionsRouter } from './exercise-sections';
import { v1CourseExercisesRouter } from './exercises';
import { v1CourseInvitesRouter } from './invites';
import { v1CourseEnrollmentsRouter } from './enrollments';
import { v1CourseLessonBlocksRouter } from './lesson-blocks';
import { v1CourseLessonCommentsRouter } from './lesson-comments';
import { v1CourseLessonHistoryRouter, v1CourseLessonTranslationsRouter } from './lesson-translations';
import { v1CourseLessonsRouter } from './lessons';
import { v1CourseMarksRouter } from './marks';
import { v1CourseMembersRouter } from './members';
import { v1CourseExerciseOriginalityRouter, v1CourseSubmissionOriginalityRouter } from './originality';
import { v1CourseSectionsRouter } from './sections';
import { v1CourseSettingsRouter } from './settings';
import { v1CourseStudentRouter } from './student';
import { v1CourseSubmissionsRouter } from './submissions';

export const v1CoursesRouter = new Hono()
  .route('/:courseId/analytics', v1CourseAnalyticsRouter)
  .route('/', v1CourseRouter)
  .route('/:courseId/members/:memberId', v1CourseStudentRouter)
  .route('/:courseId/members', v1CourseMembersRouter)
  .route('/:courseId/enrollments', v1CourseEnrollmentsRouter)
  .route('/:courseId/invites', v1CourseInvitesRouter)
  .route('/:courseId/certificate', v1CourseCertificateRouter)
  .route('/:courseId/certificates', v1CourseCertificatesRouter)
  .route('/:courseId/certificate-requests', v1CourseCertificateRequestsRouter)
  .route('/:courseId/sections', v1CourseSectionsRouter)
  .route('/:courseId/settings', v1CourseSettingsRouter)
  .route('/:courseId/lessons/:lessonId/blocks', v1CourseLessonBlocksRouter)
  .route('/:courseId/lessons/:lessonId/translations', v1CourseLessonTranslationsRouter)
  .route('/:courseId/lessons/:lessonId/history', v1CourseLessonHistoryRouter)
  .route('/:courseId/lessons/:lessonId/comments', v1CourseLessonCommentsRouter)
  .route('/:courseId/lessons', v1CourseLessonsRouter)
  .route('/:courseId/content', v1CourseContentRouter)
  .route('/:courseId/activities', v1CourseActivitiesRouter)
  .route('/:courseId/convert-to-standard', v1CourseConvertRouter)
  .route('/:courseId/exercises/:exerciseId/questions', v1CourseExerciseQuestionsRouter)
  .route('/:courseId/exercises/:exerciseId/sections', v1CourseExerciseSectionsRouter)
  .route('/:courseId/exercises/:exerciseId', v1CourseExerciseOriginalityRouter)
  .route('/:courseId/exercises', v1CourseExercisesRouter)
  .route('/:courseId/submissions/:submissionId/originality', v1CourseSubmissionOriginalityRouter)
  .route('/:courseId/submissions', v1CourseSubmissionsRouter)
  .route('/:courseId/marks', v1CourseMarksRouter)
  .route('/:courseId/template', v1CourseSaveTemplateRouter);
