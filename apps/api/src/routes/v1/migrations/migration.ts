import { formatMigrationPackageIssues } from '@cio/utils/validation/migration';
import {
  ZPublicApiCreateMigration,
  ZPublicApiAddMigrationStudents,
  ZPublicApiLaunchMigration,
  ZPublicApiMigrationParam,
  ZPublicApiMigrationPlanResponse,
  ZPublicApiMigrationQueuedResponse,
  ZPublicApiMigrationResponse,
  ZPublicApiMigrationsQuery,
  ZPublicApiMigrationSummaryResponse
} from '@cio/utils/validation/public-api';
import type { Context, Next } from 'hono';
import { describeRoute, validator } from 'hono-openapi';

import {
  cancelMigrationService,
  createMigrationService,
  addMigrationStudentsService,
  getMigrationService,
  launchMigrationService,
  listMigrationsService,
  startMigrationService
} from '@api/services/v1/migrations';
import { organizationApiKeyHasScopes } from '@api/services/organization/automation-key';
import { ErrorCodes, handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { errorResponses, itemResponse, jsonResponse, paginatedResponse } from '@api/utils/openapi/responses';
import { MIGRATION_INLINE_MAX_BYTES, MIGRATION_RULE, MIGRATIONS_TAG, migrationForbidden } from './docs';

const MAX_REPORTED_ISSUES = 50;

const tooLarge = (c: Context) =>
  c.json(
    {
      success: false,
      error: 'The migration package is over 5 MB; upload it as a file instead',
      code: ErrorCodes.PAYLOAD_TOO_LARGE
    },
    413
  );

/** Refuses bodies over the inline limit with 413, whether or not the client sent a Content-Length. */
async function limitMigrationBody(c: Context, next: Next) {
  const declared = Number(c.req.header('content-length'));
  if (Number.isFinite(declared) && declared > MIGRATION_INLINE_MAX_BYTES) return tooLarge(c);
  if (!c.req.raw.body) return next();

  const reader = c.req.raw.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MIGRATION_INLINE_MAX_BYTES) {
      await reader.cancel();
      return tooLarge(c);
    }
    chunks.push(value);
  }
  c.req.raw = new Request(c.req.raw, { body: Buffer.concat(chunks), duplex: 'half' } as RequestInit);

  return next();
}

const notFound = { description: 'No migration with this id in your organization' };

/** Launching enrolls students, so the key also needs course:member:write unless it holds public_api:*. */
async function memberWriteScopeMiddleware(c: Context, next: Next) {
  const automationKey = c.get('automationKey');
  const scopes = automationKey?.scopes ?? [];
  if (
    organizationApiKeyHasScopes(scopes, ['public_api:*']) ||
    organizationApiKeyHasScopes(scopes, ['course:member:write'])
  ) {
    return next();
  }

  const isOAuthConnection = Boolean(automationKey?.oauthConsentId);

  return c.json(
    {
      success: false,
      error: isOAuthConnection
        ? 'This connection was not granted the course:member:write permission'
        : 'Automation key is missing required scopes',
      code: isOAuthConnection ? ErrorCodes.INSUFFICIENT_SCOPE : ErrorCodes.FORBIDDEN,
      requiredScope: 'course:member:write'
    },
    403
  );
}

