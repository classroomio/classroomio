import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseMemberMiddleware } from '@api/middlewares/course-member';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { zValidator } from '@hono/zod-validator';
import { handleError } from '@api/utils/errors';
import { ZCertificateRequestCourseParam, ZListCertificateRequestsQuery } from '@cio/utils/validation/certificate';
import {
  getCertificateRequestStatus,
  listCertificateRequests,
  requestCourseCertificate
} from '@api/services/course/certificate-request';

export const certificateRequestRouter = new Hono()
  .get(
    '/:courseId/certificate/request',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCertificateRequestCourseParam),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const user = c.get('user')!;
        const data = await getCertificateRequestStatus(courseId, user.id);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to fetch certificate request');
      }
    }
  )
  .post(
    '/:courseId/certificate/request',
    authMiddleware,
    courseMemberMiddleware,
    zValidator('param', ZCertificateRequestCourseParam),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const user = c.get('user')!;
        const data = await requestCourseCertificate(courseId, user.id);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to request certificate');
      }
    }
  )
  .get(
    '/:courseId/certificate/requests',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCertificateRequestCourseParam),
    zValidator('query', ZListCertificateRequestsQuery),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const query = c.req.valid('query');
        const result = await listCertificateRequests(courseId, query);

        return c.json({ success: true as const, data: result.items, pagination: result.pagination });
      } catch (error) {
        return handleError(c, error, 'Failed to list certificate requests');
      }
    }
  );
