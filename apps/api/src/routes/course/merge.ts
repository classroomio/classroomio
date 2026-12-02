import {
  ZCourseGetBySlugParam,
  ZCourseMergeParam,
  ZCourseMergePlanRequest,
  ZCourseUpdateParam,
  ZStartCourseMerge
} from '@cio/utils/validation/course';
import { zValidator } from '@hono/zod-validator';

import { Hono } from '@api/utils/hono';
import { handleError } from '@api/utils/errors';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import {
  getCourseMergeHistory,
  getMergedCourseRedirect,
  getCourseMergePlan,
  getCourseMergeRevertPreview,
  getCourseMergeStatus,
  getCourseMergeSuggestions,
  startCourseMerge,
  startCourseMergeRevert
} from '@api/services/course/merge';

/** Course merging: fold copies of a course into one course with a cohort per copy. Org admins only. */
export const courseMergeRouter = new Hono()
  /**
   * GET /course/merge/redirect/:slug
   * Public: where an archived copy's old course URL now points, or null.
   */
  .get('/redirect/:slug', zValidator('param', ZCourseGetBySlugParam), async (c) => {
    try {
      const target = await getMergedCourseRedirect(c.req.valid('param').slug);

      return c.json({ success: true, data: target }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to resolve course');
    }
  })
  .get('/suggestions', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const organizationId = c.req.header('cio-org-id')!;
      const suggestions = await getCourseMergeSuggestions(organizationId);

      return c.json({ success: true, data: suggestions }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to find courses to merge');
    }
  })
  .post('/plan', authMiddleware, orgAdminMiddleware, zValidator('json', ZCourseMergePlanRequest), async (c) => {
    try {
      const organizationId = c.req.header('cio-org-id')!;
      const plan = await getCourseMergePlan(organizationId, c.req.valid('json'));

      return c.json({ success: true, data: plan }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to plan the merge');
    }
  })
  .post('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZStartCourseMerge), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.req.header('cio-org-id')!;
      const merge = await startCourseMerge(organizationId, user.id, c.req.valid('json'));

      return c.json({ success: true, data: merge }, 202);
    } catch (error) {
      return handleError(c, error, 'Failed to start the merge');
    }
  })
  .get('/course/:courseId', authMiddleware, orgAdminMiddleware, zValidator('param', ZCourseUpdateParam), async (c) => {
    try {
      const organizationId = c.req.header('cio-org-id')!;
      const { courseId } = c.req.valid('param');
      const history = await getCourseMergeHistory(organizationId, courseId);

      return c.json({ success: true, data: history }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load merge history');
    }
  })
  .get('/:mergeId', authMiddleware, orgAdminMiddleware, zValidator('param', ZCourseMergeParam), async (c) => {
    try {
      const organizationId = c.req.header('cio-org-id')!;
      const merge = await getCourseMergeStatus(organizationId, c.req.valid('param').mergeId);

      return c.json({ success: true, data: merge }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load the merge');
    }
  })
  .get(
    '/:mergeId/revert-preview',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZCourseMergeParam),
    async (c) => {
      try {
        const organizationId = c.req.header('cio-org-id')!;
        const preview = await getCourseMergeRevertPreview(organizationId, c.req.valid('param').mergeId);

        return c.json({ success: true, data: preview }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to preview the undo');
      }
    }
  )
  .post('/:mergeId/revert', authMiddleware, orgAdminMiddleware, zValidator('param', ZCourseMergeParam), async (c) => {
    try {
      const user = c.get('user')!;
      const organizationId = c.req.header('cio-org-id')!;
      const merge = await startCourseMergeRevert(organizationId, c.req.valid('param').mergeId, user.id);

      return c.json({ success: true, data: merge }, 202);
    } catch (error) {
      return handleError(c, error, 'Failed to undo the merge');
    }
  });
