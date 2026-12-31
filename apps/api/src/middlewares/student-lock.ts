import type { Context, Next } from 'hono';

import { handleError } from '@api/utils/errors';
import {
  assertCourseOpenToViewerById,
  assertOrgOpenToViewer,
  assertSiteOpenToViewer
} from '@api/services/account/student-lock';
import { isValidUuid } from '@cio/utils/validation';

const COURSE_PATH_PATTERN = /^\/course\/([^/]+)/;

/**
 * Refuses learners of a child academy whose student lock date has passed. Runs on every request that names an academy
 * through the `cio-org-id` header (members only: anyone else is rejected by the route's own membership check) or an
 * org site `siteName` / `organizationId` query, and on every `/course/:courseId` route, so a learner cannot reach a locked academy by omitting the academy header. Admins and tutors, and the parent academy, are never affected.
 */
export async function studentLockGate(c: Context, next: Next) {
  try {
    const orgRoles = (c.get('orgRoles') as Record<string, number> | undefined) ?? {};
    const headerOrgId = c.req.header('cio-org-id');

    if (headerOrgId && isValidUuid(headerOrgId) && orgRoles[headerOrgId] !== undefined) {
      await assertOrgOpenToViewer(headerOrgId, orgRoles[headerOrgId]);
    }

    const queryOrgId = c.req.query('organizationId');
    if (queryOrgId && isValidUuid(queryOrgId)) {
      await assertOrgOpenToViewer(queryOrgId, orgRoles[queryOrgId]);
    }

    const courseId = c.req.path.match(COURSE_PATH_PATTERN)?.[1];
    const isAutomationCaller = !c.get('user') && Boolean(c.req.header('Authorization')?.startsWith('Bearer '));
    if (courseId && isValidUuid(courseId) && !isAutomationCaller) {
      await assertCourseOpenToViewerById(courseId, orgRoles);
    }

    const siteName = c.req.query('siteName');
    if (siteName) {
      await assertSiteOpenToViewer(siteName, orgRoles);
    }
  } catch (error) {
    return handleError(c, error, 'Failed to verify academy access');
  }

  await next();
}
