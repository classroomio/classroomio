import type { Context, Next } from 'hono';
import { ErrorCodes, type ApiErrorResponse } from '@api/utils/errors';
import { isKbAskAiEnabled } from '@api/utils/kb-ask-ai';

/**
 * Refuses a help-site Ask AI request from a visitor who is not signed in while the server switch is off. Mount it
 * before rate limits so a refused question costs nothing.
 */
export const kbSiteAskAiGuestMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  if (!isKbAskAiEnabled() && !c.get('user')) {
    return c.json(
      {
        success: false,
        error: 'Ask AI is temporarily unavailable to visitors who are not signed in',
        code: ErrorCodes.KB_ASK_AI_UNAVAILABLE
      },
      403
    );
  }

  await next();
};
