import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { handleError } from '@api/utils/errors';
import { retryLatestCourseBuild } from '@api/services/course-build';
import { getLatestCourseBuildSummary } from '@cio/core/services/course-builder/build';

const courseBuildRetryRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 3,
  message: 'Too many retries. Please try again in a few minutes.',
  keyGenerator: (c) => `course_build_retry:${c.get('user')?.id ?? 'unknown'}`
});

/**
 * Website course builds of an organization.
 *
 * GET /organization/course-build/latest — org admin only; the latest build's sources and courses, or null.
 * POST /organization/course-build/retry — org admin only; a new build with the scope of a build that ended without courses.
 */
export const organizationCourseBuildRouter = new Hono()
  .get('/latest', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const summary = await getLatestCourseBuildSummary(orgId);

      return c.json({ success: true as const, data: summary });
    } catch (error) {
      return handleError(c, error, 'Failed to fetch the course build');
    }
  })
  .post('/retry', authMiddleware, orgAdminMiddleware, courseBuildRetryRateLimit, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const user = c.get('user')!;
      const job = await retryLatestCourseBuild(orgId, user.id);

      return c.json({ success: true as const, data: { id: job.id } });
    } catch (error) {
      return handleError(c, error, 'Failed to retry the course build');
    }
  });
