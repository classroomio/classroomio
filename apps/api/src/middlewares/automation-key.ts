import { Context, Next } from 'hono';

import type { ContentfulStatusCode } from 'hono/utils/http-status';

import { AppError } from '@api/utils/errors';
import { MCP_CLIENT_HEADER, resolveKeyClientName } from '@api/utils/change-attribution';
import type { ApiErrorResponse } from '@api/utils/errors';

import {
  authenticateOrganizationApiKeyService,
  touchOrganizationApiKeyLastUsedService
} from '@api/services/organization/automation-key';

export const automationKeyMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  try {
    const authHeader = c.req.header('Authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json(
        {
          success: false,
          error: 'Unauthorized',
          code: 'UNAUTHORIZED'
        },
        401
      );
    }

    const apiKey = authHeader.replace('Bearer ', '').trim();
    const automationKey = await authenticateOrganizationApiKeyService(apiKey);

    c.set('automationKey', automationKey);
    c.set('orgId', automationKey.organizationId);
    c.set('actorId', automationKey.createdByProfileId);
    c.set('clientName', resolveKeyClientName(automationKey, c.req.header(MCP_CLIENT_HEADER)));

    await touchOrganizationApiKeyLastUsedService(automationKey);
    await next();
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 403) {
      return c.json(
        { success: false, error: error.message, code: error.code },
        error.statusCode as ContentfulStatusCode
      );
    }

    return c.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Unauthorized',
        code: 'UNAUTHORIZED'
      },
      401
    );
  }
};
