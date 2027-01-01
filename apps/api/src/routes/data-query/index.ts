import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';

import { DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
import { ZDataQueryExportRequest, ZDataQueryRequest } from '@cio/utils/validation/data-query';

import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { dataExportResponse } from '@api/routes/v1/data';
import { DATA_QUERY_CACHE_CONTROL } from '@api/routes/v1/data/docs';
import {
  exportDataQueryService,
  getDashboardDataQueryPrincipal,
  getDataQuerySchemaService,
  logDashboardDataExport,
  runDataQueryService,
  toDataQueryErrorReply
} from '@api/services/data-query';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { userKeyGenerator } from '@api/utils/redis/key-generators';

const WINDOW_MS = 60_000;

const dashboardQueryRateLimit = createRateLimiter({
  windowMs: WINDOW_MS,
  maxRequests: DATA_QUERY_LIMITS.queriesPerMinutePerDashboardUser,
  message: 'Too many data queries. Please try again shortly.',
  failClosed: true,
  keyGenerator: (c) => `data_query_dashboard:${userKeyGenerator(c)}`
});

const dashboardExportRateLimit = createRateLimiter({
  windowMs: WINDOW_MS,
  maxRequests: DATA_QUERY_LIMITS.exportsPerMinute,
  message: 'Too many data exports. Please try again shortly.',
  failClosed: true,
  keyGenerator: (c) => `data_export_dashboard:${userKeyGenerator(c)}`
});

function errorResponse(c: Context, error: unknown, fallbackMessage: string) {
  const reply = toDataQueryErrorReply(error);
  if (!reply) return handleError(c, error, fallbackMessage);

  if (reply.body.retryAfterSeconds) c.header('Retry-After', String(reply.body.retryAfterSeconds));
  return c.json(reply.body, reply.status);
}

/** The Automation → Data playground: the public API's data query service, as the signed-in org admin. */
export const dataQueryRouter = new Hono()
  .get('/schema', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const principal = await getDashboardDataQueryPrincipal(c.req.header('cio-org-id')!, c.get('user')!.id);
      const schema = await getDataQuerySchemaService(principal);

      c.header('Cache-Control', DATA_QUERY_CACHE_CONTROL);
      return c.json({ success: true, data: schema }, 200);
    } catch (error) {
      return errorResponse(c, error, 'Failed to load the data query schema');
    }
  })
  .post(
    '/query',
    authMiddleware,
    orgAdminMiddleware,
    dashboardQueryRateLimit,
    zValidator('json', ZDataQueryRequest),
    async (c) => {
      try {
        const principal = await getDashboardDataQueryPrincipal(c.req.header('cio-org-id')!, c.get('user')!.id);
        const result = await runDataQueryService(principal, c.req.valid('json'), c.req.raw.signal);

        c.header('Cache-Control', DATA_QUERY_CACHE_CONTROL);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return errorResponse(c, error, 'Failed to run the data query');
      }
    }
  )
  .post(
    '/export',
    authMiddleware,
    orgAdminMiddleware,
    dashboardExportRateLimit,
    zValidator('json', ZDataQueryExportRequest),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const actorId = c.get('user')!.id;
        const principal = await getDashboardDataQueryPrincipal(orgId, actorId);
        const result = await exportDataQueryService(principal, c.req.valid('json').query, c.req.raw.signal);

        await logDashboardDataExport({ orgId, actorId, queryHash: result.queryHash, rowCount: result.rowCount });

        return dataExportResponse(c, result);
      } catch (error) {
        return errorResponse(c, error, 'Failed to export the data query');
      }
    }
  );