export const v1MigrationRunsRouter = new Hono()
  .post(
    '/',
    describeRoute({
      description: `Plan a package with dryRun, queue a run that writes unpublished drafts and stages students, or analyze uploaded files; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      parameters: [
        {
          name: 'Idempotency-Key',
          in: 'header',
          required: false,
          schema: { type: 'string' },
          description: 'Same as idempotencyKey in the body; if both are sent they must match'
        }
      ],
      responses: {
        200: jsonResponse(
          'dryRun: what a run would do; nothing was written',
          itemResponse(ZPublicApiMigrationPlanResponse)
        ),
        202: jsonResponse(
          'Run queued or, for uploadIds, ANALYZING; a repeated idempotency key returns its run',
          itemResponse(ZPublicApiMigrationQueuedResponse)
        ),
        400: {
          description:
            'Invalid body, or more files than UPLOAD_MAX_MIGRATION_FILES; issues lists problems with their paths'
        },
        401: errorResponses.unauthorized,
        403: migrationForbidden('migration:write'),
        404: { description: 'An uploadId is unknown, or its file has not been uploaded' },
        409: {
          description:
            'IDEMPOTENCY_KEY_REUSED: key used with another package; MIGRATION_RUN_ACTIVE: a run for this source is active; CONFLICT: a file is in another migration'
        },
        413: { description: 'The body is over 5 MB, or a file, or all the files together, are over the upload limits' },
        503: { description: 'Not started; post a package again with a new idempotency key, or upload the files again' }
      }
    }),
    limitMigrationBody,
    validator('json', ZPublicApiCreateMigration, (result, c) => {
      if (result.success) return;

      return c.json(
        {
          success: false,
          error: 'The migration request is not valid',
          code: ErrorCodes.VALIDATION_ERROR,
          issues: formatMigrationPackageIssues({ issues: result.error }).slice(0, MAX_REPORTED_ISSUES)
        },
        400
      );
    }),
    async (c) => {
      try {
        const channel = c.get('automationKey')?.type === 'mcp' ? 'mcp' : 'public_api';
        const result = await createMigrationService(
          c.get('orgId')!,
          c.get('actorId'),
          channel,
          c.req.valid('json'),
          c.req.header('Idempotency-Key')
        );
        if (result.dryRun) return c.json({ success: true, data: result.plan }, 200);

        return c.json({ success: true, data: result.migration }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create migration');
      }
    }
  )
  .get(
    '/',
    describeRoute({
      description: `List your organization's migrations, newest first; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      responses: {
        200: jsonResponse('Migrations', paginatedResponse(ZPublicApiMigrationSummaryResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: migrationForbidden('migration:read')
      }
    }),
    validator('query', ZPublicApiMigrationsQuery),
    async (c) => {
      try {
        const { items, pagination } = await listMigrationsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('query')
        );

        return c.json({ success: true, data: items, pagination }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list migrations');
      }
    }
  )
  .get(
    '/:migrationId',
    describeRoute({
      description: `Get a migration's status, plan, report and launch status; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      responses: {
        200: jsonResponse('The migration', itemResponse(ZPublicApiMigrationResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: migrationForbidden('migration:read'),
        404: notFound
      }
    }),
    validator('param', ZPublicApiMigrationParam),
    async (c) => {
      try {
        const migration = await getMigrationService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: migration }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get migration');
      }
    }
  )
  .post(
    '/:migrationId/cancel',
    describeRoute({
      description: `Stop a migration before its next file or course; what already landed stays; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      responses: {
        200: jsonResponse('Cancel requested', itemResponse(ZPublicApiMigrationResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: migrationForbidden('migration:write'),
        404: notFound,
        409: { description: 'The migration has finished or is already being cancelled' }
      }
    }),
    validator('param', ZPublicApiMigrationParam),
    async (c) => {
      try {
        const migration = await cancelMigrationService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: migration }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to cancel migration');
      }
    }
  )
  .post(
    '/:migrationId/students',
    describeRoute({
      description: `Add students to an analyzed migration; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      responses: {
        200: jsonResponse('Migration with its updated student plan', itemResponse(ZPublicApiMigrationResponse)),
        400: { description: 'Invalid students or a course sourceId not in this migration' },
        401: errorResponses.unauthorized,
        403: migrationForbidden('migration:write'),
        404: notFound,
        409: { description: 'The migration is not analyzed, or the student is already present with different data' }
      }
    }),
    validator('param', ZPublicApiMigrationParam),
    validator('json', ZPublicApiAddMigrationStudents),
    async (c) => {
      try {
        const migration = await addMigrationStudentsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: migration }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to add migration students');
      }
    }
  )
  .post(
    '/:migrationId/start',
    describeRoute({
      description: `Start an analyzed upload: its courses are written as unpublished drafts and its students staged; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      responses: {
        202: jsonResponse('Run queued', itemResponse(ZPublicApiMigrationResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: migrationForbidden('migration:write'),
        404: notFound,
        409: {
          description:
            'CONFLICT: the migration is not ANALYZED or is being cancelled; MIGRATION_RUN_ACTIVE: a run for this source is active'
        },
        503: { description: 'The run could not be started; upload the files again for a new migration' }
      }
    }),
    validator('param', ZPublicApiMigrationParam),
    async (c) => {
      try {
        const migration = await startMigrationService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: migration }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to start migration');
      }
    }
  )
  .post(
    '/:migrationId/launch',
    memberWriteScopeMiddleware,
    describeRoute({
      description: `Publish a finished migration's courses and enroll its staged students, checking seats; ${MIGRATION_RULE}.`,
      tags: [MIGRATIONS_TAG],
      responses: {
        202: jsonResponse(
          'Launch queued; poll the migration for launchStatus',
          itemResponse(ZPublicApiMigrationResponse)
        ),
        400: { description: 'Invalid body, or a course this migration did not import' },
        401: errorResponses.unauthorized,
        403: {
          description: 'The key lacks migration:write or course:member:write, or its creator is not an org admin'
        },
        404: notFound,
        409: {
          description:
            'MIGRATION_NOT_LAUNCHABLE: the run has not finished or imported no course; MIGRATION_LAUNCH_ACTIVE: a launch is running'
        },
        503: { description: 'The launch could not be started; try again' }
      }
    }),
    validator('param', ZPublicApiMigrationParam),
    validator('json', ZPublicApiLaunchMigration),
    async (c) => {
      try {
        const migration = await launchMigrationService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: migration }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to launch migration');
      }
    }
  );
