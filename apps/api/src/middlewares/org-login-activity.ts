import type { Context, Next } from 'hono';

import type { AuthSession } from '@api/types/auth';
import { trackOrgLogin } from '@api/services/tracking/org-login';
import { isValidUuid } from '@cio/utils/validation';

/**
 * Records the signed-in member's login in the organization named by the `cio-org-id` header.
 * Skips organizations the user is not an active member of; never blocks the request.
 */
export async function orgLoginActivity(c: Context<AuthSession>, next: Next) {
  const user = c.get('user');
  const session = c.get('session');
  const organizationId = c.req.header('cio-org-id');

  const isMemberRequest =
    !!user &&
    !!session &&
    !!organizationId &&
    isValidUuid(organizationId) &&
    c.get('orgRoles')?.[organizationId] !== undefined;

  if (isMemberRequest) {
    void trackOrgLogin(organizationId, user.id);
  }

  await next();
}
