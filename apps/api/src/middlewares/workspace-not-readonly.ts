import { Context, Next } from 'hono';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { isOrganizationReadOnly } from '@cio/db/queries/account';
import { isValidUuid } from '@cio/utils/validation';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PREFIXES = ['/account', '/internal', '/api/auth', '/onboarding'];

function resolveVerifiedOrgId(c: Context): string | null {
  const keyOrgId = c.get('orgId') as string | undefined;
  if (keyOrgId) return keyOrgId;

  const headerOrgId = c.req.header('cio-org-id');
  const orgRoles = (c.get('orgRoles') as Record<string, number> | undefined) ?? {};

  if (!headerOrgId || !isValidUuid(headerOrgId) || orgRoles[headerOrgId] === undefined) return null;

  return headerOrgId;
}

/**
 * Blocks mutating requests on workspaces flagged read-only by the multi-workspace downgrade grace job.
 * Only an org id proven by the session roles or the API key is checked; a lookup failure rejects the request.
 */
export const workspaceNotReadOnlyMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  if (READ_METHODS.has(c.req.method.toUpperCase())) return next();

  if (EXEMPT_PREFIXES.some((prefix) => c.req.path.startsWith(prefix))) return next();

  const orgId = resolveVerifiedOrgId(c);
  if (!orgId) return next();

  let readOnly: boolean;
  try {
    readOnly = await isOrganizationReadOnly(orgId);
  } catch (error) {
    console.error('workspaceNotReadOnlyMiddleware error:', error);

    return c.json({ success: false, error: 'Failed to verify workspace state', code: ErrorCodes.INTERNAL_ERROR }, 500);
  }

  if (readOnly) {
    return c.json(
      {
        success: false,
        error: 'Workspace is read-only while account is over plan limits',
        code: ErrorCodes.WORKSPACE_READ_ONLY
      },
      403
    );
  }

  return next();
};
