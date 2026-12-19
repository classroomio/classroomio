import type { Context } from 'hono';

import { AppError, ErrorCodes, handleError } from '@api/utils/errors';

import { LESSON_VIDEO_PROTOCOL_PATH } from './config';

/**
 * A 501 keeps its own message and names the protocol document: it tells a self-hoster which
 * environment variables to set, where the generic 5xx handler would replace it with a fallback.
 */
export function handleLessonVideoError(c: Context, error: unknown, fallback: string) {
  if (error instanceof AppError && error.code === ErrorCodes.LESSON_VIDEO_UNAVAILABLE) {
    return c.json(
      { success: false as const, error: error.message, code: error.code, docs: LESSON_VIDEO_PROTOCOL_PATH },
      501
    );
  }

  return handleError(c, error, fallback);
}
