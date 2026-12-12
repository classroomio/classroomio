import * as z from 'zod';

import {
  ENROLLED_KIND_FILTERS,
  ENROLLED_SEARCH_MAX_LENGTH,
  ENROLLED_SORT_BY,
  ENROLLED_SORT_ORDERS,
  ENROLLED_STATUS_FILTERS
} from '../organization/enrolled';

export const ZPublicApiEnrolledQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(ENROLLED_STATUS_FILTERS)
    .default('all')
    .describe(
      'Completed courses and paths are never listed (the learner finds them on the Certificates page in the app), so `completed` is not accepted. Default: all.'
    ),
  kind: z.enum(ENROLLED_KIND_FILTERS).default('all').describe('Default: all.'),
  search: z
    .string()
    .trim()
    .max(ENROLLED_SEARCH_MAX_LENGTH)
    .optional()
    .describe('Matches course titles, path names and the titles of courses in a path.'),
  sort: z
    .enum(ENROLLED_SORT_BY)
    .default('recent')
    .describe(
      'recent = latest progress, with untouched items last; name = title; progress = percent complete; enrolled = when the key creator joined. Default: recent.'
    ),
  order: z
    .enum(ENROLLED_SORT_ORDERS)
    .optional()
    .describe('Default: desc for recent, progress and enrolled; asc for name.')
});
export type TPublicApiEnrolledQuery = z.infer<typeof ZPublicApiEnrolledQuery>;
