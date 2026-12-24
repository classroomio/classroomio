import { untrack } from 'svelte';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import type { ListScope } from '$lib/utils/functions/list-scope';
import type {
  GetEnrolledRequest,
  EnrolledCounts,
  EnrolledItems,
  EnrolledPagination,
  EnrolledQuery
} from '../utils/types';

function toRequestQuery(query: EnrolledQuery): Record<string, string> {
  const requestQuery: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') requestQuery[key] = String(value);
  }

  return requestQuery;
}

/** The `ListScope.query` key a feed records for `query`: its non-empty fields as a URL query string. */
export function toEnrolledScopeQuery(query: EnrolledQuery): string {
  const requestQuery = toRequestQuery(query);

  return new URLSearchParams(requestQuery).toString();
}

/**
 * One server-ordered list over the student's learning feed: their unfinished
 * courses and learning paths. Each surface that shows the feed owns an
 * instance, so My Learning, its hero and Home never overwrite each other.
 */
export class EnrolledFeed extends BaseApiWithErrors {
  /** Null until the first page for the current organization arrives. */
  items = $state<EnrolledItems | null>(null);
  pagination = $state<EnrolledPagination | null>(null);
  counts = $state<EnrolledCounts | null>(null);
  loadFailed = $state(false);
  /** True while the first page of the current query is in flight. */
  isLoadingFirstPage = $state(false);
  isLoadingMore = $state(false);
  /** True when the last Load more request failed; the loaded items stay. */
  loadMoreFailed = $state(false);
  /** The organization and query the stored items were loaded with. */
  scope = $state<ListScope | null>(null);

  private query: EnrolledQuery = {};
  private requestSeq = 0;

  get hasMore(): boolean {
    return !!this.pagination && this.pagination.page < this.pagination.totalPages;
  }

  /**
   * Loads the first page for a query and replaces the list. Only the newest
   * request writes state. Items from another organization are dropped at once;
   * items for the same organization stay on screen until the new page arrives.
   * A failure keeps them and sets `loadFailed`. Every page request names
   * `orgId`, whichever organization the app switches to meanwhile. Reads none
   * of the feed's state tracked, so an `$effect` that calls it does not run
   * again when it settles.
   */
  async load(orgId: string, query: EnrolledQuery = {}): Promise<void> {
    const seq = ++this.requestSeq;
    const firstPageQuery = { ...query, page: 1 };
    const scopeQuery = toEnrolledScopeQuery(query);
    const requestScope: ListScope = { orgId, query: scopeQuery };

    const loadedOrgId = untrack(() => this.scope?.orgId);
    if (loadedOrgId !== orgId) {
      this.items = null;
      this.pagination = null;
      this.counts = null;
      this.loadFailed = false;
    }

    this.query = firstPageQuery;
    this.isLoadingMore = false;
    this.loadMoreFailed = false;
    this.isLoadingFirstPage = true;

    const response = await this.fetchPage(orgId, firstPageQuery);
    if (seq !== this.requestSeq) return;

    this.isLoadingFirstPage = false;
    if (!response) {
      this.loadFailed = true;
      return;
    }

    this.items = response.data;
    this.pagination = response.pagination;
    this.counts = response.counts;
    this.scope = requestScope;
    this.loadFailed = false;
  }

  /** Reloads the first page with the query and organization last loaded; does nothing before the first load. */
  async refresh(): Promise<void> {
    const loadedScope = this.scope;
    if (!loadedScope) return;

    await this.load(loadedScope.orgId, this.query);
  }

  /**
   * Appends the next page of the current query. Does nothing while the first
   * page of a new query is loading, since the stored pagination still belongs
   * to the previous query. An item already listed is skipped, since progress
   * made meanwhile can move it to a later page. A failure keeps the loaded
   * items and sets `loadMoreFailed`; calling again retries the same page.
   */
  async loadMore(): Promise<void> {
    const loadedScope = this.scope;
    if (!loadedScope || !this.pagination || !this.items) return;
    if (this.isLoadingFirstPage || !this.hasMore || this.isLoadingMore) return;

    const seq = this.requestSeq;
    const nextPageQuery = { ...this.query, page: this.pagination.page + 1 };
    this.isLoadingMore = true;
    this.loadMoreFailed = false;

    try {
      const response = await this.fetchPage(loadedScope.orgId, nextPageQuery);
      if (seq !== this.requestSeq) return;

      if (!response) {
        this.loadMoreFailed = true;
        return;
      }

      const listedKeys = new Set(this.items.map((item) => `${item.kind}:${item.data.id}`));
      const newItems = response.data.filter((item) => !listedKeys.has(`${item.kind}:${item.data.id}`));
      this.items = [...this.items, ...newItems];
      this.pagination = response.pagination;
      this.counts = response.counts;
    } finally {
      if (seq === this.requestSeq) this.isLoadingMore = false;
    }
  }

  private async fetchPage(orgId: string, query: EnrolledQuery) {
    const requestQuery = toRequestQuery(query);
    const headers = { 'cio-org-id': orgId };

    return this.execute<GetEnrolledRequest>({
      requestFn: () => classroomio.organization.enrolled.$get({ query: requestQuery }, { headers }),
      logContext: 'fetching enrolled'
    });
  }
}

/** My Learning's list. */
export const myLearningFeed = new EnrolledFeed();

/** My Learning's "Currently learning" hero: the latest unfinished item in progress. */
export const currentlyLearningFeed = new EnrolledFeed();

/** Home's "Currently learning" cards. */
export const homeFeed = new EnrolledFeed();
