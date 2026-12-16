import { Context, Next } from 'hono';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { verifyIntegrityJobToken } from '@cio/core/services/integrity/engine-token';

/**
 * Authenticates the integrity engine for one check run. The token names the check, its organization and
 * the run, so the callback never takes any of them from the request. A user session is never accepted.
 */
export const integrityJobMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) {
    return c.json({ success: false, error: 'Unauthorized', code: ErrorCodes.UNAUTHORIZED }, 401);
  }

  const verified = verifyIntegrityJobToken(header.slice('Bearer '.length));
  if (!verified) {
    return c.json({ success: false, error: 'Invalid or expired job token', code: ErrorCodes.UNAUTHORIZED }, 401);
  }

  c.set('orgId', verified.organizationId);
  c.set('integrityJob', { checkId: verified.checkId, runId: verified.runId });

  return next();
};
