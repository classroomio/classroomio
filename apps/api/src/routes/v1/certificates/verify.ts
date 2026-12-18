import { ZPublicApiVerifyCodeParam } from '@cio/utils/validation/public-api';
import { verifyPublicApiCertificateService } from '@api/services/v1/courses/certificates';
import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { jsonResponse } from '@api/utils/openapi/responses';
import { VerifyResultResponse, mcpRateLimitResponse } from '../courses/docs';

const TAG = 'Course Certificates';

export const v1CertificateVerifyRouter = new Hono().get(
  '/:code',
  describeRoute({
    description:
      "Verify a course or learning path certificate in the key's organization by its printed code; needs course:certificate:read, and works after a plan downgrade.",
    tags: [TAG],
    responses: {
      200: jsonResponse('The public view of the certificate', VerifyResultResponse),
      401: { description: 'Missing or invalid API key' },
      403: { description: 'Missing the course:certificate:read scope' },
      404: { description: 'The code is malformed, unknown, or belongs to another organization' },
      429: mcpRateLimitResponse
    }
  }),
  validator('param', ZPublicApiVerifyCodeParam),
  async (c) => {
    try {
      const orgId = c.get('orgId')!;
      const { code } = c.req.valid('param');
      const result = await verifyPublicApiCertificateService(orgId, code);

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to verify certificate');
    }
  }
);
