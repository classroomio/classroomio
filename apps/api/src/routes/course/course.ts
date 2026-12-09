import type { TCertificateDownloadRequest } from '@cio/utils/validation/course';
import {
  ZCertificateDownloadRequest,
  ZCourseClone,
  ZCourseCloneParam,
  ZCourseCreate,
  ZCourseDeleteParam,
  ZCourseDownloadContent,
  ZCourseDownloadParam,
  ZCourseEnrollBody,
  ZCourseEnrollParam,
  ZCourseGetBySlugParam,
  ZCourseGetParam,
  ZCourseGetQuery,
  ZCourseLandingPageUpdateValidated,
  ZCourseProgressParam,
  ZCourseProgressQuery,
  ZCourseUpdate,
  ZCourseUpdateParam
} from '@cio/utils/validation/course';
import { ZCourseTagAssignment, ZCourseTagParam } from '@cio/utils/validation/tag';
import {
  captureCoursePublished,
  createCourse,
  deleteCourse,
  getCourse,
  updateCourse
} from '@cio/core/services/course/course';
import { getCourseProgressForRequester } from '@api/services/course/progress-access';
import { assertCertificateDownloadAllowed, evaluateCourseCertification } from '@api/services/course/completion';
import { getCourseTags, replaceCourseTags } from '@api/services/tag';

import { Hono } from '@api/utils/hono';
import { assertActivityKindAllowed } from '@api/services/activity/plan';
import { attendanceRouter } from '@api/routes/course/attendance';
import { activityRouter } from '@api/routes/course/activity';
import { courseAiTutorRouter } from '@api/routes/course/ai-tutor';
import { liveSessionReminderRouter } from '@api/routes/course/live-session-reminder';
import { certificateManageRouter } from '@api/routes/course/certificate-manage';
import { authMiddleware } from '@api/middlewares/auth';
import { resolveCourseRedirect } from '@api/services/course/redirect';
import { getEventSource } from '@api/utils/event-source';
import { authOrAutomationKeyMiddleware } from '@api/middlewares/auth-or-automation-key';
import { cloneCourse } from '@api/services/course/clone';
import { getCourseLandingPage } from '@api/services/course/landing-page';
import { listCourseCohortLinks } from '@api/services/course/enrollment-context';
import {
  courseTemplateActionsRouter,
  courseTemplateRouter,
  courseTemplateUpdatesRouter
} from '@api/routes/course/course-template';
import { courseMergeRouter } from './merge';
import { sanitizeHtml } from '@cio/core/utils/sanitize-html';
import { complianceRouter } from '@api/routes/course/compliance';
import { contentRouter } from '@api/routes/course/content';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseMemberOrGraderMiddleware } from '@api/middlewares/course-grader';
import { canAccessCourseSubmissions } from '@cio/db/queries/group';
import { courseTeamMemberOrAutomationKeyMiddleware } from '@api/middlewares/course-team-member-or-automation-key';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { enrollInCourse } from '@api/services/course/invite';
import { exerciseRouter } from '@api/routes/course/exercise';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { generateCertificatePdf, generateCertificatePng, sendCertificateFile } from '@api/utils/certificate';
import {
  assembleCertificateRender,
  assembleOwnerPreviewRender,
  assertCertificatePreviewAllowed
} from '@api/services/course/certificate';
import { generateCoursePdf } from '@api/utils/course';
import { getCourseById, getCourseOrganizationId } from '@db/queries';
import { ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes, handleError } from '@api/utils/errors';
import { invalidCourseIdHook } from '@api/utils/id-validation';
import { invitesRouter } from '@api/routes/course/invite';
import { katexRouter } from '@api/routes/course/katex';
import { blockLibraryRouter } from '@api/routes/course/block-library';
import { lessonRouter } from '@api/routes/course/lesson';
import { markRouter } from '@api/routes/course/mark';
import { membersRouter } from '@api/routes/course/people';
import { newsfeedRouter } from '@api/routes/course/newsfeed';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { orgMemberMiddleware } from '@api/middlewares/org-member';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { paymentRequestRouter } from '@api/routes/course/payment-request';
import { presignRouter } from '@api/routes/course/presign';
import { assertMcpAutomationUsageAllowed, recordMcpAutomationUsage } from '@api/services/organization/automation-usage';
import { sectionRouter } from '@api/routes/course/section';
import { submissionRouter } from '@api/routes/course/submission';
import { updateCourseLandingPageService } from '@cio/core/services/course/landing-page';
import { zValidator } from '@hono/zod-validator';
import { emitCoursePublishWebhookEvent } from '@cio/core/services/webhook/emit';
import { updateCourseWithTags } from '@api/services/course/update-course';
import { assertCertificateChangeAllowed } from '@api/services/course/certificate-plan';

