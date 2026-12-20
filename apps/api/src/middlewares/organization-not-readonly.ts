import { Context, Next } from 'hono';

import * as schema from '@db/schema';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { db } from '@cio/db/drizzle';
import { eq } from 'drizzle-orm';

/**
 * Blocks mutating requests on organizations flagged read-only by the
 * multi-organization downgrade grace job. Read methods always pass through.
 */
export const organizationNotReadOnlyMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    await next();
    return;
  }

  const orgId = c.req.header('cio-org-id');
  if (!orgId) {
    await next();
    return;
  }

  try {
    const [row] = await db
      .select({ readOnlyUntil: schema.organization.readOnlyUntil })
      .from(schema.organization)
      .where(eq(schema.organization.id, orgId))
      .limit(1);

    if (row?.readOnlyUntil && new Date(row.readOnlyUntil) > new Date()) {
      return c.json(
        {
          success: false,
          error: 'Organization is read-only while account is over plan limits',
          code: ErrorCodes.ORGANIZATION_READ_ONLY
        },
        403
      );
    }
  } catch (error) {
    console.error('organizationNotReadOnlyMiddleware error:', error);
  }

  await next();
};
