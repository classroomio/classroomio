import type { Context, Next } from 'hono';
import { ErrorCodes, type ApiErrorResponse } from '@api/utils/errors';
import { isKbAiEnabled } from '@api/utils/kb-ai';

/**
 * Refuses a Knowledge Base AI request with 403 KB_AI_DISABLED while the server switch is off. Mount it before rate
 * limits and usage metering so a refused request costs nothing.
 */
export const kbAiEnabledMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  if (!isKbAiEnabled()) {
    return c.json(
      { success: false, error: 'Knowledge Base AI features are turned off', code: ErrorCodes.KB_AI_DISABLED },
      403
    );
  }

  await next();
};
