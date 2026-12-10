import * as z from 'zod';

import { FEATURED_LEARNING_PATH_LIMIT } from '../learning-path/learning-path';

export const ZPublicApiSetFeaturedCourses = z.object({
  courseIds: z
    .array(z.string().uuid())
    .max(4)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Course ids must be unique' })
    .describe(
      'Published courses to show first, in this order (at most 4). Replaces the current list; an empty array clears it, so courses show newest first'
    )
});
export type TPublicApiSetFeaturedCourses = z.infer<typeof ZPublicApiSetFeaturedCourses>;

export const ZPublicApiSetFeaturedLearningPaths = z.object({
  learningPathIds: z
    .array(z.string().uuid())
    .max(FEATURED_LEARNING_PATH_LIMIT)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Learning path ids must be unique' })
    .describe(
      'Published, non-private learning paths to show first, in this order (at most 4). Replaces the current list; an empty array clears it, so learning paths show newest first'
    )
});
export type TPublicApiSetFeaturedLearningPaths = z.infer<typeof ZPublicApiSetFeaturedLearningPaths>;
