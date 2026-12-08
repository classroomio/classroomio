import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { zValidator } from '@hono/zod-validator';
import { handleError } from '@api/utils/errors';
import {
  ZCertificateIdParam,
  ZCertificateMemberParam,
  ZCertificateMetadata,
  ZCertificateRevoke
} from '@cio/utils/validation/certificate/manage';
import {
  getCourseMemberCertificateDetails,
  reinstateCourseCertificate,
  revokeCourseCertificate,
  updateCourseCertificateMetadata
} from '@api/services/certificate/manage';

export const certificateManageRouter = new Hono()
  .get(
    '/:courseId/certificates/:memberId',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCertificateMemberParam),
    async (c) => {
      try {
        const { courseId, memberId } = c.req.valid('param');
        const data = await getCourseMemberCertificateDetails(courseId, memberId);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to fetch certificate');
      }
    }
  )
  .post(
    '/:courseId/certificates/:certificateId/revoke',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCertificateIdParam),
    zValidator('json', ZCertificateRevoke),
    async (c) => {
      try {
        const { courseId, certificateId } = c.req.valid('param');
        const payload = c.req.valid('json');
        const user = c.get('user')!;
        const updated = await revokeCourseCertificate(courseId, certificateId, user.id, payload);

        return c.json({ success: true as const, data: updated });
      } catch (error) {
        return handleError(c, error, 'Failed to revoke certificate');
      }
    }
  )
  .post(
    '/:courseId/certificates/:certificateId/reinstate',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCertificateIdParam),
    async (c) => {
      try {
        const { courseId, certificateId } = c.req.valid('param');
        const user = c.get('user')!;
        const updated = await reinstateCourseCertificate(courseId, certificateId, user.id);

        return c.json({ success: true as const, data: updated });
      } catch (error) {
        return handleError(c, error, 'Failed to reinstate certificate');
      }
    }
  )
  .put(
    '/:courseId/certificates/:certificateId/metadata',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCertificateIdParam),
    zValidator('json', ZCertificateMetadata),
    async (c) => {
      try {
        const { courseId, certificateId } = c.req.valid('param');
        const { metadata } = c.req.valid('json');
        const updated = await updateCourseCertificateMetadata(courseId, certificateId, metadata);

        return c.json({ success: true as const, data: updated });
      } catch (error) {
        return handleError(c, error, 'Failed to update certificate metadata');
      }
    }
  );
