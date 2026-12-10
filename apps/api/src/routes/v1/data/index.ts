import type { Context } from 'hono';
import { describeRoute, validator } from 'hono-openapi';

import { DATA_QUERY_CATALOG_VERSION, DATA_QUERY_CATALOG_VERSION_HEADER } from '@cio/utils/constants/data-query';
import {
  ZDataQueryExportLinkResponse,
  ZDataQueryExportRequest,
  ZDataQueryRequest,
  ZDataQueryResponse,
  ZDataQuerySchemaResponse
} from '@cio/utils/validation/data-query';

import {
  createDataExportLinkService,
  exportDataQueryService,
  getDataQuerySchemaService,
  getKeyDataQueryPrincipal,
  logDataExport,
  runDataQueryService,
  toDataQueryErrorReply,
  type DataQueryExport
} from '@api/services/data-query';
import { handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { DATA_QUERY_CACHE_CONTROL, DATA_QUERY_CSV_RESPONSE, DATA_QUERY_TAG, dataQueryErrorResponses } from './docs';
import { dataExportRateLimit, dataQueryRateLimit } from './rate-limits';

/** Answers a query language or data query error with its typed body, and anything else with the generic handler. */
export function dataQueryErrorResponse(c: Context, error: unknown, fallbackMessage: string) {
  const reply = toDataQueryErrorReply(error);
  if (!reply) return handlePublicApiError(c, error, fallbackMessage);

  if (reply.body.retryAfterSeconds) c.header('Retry-After', String(reply.body.retryAfterSeconds));
  return c.json(reply.body, reply.status);
}

/** The CSV response every export returns. */
export function dataExportResponse(c: Context, result: DataQueryExport) {
  return c.body(result.csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="data-export-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': DATA_QUERY_CACHE_CONTROL,
    [DATA_QUERY_CATALOG_VERSION_HEADER]: DATA_QUERY_CATALOG_VERSION,
    'CIO-Truncated': String(result.truncated)
  });
}

export const v1DataRouter = new Hono()
  .get(
    '/schema',
    describeRoute({
      description: 'List the datasets and columns you can query, marking those your scopes cannot read.',
      tags: [DATA_QUERY_TAG],
      responses: {
        200: jsonResponse('Schema returned successfully', itemResponse(ZDataQuerySchemaResponse)),
        401: dataQueryErrorResponses[401],
        403: dataQueryErrorResponses[403],
        429: dataQueryErrorResponses[429]
      }
    }),
    async (c) => {
      try {
        const principal = getKeyDataQueryPrincipal(c.get('automationKey')!);
        const schema = await getDataQuerySchemaService(principal);

        c.header('Cache-Control', DATA_QUERY_CACHE_CONTROL);
        return c.json({ success: true, data: schema }, 200);
      } catch (error) {
        return dataQueryErrorResponse(c, error, 'Failed to load the data query schema');
      }
    }
  )
  .post(
    '/query',
    describeRoute({
      description: 'Run one read-only CIOQL query and get up to 1,000 rows.',
      tags: [DATA_QUERY_TAG],
      responses: {
        200: jsonResponse('Query ran; truncated says whether more rows matched', itemResponse(ZDataQueryResponse)),
        ...dataQueryErrorResponses
      }
    }),
    dataQueryRateLimit,
    validator('json', ZDataQueryRequest),
    async (c) => {
      try {
        const principal = getKeyDataQueryPrincipal(c.get('automationKey')!);
        const result = await runDataQueryService(principal, c.req.valid('json'), c.req.raw.signal);

        c.header('Cache-Control', DATA_QUERY_CACHE_CONTROL);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return dataQueryErrorResponse(c, error, 'Failed to run the data query');
      }
    }
  )
  .post(
    '/export',
    describeRoute({
      description: 'Run one CIOQL query and download up to 50,000 rows as CSV.',
      tags: [DATA_QUERY_TAG],
      responses: { 200: DATA_QUERY_CSV_RESPONSE, ...dataQueryErrorResponses }
    }),
    dataExportRateLimit,
    validator('json', ZDataQueryExportRequest),
    async (c) => {
      try {
        const automationKey = c.get('automationKey')!;
        const result = await exportDataQueryService(
          getKeyDataQueryPrincipal(automationKey),
          c.req.valid('json').query,
          c.req.raw.signal
        );

        await logDataExport({
          automationKey,
          oauthClientId: c.get('oauthClientId'),
          clientName: c.get('clientName') ?? null,
          method: c.req.method,
          route: c.req.routePath,
          queryHash: result.queryHash,
          rowCount: result.rowCount
        });

        return dataExportResponse(c, result);
      } catch (error) {
        return dataQueryErrorResponse(c, error, 'Failed to export the data query');
      }
    }
  )
  .post(
    '/export/link',
    describeRoute({
      description: 'Check a CIOQL query and get a link that downloads it as CSV once, within 10 minutes.',
      tags: [DATA_QUERY_TAG],
      responses: {
        200: jsonResponse('Link created', itemResponse(ZDataQueryExportLinkResponse)),
        ...dataQueryErrorResponses
      }
    }),
    dataQueryRateLimit,
    validator('json', ZDataQueryExportRequest),
    async (c) => {
      try {
        const link = await createDataExportLinkService(c.get('automationKey')!, c.req.valid('json').query);

        c.header('Cache-Control', DATA_QUERY_CACHE_CONTROL);
        return c.json({ success: true, data: link }, 200);
      } catch (error) {
        return dataQueryErrorResponse(c, error, 'Failed to create the export link');
      }
    }
  );
