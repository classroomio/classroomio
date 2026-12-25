import {
  ENROLLED_DEFAULT_ORDER,
  ENROLLED_SEARCH_MAX_LENGTH,
  ENROLLED_SORT_BY,
  ENROLLED_SORT_ORDERS,
  ENROLLED_STATUS_FILTERS,
  type TEnrolledSortBy,
  type TEnrolledSortOrder,
  type TEnrolledStatusFilter
} from '@cio/utils/validation/organization';
import type { EnrolledQuery } from '$features/lms/utils/types';
import type { MyLearningFilters } from './types';

/** Items per My Learning page; Load more fetches the next page of the same size. */
export const MY_LEARNING_PAGE_SIZE = 12;

/** URL params owned by My Learning's list; merging preserves everything else. */
export const MY_LEARNING_FILTER_PARAM_KEYS = ['search', 'status', 'sort', 'order'] as const;

export const DEFAULT_MY_LEARNING_SORT: TEnrolledSortBy = 'recent';

export const DEFAULT_MY_LEARNING_FILTERS: MyLearningFilters = {
  search: '',
  status: 'all',
  sort: DEFAULT_MY_LEARNING_SORT,
  order: ENROLLED_DEFAULT_ORDER[DEFAULT_MY_LEARNING_SORT]
};

/** Trims a search term and cuts it to the longest term the feed accepts. */
export function clampMyLearningSearch(value: string): string {
  return value.trim().slice(0, ENROLLED_SEARCH_MAX_LENGTH).trim();
}

function isOneOf<T extends string>(values: readonly T[], value: string | null): value is T {
  return value !== null && (values as readonly string[]).includes(value);
}

/**
 * Reads My Learning's filters from the URL. Unknown or missing values fall
 * back to the defaults, and a missing order takes the sort's own direction,
 * so hand-edited URLs never break the list.
 */
export function parseMyLearningFilters(params: URLSearchParams): MyLearningFilters {
  const rawStatus = params.get('status');
  const rawSort = params.get('sort');
  const rawOrder = params.get('order');

  const status: TEnrolledStatusFilter = isOneOf(ENROLLED_STATUS_FILTERS, rawStatus) ? rawStatus : 'all';
  const sort: TEnrolledSortBy = isOneOf(ENROLLED_SORT_BY, rawSort) ? rawSort : DEFAULT_MY_LEARNING_SORT;
  const order: TEnrolledSortOrder = isOneOf(ENROLLED_SORT_ORDERS, rawOrder) ? rawOrder : ENROLLED_DEFAULT_ORDER[sort];

  return { search: clampMyLearningSearch(params.get('search') ?? ''), status, sort, order };
}

/** Serializes filters to URL params, leaving defaults out so clean URLs stay short. */
export function buildMyLearningSearchParams(filters: MyLearningFilters): URLSearchParams {
  const params = new URLSearchParams();
  const search = clampMyLearningSearch(filters.search);

  if (search) params.set('search', search);
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.sort !== DEFAULT_MY_LEARNING_SORT) params.set('sort', filters.sort);
  if (filters.order !== ENROLLED_DEFAULT_ORDER[filters.sort]) params.set('order', filters.order);

  return params;
}

/** Merges filters into the current URL params, keeping unrelated keys and dropping cleared filters. */
export function mergeMyLearningSearchParams(current: URLSearchParams, filters: MyLearningFilters): URLSearchParams {
  const merged = new URLSearchParams(current);

  for (const key of MY_LEARNING_FILTER_PARAM_KEYS) {
    merged.delete(key);
  }

  for (const [key, value] of buildMyLearningSearchParams(filters)) {
    merged.set(key, value);
  }

  return merged;
}

/** True when the status or sort differs from its default. Search has its own clear control. */
export function hasActiveMyLearningFilters(filters: MyLearningFilters): boolean {
  return (
    filters.status !== 'all' ||
    filters.sort !== DEFAULT_MY_LEARNING_SORT ||
    filters.order !== ENROLLED_DEFAULT_ORDER[filters.sort]
  );
}

/** True when nothing narrows the list, so an empty result means the learner has nothing unfinished. */
export function isUnfilteredMyLearning(filters: MyLearningFilters): boolean {
  return filters.search.trim() === '' && filters.status === 'all';
}

/** The feed query for My Learning's first page under these filters. */
export function toEnrolledQuery(filters: MyLearningFilters): EnrolledQuery {
  const search = clampMyLearningSearch(filters.search);

  return {
    limit: MY_LEARNING_PAGE_SIZE,
    status: filters.status,
    sort: filters.sort,
    order: filters.order,
    ...(search ? { search } : {})
  };
}
