import type { Context } from 'hono';

import { AppError, ErrorCodes, handleError } from '@api/utils/errors';

/**
 * A 501 keeps its own message, so an instance without the video service says the feature is not
 * available where the generic 5xx handler would replace it with a fallback.
 */
export function handleLessonVideoError(c: Context, error: unknown, fallback: string) {
  if (error instanceof AppError && error.code === ErrorCodes.LESSON_VIDEO_UNAVAILABLE) {
    return c.json({ success: false as const, error: error.message, code: error.code }, 501);
  }

  return handleError(c, error, fallback);
}
