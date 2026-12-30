import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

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

/** Answers for a video that could not be read, and still says which one it is and whether a new one is being made. */
export async function handleUnreadableLessonVideo(
  c: Context,
  unreadable: { error: unknown; videoId: string | null; languagesBeingMade: string[] },
  fallback: string
) {
  const { videoId, languagesBeingMade } = unreadable;
  const answer = handleLessonVideoError(c, unreadable.error, fallback);
  const { error, code } = (await answer.json()) as { error: string; code: string };

  return c.json(
    { success: false as const, error, code, videoId, languagesBeingMade },
    answer.status as ContentfulStatusCode
  );
}
