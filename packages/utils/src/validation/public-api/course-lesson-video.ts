import { z } from 'zod';
import { ZLessonVideoExplainBody, ZLessonVideoQuery } from '../lesson-video';

export const ZPublicApiLessonVideoBody = ZLessonVideoExplainBody;

export const ZPublicApiLessonVideoQuery = ZLessonVideoQuery.extend({
  /** `false` collects the generation into one JSON document instead of an SSE stream. */
  stream: z.enum(['true', 'false']).optional()
});

export const ZPublicApiLessonVideoPlayback = z.object({
  token: z.string(),
  playerUrl: z.string(),
  expiresAt: z.string()
});

export const ZPublicApiLessonVideoResponse = z.object({
  videoId: z.string(),
  status: z.enum(['draft', 'published']),
  language: z.string(),
  playerOrigin: z.string(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  cached: z.boolean().optional(),
  metered: z.boolean().optional(),
  playback: ZPublicApiLessonVideoPlayback.optional()
});

export const ZPublicApiLessonVideoDeleted = z.object({
  videoId: z.string(),
  deleted: z.literal(true)
});
