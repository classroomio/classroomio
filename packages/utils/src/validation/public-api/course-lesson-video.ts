import { z } from 'zod';
import { ZLessonVideoLanguage } from '../lesson-video';

export const ZPublicApiLessonVideoBody = z.object({
  language: ZLessonVideoLanguage.default('en'),
  /** Ignores the cached script and generates again. Spends credits even when one exists. */
  force: z.boolean().optional()
});

export const ZPublicApiLessonVideoQuery = z.object({
  language: ZLessonVideoLanguage.default('en'),
  /** `false` collects the whole generation into one JSON response instead of an SSE stream. */
  stream: z.enum(['true', 'false']).optional()
});

export const ZPublicApiLessonVideoClipParam = z.object({
  segmentIndex: z.coerce.number().int().min(0)
});

export const ZPublicApiLessonVideoClip = z.object({
  segmentIndex: z.number().int(),
  durationMs: z.number(),
  words: z.array(z.record(z.string(), z.unknown()))
});

export const ZPublicApiLessonVideoResponse = z.object({
  videoId: z.string(),
  title: z.string(),
  language: z.string(),
  scriptVersion: z.string(),
  createdAt: z.string().optional(),
  cached: z.boolean().optional(),
  narrationCharacters: z.number().optional(),
  costUnits: z.number().optional(),
  script: z.array(z.record(z.string(), z.unknown())),
  clips: z.array(ZPublicApiLessonVideoClip).optional()
});