async function loadCertificateInput(courseId: string, userId: string, body: TCertificateDownloadRequest) {
  if (body.previewMode) {
    await assertCertificatePreviewAllowed(courseId, userId);

    return assembleOwnerPreviewRender(courseId, userId, body);
  }

  await assertCertificateDownloadAllowed(courseId, userId);

  return assembleCertificateRender(courseId, body, undefined, userId);
}

const enrollRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many enrollment attempts. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    const actor = user?.id ? `user:${user.id}` : `ip:${extractClientIp(c)}`;
    return `enroll:${actor}:${c.req.param('courseId')}`;
  }
});

export const courseRouter = new Hono()
  .route('/merge', courseMergeRouter)
  .route('/template', courseTemplateRouter)
  .route('/:courseId/template', courseTemplateActionsRouter)
  .route('/:courseId/template-updates', courseTemplateUpdatesRouter)
  /**
   * GET /course/slug/:slug
   * Gets a course by slug (public route, no authentication required)
   * Used for public course landing pages
   */
  .get('/slug/:slug', zValidator('param', ZCourseGetBySlugParam), async (c) => {
    try {
      const { slug } = c.req.valid('param');
      const course = await getCourseLandingPage(slug);

      return c.json(
        {
          success: true,
          data: course
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch course by slug');
    }
  })
  /**
   * POST /course
   * Creates a new course with group, group member, and default newsfeed
   * Requires authentication and organization membership
   */
  .post('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZCourseCreate), async (c) => {
    try {
      const user = c.get('user')!;
      const validatedData = c.req.valid('json');

      if (validatedData.format === 'single_activity') {
        await assertActivityKindAllowed(validatedData.organizationId, 'scorm');
      }

      const result = await createCourse(user.id, validatedData, getEventSource(c));

      return c.json(
        {
          success: true,
          data: result
        },
        201
      );
    } catch (error) {
      return handleError(c, error, 'Failed to create course');
    }
  })
  /**
   * POST /course/:courseId/enroll
   * Unified enrollment: free courses enroll directly; paid/invited require inviteToken.
   */
  .post(
    '/:courseId/enroll',
    authMiddleware,
    enrollRateLimit,
    zValidator('param', ZCourseEnrollParam, invalidCourseIdHook),
    zValidator('json', ZCourseEnrollBody),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const body = c.req.valid('json');
        const user = c.get('user')!;

        const result = await enrollInCourse(
          courseId,
          {
            id: user.id,
            email: user.email,
            emailVerified: user.emailVerified
          },
          body,
          {
            ipAddress: extractClientIp(c),
            userAgent: c.req.header('user-agent') || null
          }
        );

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to enroll');
      }
    }
  )
  /**
   * GET /course/:courseId/tags
   * Gets tags assigned to a course (organization admin only)
   */
  .get('/:courseId/tags', authMiddleware, orgMemberMiddleware, zValidator('param', ZCourseTagParam), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const { courseId } = c.req.valid('param');
      const tags = await getCourseTags(orgId, courseId);

      return c.json(
        {
          success: true,
          data: tags
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch course tags');
    }
  })
  /**
   * PUT /course/:courseId/tags
   * Replaces all tags assigned to a course (organization admin only)
   */
  .put(
    '/:courseId/tags',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZCourseTagParam),
    zValidator('json', ZCourseTagAssignment),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { courseId } = c.req.valid('param');
        const data = c.req.valid('json');
        const tags = await replaceCourseTags(orgId, courseId, data);

        return c.json(
          {
            success: true,
            data: tags
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to assign course tags');
      }
    }
  )
  /**
   * GET /course/:courseId
   * Gets a course with its group, members, lessons, sections, and attendance.
   * An optional slug must resolve to this course id.
   * Requires authentication. Course members and submission graders may read it.
   */
  .get(
    '/:courseId',
    courseMemberOrGraderMiddleware,
    zValidator('param', ZCourseGetParam),
    zValidator('query', ZCourseGetQuery),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const { slug } = c.req.valid('query');
        const user = c.get('user')!;
        const course = await getCourse(slug ? undefined : courseId, slug, user.id);
        if (course.id !== courseId) {
          throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
        }

        const canGrade = await canAccessCourseSubmissions(courseId, user.id);

        return c.json(
          {
            success: true,
            data: { ...course, canGrade }
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch course');
      }
    }
  )
  /**
   * PUT /course/:courseId/landing-page
   * Updates landing-page-facing course fields such as copy, media, pricing, and reviews.
   * Requires authentication and course team membership, or an automation key with course write scope.
   */
  .put(
    '/:courseId/landing-page',
    authOrAutomationKeyMiddleware,
    courseTeamMemberOrAutomationKeyMiddleware(['course:write']),
    zValidator('param', ZCourseUpdateParam),
    zValidator('json', ZCourseLandingPageUpdateValidated),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const payload = c.req.valid('json');
        const automationKey = c.get('automationKey');

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'update_course_landing_page');
        }

        const result = await updateCourseLandingPageService(courseId, payload);

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'update_course_landing_page', { courseId });
        }

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to update course landing page');
      }
    }
  )
  /**
   * GET /course/:courseId/cohorts
   * Lists the cohorts the course is linked to. Requires a course team member.
   */
  .get(
    '/:courseId/cohorts',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseUpdateParam),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const data = await listCourseCohortLinks(courseId);

        return c.json({ success: true, data }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list course cohorts');
      }
    }
  )
  /**
   * PUT /course/:courseId
   * Updates a course
   * Requires authentication and course membership (admin/tutor role)
   */
  .put(
    '/:courseId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseUpdateParam),
    zValidator('json', ZCourseUpdate),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const validatedData = c.req.valid('json');
        const { tagIds, ...courseData } = validatedData;

        await assertCertificateChangeAllowed(courseId, courseData.certificate);

        if (courseData.metadata?.welcomeEmailMessage) {
          courseData.metadata = {
            ...courseData.metadata,
            welcomeEmailMessage: sanitizeHtml(courseData.metadata.welcomeEmailMessage)
          };
        }

        if (tagIds !== undefined) {
          const orgId = c.req.header('cio-org-id');

          if (!orgId) {
            return c.json(
              {
                success: false,
                error: 'Organization context not available',
                code: 'ORG_CONTEXT_MISSING'
              },
              500
            );
          }

          const user = c.get('user')!;
          const result = await updateCourseWithTags({
            courseId,
            courseData,
            orgId,
            updatedByUserId: user.id,
            tagIds
          });
          await emitCoursePublishWebhookEvent(courseId, result.publishChange, user.id);

          if (result.publishedNow) {
            captureCoursePublished(result.course, user.id, getEventSource(c));
          }

          return c.json(
            {
              success: true,
              data: {
                ...result.course,
                tags: result.tags
              },
              conversionBlocked: result.conversionOffenders ?? undefined
            },
            200
          );
        }

        const {
          course: result,
          conversionOffenders,
          publishedNow,
          publishChange
        } = await updateCourse(courseId, courseData);
        const userId = c.get('user')?.id ?? null;

        if (publishedNow) {
          captureCoursePublished(result, c.get('user')!.id, getEventSource(c));
        }

        await emitCoursePublishWebhookEvent(courseId, publishChange, userId);

        return c.json(
          {
            success: true,
            data: result,
            conversionBlocked: conversionOffenders ?? undefined
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to update course');
      }
    }
  )
  /**
   * DELETE /course/:courseId
   * Soft deletes a course by setting status to 'DELETED'
   * Requires authentication and course membership (admin/tutor role)
   */
  .delete(
    '/:courseId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseDeleteParam),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const [existingCourse] = await getCourseById(courseId);
        if (existingCourse?.isTemplate) {
          const orgId = c.req.header('cio-org-id');
          const orgRoles = c.get('orgRoles') as Record<string, number> | undefined;
          const templateOrgId = await getCourseOrganizationId(courseId);
          if (!orgId || orgRoles?.[orgId] !== ROLE.ADMIN || templateOrgId !== orgId) {
            throw new AppError('Only admins can delete templates', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
          }
        }

        const result = await deleteCourse(courseId);

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to delete course');
      }
    }
  )
  /**
   * GET /course/:courseId/progress
   * Gets course progress for a profile
   * Query param: profileId (required)
   * Requires course membership; reading another member's progress requires a course team member or org admin
   */
  .get(
    '/:courseId/progress',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCourseProgressParam),
    zValidator('query', ZCourseProgressQuery),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const { profileId } = c.req.valid('query');
        const user = c.get('user')!;
        const progress = await getCourseProgressForRequester({ courseId, requesterId: user.id, profileId });

        return c.json(
          {
            success: true,
            data: progress
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch course progress');
      }
    }
  )
  /**
   * GET /course/:courseId/redirect
   * Data-only redirect decision for learning-path URL routing.
   * The LMS branch owns navigation; this only answers course vs path vs hub.
   */
  .get('/:courseId/redirect', authMiddleware, zValidator('param', ZCourseProgressParam), async (c) => {
    try {
      const { courseId } = c.req.valid('param');
      const user = c.get('user')!;
      const target = await resolveCourseRedirect(courseId, user.id);

      return c.json(
        {
          success: true,
          data: target
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to resolve course redirect');
    }
  })
  /**
   * GET /course/:courseId/certification-evaluation
   * Full certification eligibility for the current user (blockers for UI).
   */
  .get(
    '/:courseId/certification-evaluation',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCourseProgressParam),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const user = c.get('user')!;
        const data = await evaluateCourseCertification(courseId, user.id);

        return c.json(
          {
            success: true,
            data
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to evaluate certification');
      }
    }
  )
  .post(
    '/:courseId/download/certificate',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCourseDownloadParam),
    zValidator('json', ZCertificateDownloadRequest),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const user = c.get('user')!;
        const body = c.req.valid('json');

        const input = await loadCertificateInput(courseId, user.id, body);
        const buffer = await generateCertificatePdf(input);

        return sendCertificateFile(c, buffer, input.data.courseName, 'pdf');
      } catch (error) {
        return handleError(c, error, 'Failed to download certificate');
      }
    }
  )
  .post(
    '/:courseId/download/certificate/png',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCourseDownloadParam),
    zValidator('json', ZCertificateDownloadRequest),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const user = c.get('user')!;
        const body = c.req.valid('json');

        const input = await loadCertificateInput(courseId, user.id, body);
        const buffer = await generateCertificatePng(input);

        return sendCertificateFile(c, buffer, input.data.courseName, 'png');
      } catch (error) {
        return handleError(c, error, 'Failed to download certificate image');
      }
    }
  )
  .post(
    '/:courseId/download/content',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCourseDownloadParam),
    zValidator('json', ZCourseDownloadContent),
    async (c) => {
      try {
        c.req.valid('param');
        const validatedData = c.req.valid('json');
        const pdfBuffer = await generateCoursePdf(validatedData);

        c.header('Content-Type', 'application/pdf');

        return c.body(
          new ReadableStream({
            start(controller) {
              controller.enqueue(pdfBuffer);
              controller.close();
            }
          })
        );
      } catch (error) {
        return handleError(c, error, 'Failed to download course content');
      }
    }
  )
  .post(
    '/:courseId/clone',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZCourseCloneParam, invalidCourseIdHook),
    zValidator('json', ZCourseClone),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const validatedData = c.req.valid('json');
        const { title, description, slug, organizationId } = validatedData;
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const [sourceCourse] = await getCourseById(courseId);
        const sourceOrgId = await getCourseOrganizationId(courseId);
        if (
          !sourceCourse ||
          sourceCourse.status === 'DELETED' ||
          !sourceOrgId ||
          sourceOrgId !== orgId ||
          (organizationId && organizationId !== orgId)
        ) {
          throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
        }

        if (sourceCourse.isTemplate) {
          throw new AppError('Templates are copied with Use template', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
        }

        const newCourse = await cloneCourse(courseId, {
          title,
          userId: user.id,
          description,
          slug,
          organizationId
        });

        return c.json(
          {
            success: true,
            course: newCourse
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to clone course');
      }
    }
  )
  .route('/katex', katexRouter)
  .route('/:courseId/payment-request', paymentRequestRouter)
  .route('/:courseId/content', contentRouter)
  .route('/:courseId/activity', activityRouter)
  .route('/:courseId/compliance', complianceRouter)
  .route('/:courseId/section', sectionRouter)
  .route('/:courseId/lesson', lessonRouter)
  .route('/:courseId/block-library', blockLibraryRouter)
  .route('/:courseId/exercise', exerciseRouter)
  .route('/:courseId/submission', submissionRouter)
  .route('/:courseId/attendance', attendanceRouter)
  .route('/:courseId/mark', markRouter)
  .route('/:courseId/newsfeed', newsfeedRouter)
  .route('/:courseId/members', membersRouter)
  .route('/:courseId/invites', invitesRouter)
  .route('/:courseId/ai-tutor', courseAiTutorRouter)
  .route('/:courseId/live-session-reminders', liveSessionReminderRouter)
  .route('/presign', presignRouter)
  .route('/', certificateManageRouter);
