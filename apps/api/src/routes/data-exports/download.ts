import {
  authorizeDataExportLink,
  consumeDataExportLink,
  exportDataQueryService,
  logDataExport,
  peekDataExportLink
} from '@api/services/data-query';
import { ERROR_MESSAGES, RATE_LIMIT_HEADERS } from '@api/constants/rate-limiter';
import { ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { DATA_QUERY_CACHE_CONTROL } from '@api/routes/v1/data/docs';
import { dataExportResponse, dataQueryErrorResponse } from '@api/routes/v1/data';
import { dataExportDownloadIpRateLimit, takeDataExportBudget } from '@api/routes/v1/data/rate-limits';

/**
 * Downloads an export link made by POST /public-api/v1/data/export/link. The link is the credential, so this is the
 * one route that skips key auth: it works once, within 10 minutes, and only while its key is active, still holds
 * data:read and its creator is still an org admin. Unknown, used, expired and no-longer-authorized links all get the
 * same 404.
 */
export const dataExportDownloadRouter = new Hono()
  .use('*', async (c, next) => {
    c.header('Cache-Control', DATA_QUERY_CACHE_CONTROL);
    c.header('Referrer-Policy', 'no-referrer');
    await next();
  })
  .use('*', dataExportDownloadIpRateLimit)
  .get('/:token', async (c) => {
    const gone = () =>
      c.json(
        { success: false, error: 'This download link has expired or was already used.', code: ErrorCodes.NOT_FOUND },
        404
      );

    try {
      const token = c.req.param('token');
      const pending = await peekDataExportLink(token);
      if (!pending) return gone();

      // Checked before the link is used up, so a download refused for the budget can be retried.
      const budget = await takeDataExportBudget(pending.keyId);
      if ('unavailable' in budget) {
        return c.json(
          {
            success: false,
            error: 'Rate limit could not be checked. Please try again later.',
            code: ErrorCodes.RATE_LIMIT_UNAVAILABLE
          },
          503
        );
      }
      if (!budget.allowed) {
        // The same body every other rate limit returns.
        c.header(RATE_LIMIT_HEADERS.RETRY_AFTER, String(budget.retryAfterSeconds));
        return c.json(
          {
            error: ERROR_MESSAGES.RATE_LIMIT_EXCEEDED,
            message: 'Too many data exports. Please try again shortly.',
            retryAfter: budget.retryAfterSeconds
          },
          429
        );
      }

      const link = await consumeDataExportLink(token);
      if (!link) return gone();

      const authorized = await authorizeDataExportLink(link);
      if (!authorized) return gone();

      const result = await exportDataQueryService(authorized.principal, link.query, c.req.raw.signal);
      await logDataExport({
        automationKey: authorized.key,
        clientName: null,
        method: c.req.method,
        route: c.req.routePath,
        queryHash: result.queryHash,
        rowCount: result.rowCount
      });

      return dataExportResponse(c, result);
    } catch (error) {
      return dataQueryErrorResponse(c, error, 'Failed to export the data query');
    }
  });
