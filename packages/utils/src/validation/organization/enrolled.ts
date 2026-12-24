import * as z from 'zod';

export const ENROLLED_STATUS_FILTERS = ['all', 'not_started', 'in_progress'] as const;
export type TEnrolledStatusFilter = (typeof ENROLLED_STATUS_FILTERS)[number];

export const ENROLLED_KIND_FILTERS = ['all', 'course', 'learning_path'] as const;
export type TEnrolledKindFilter = (typeof ENROLLED_KIND_FILTERS)[number];

/**
 * `recent` orders by the learner's latest progress, `name` by title, `progress`
 * by percent complete and `enrolled` by when the learner joined.
 */
export const ENROLLED_SORT_BY = ['recent', 'name', 'progress', 'enrolled', 'due'] as const;
export type TEnrolledSortBy = (typeof ENROLLED_SORT_BY)[number];

export const ENROLLED_SORT_ORDERS = ['asc', 'desc'] as const;
export type TEnrolledSortOrder = (typeof ENROLLED_SORT_ORDERS)[number];

/** The direction each sort uses when the caller names none. */
export const ENROLLED_DEFAULT_ORDER: Record<TEnrolledSortBy, TEnrolledSortOrder> = {
  recent: 'desc',
  name: 'asc',
  progress: 'desc',
  enrolled: 'desc',
  due: 'asc'
};

/** The longest search term the learner feed accepts, after trimming. */
export const ENROLLED_SEARCH_MAX_LENGTH = 200;

export const ZEnrolledFeedFilters = z.object({
  status: z.enum(ENROLLED_STATUS_FILTERS).default('all'),
  kind: z.enum(ENROLLED_KIND_FILTERS).default('all'),
  search: z.string().trim().max(ENROLLED_SEARCH_MAX_LENGTH).optional(),
  sort: z.enum(ENROLLED_SORT_BY).default('recent'),
  order: z.enum(ENROLLED_SORT_ORDERS).optional()
});

export const ZGetEnrolled = ZEnrolledFeedFilters.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12)
});

export type TGetEnrolled = z.infer<typeof ZGetEnrolled>;
