import { beforeEach, describe, expect, it, vi } from 'vitest';

const { enrolledGet } = vi.hoisted(() => ({ enrolledGet: vi.fn() }));

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    errors: Record<string, string> = {};

    async execute({ requestFn }: { requestFn: () => Promise<{ json: () => Promise<unknown> }> }) {
      const response = await requestFn();
      const result = (await response.json()) as { success: boolean };

      return result.success ? result : undefined;
    }
  }

  return { BaseApiWithErrors, classroomio: { organization: { enrolled: { $get: enrolledGet } } } };
});

import { EnrolledFeed, toEnrolledScopeQuery } from './enrolled.svelte';

type FeedItem = { kind: 'course' | 'learning_path'; data: { id: string } };

const course = (id: string): FeedItem => ({ kind: 'course', data: { id } });
const path = (id: string): FeedItem => ({ kind: 'learning_path', data: { id } });

function feedResponse(items: FeedItem[], page: number, totalPages: number) {
  return {
    json: async () => ({
      success: true,
      data: items,
      pagination: { page, limit: 2, total: totalPages * 2, totalPages },
      counts: { byStatus: { notStarted: 1, inProgress: 1 }, byKind: { course: 1, learningPath: 1 } }
    })
  };
}

const failedResponse = { json: async () => ({ success: false }) };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });

  return { promise, resolve };
}

function keys(feed: EnrolledFeed) {
  return feed.items?.map((item) => `${item.kind}:${item.data.id}`) ?? null;
}

let feed: EnrolledFeed;

beforeEach(() => {
  enrolledGet.mockReset();
  feed = new EnrolledFeed();
});

describe('EnrolledFeed.load', () => {
  it('sends the query as strings and stores the first page in server order', async () => {
    enrolledGet.mockResolvedValue(feedResponse([path('p1'), course('c1')], 1, 2));

    await feed.load('org-1', { limit: 12, status: 'in_progress', sort: 'name', order: 'asc', search: '' });

    expect(enrolledGet).toHaveBeenCalledWith(
      { query: { limit: '12', status: 'in_progress', sort: 'name', order: 'asc', page: '1' } },
      { headers: { 'cio-org-id': 'org-1' } }
    );
    expect(keys(feed)).toEqual(['learning_path:p1', 'course:c1']);
    expect(feed.hasMore).toBe(true);
    expect(feed.scope).toEqual({ orgId: 'org-1', query: 'limit=12&status=in_progress&sort=name&order=asc' });
  });

  it('only lets the newest request write, so a slow earlier query never overwrites a later one', async () => {
    const slow = deferred<ReturnType<typeof feedResponse>>();
    enrolledGet.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(feedResponse([course('new')], 1, 1));

    const first = feed.load('org-1', { search: 'old' });
    await feed.load('org-1', { search: 'new' });
    slow.resolve(feedResponse([course('old')], 1, 1));
    await first;

    expect(keys(feed)).toEqual(['course:new']);
  });

  it('keeps the listed items and flags the failure when a reload fails', async () => {
    enrolledGet.mockResolvedValueOnce(feedResponse([course('c1')], 1, 1)).mockResolvedValueOnce(failedResponse);

    await feed.load('org-1');
    await feed.load('org-1', { status: 'not_started' });

    expect(keys(feed)).toEqual(['course:c1']);
    expect(feed.loadFailed).toBe(true);
  });

  it('drops the items of another organization before the new page arrives', async () => {
    enrolledGet.mockResolvedValueOnce(feedResponse([course('c1')], 1, 1));
    await feed.load('org-1');

    const pending = deferred<ReturnType<typeof feedResponse>>();
    enrolledGet.mockReturnValueOnce(pending.promise);
    const load = feed.load('org-2');

    expect(feed.items).toBeNull();

    pending.resolve(feedResponse([path('p2')], 1, 1));
    await load;

    expect(keys(feed)).toEqual(['learning_path:p2']);
  });
});

describe('toEnrolledScopeQuery', () => {
  it('keys the unfiltered query as an empty string and drops empty fields', () => {
    expect(toEnrolledScopeQuery({})).toBe('');
    expect(toEnrolledScopeQuery({ search: '' })).toBe('');
  });

  it('matches the scope a load records, so a page can tell whether the stored list is for its query', async () => {
    enrolledGet.mockResolvedValue(feedResponse([], 1, 1));
    const query = { search: 'react', status: 'in_progress' as const };

    await feed.load('org-1', query);

    expect(feed.scope).toEqual({ orgId: 'org-1', query: toEnrolledScopeQuery(query) });
    expect(toEnrolledScopeQuery(query)).toBe('search=react&status=in_progress');
  });
});

describe('EnrolledFeed.loadMore', () => {
  it('appends the next page of the same query', async () => {
    enrolledGet
      .mockResolvedValueOnce(feedResponse([course('c1'), path('p1')], 1, 2))
      .mockResolvedValueOnce(feedResponse([course('c2')], 2, 2));

    await feed.load('org-1', { sort: 'progress' });
    await feed.loadMore();

    expect(enrolledGet).toHaveBeenLastCalledWith(
      { query: { sort: 'progress', page: '2' } },
      { headers: { 'cio-org-id': 'org-1' } }
    );
    expect(keys(feed)).toEqual(['course:c1', 'learning_path:p1', 'course:c2']);
    expect(feed.hasMore).toBe(false);
  });

  it('skips an item already listed, since progress can move it to a later page', async () => {
    enrolledGet
      .mockResolvedValueOnce(feedResponse([course('c1'), course('c2')], 1, 2))
      .mockResolvedValueOnce(feedResponse([course('c2'), course('c3')], 2, 2));

    await feed.load('org-1');
    await feed.loadMore();

    expect(keys(feed)).toEqual(['course:c1', 'course:c2', 'course:c3']);
  });

  it("requests the next page from the loaded list's organization, not the one the app switched to", async () => {
    enrolledGet
      .mockResolvedValueOnce(feedResponse([course('c1')], 1, 2))
      .mockResolvedValueOnce(feedResponse([course('c2')], 2, 2));

    await feed.load('org-1');
    await feed.loadMore();

    expect(enrolledGet).toHaveBeenLastCalledWith({ query: { page: '2' } }, { headers: { 'cio-org-id': 'org-1' } });
  });

  it('does nothing on the last page', async () => {
    enrolledGet.mockResolvedValueOnce(feedResponse([course('c1')], 1, 1));

    await feed.load('org-1');
    await feed.loadMore();

    expect(enrolledGet).toHaveBeenCalledTimes(1);
  });

  it('drops a next page that arrives after the query changed', async () => {
    enrolledGet.mockResolvedValueOnce(feedResponse([course('c1')], 1, 2));
    await feed.load('org-1');

    const pending = deferred<ReturnType<typeof feedResponse>>();
    enrolledGet.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(feedResponse([path('p9')], 1, 1));
    const more = feed.loadMore();
    await feed.load('org-1', { search: 'onboarding' });
    pending.resolve(feedResponse([course('c2')], 2, 2));
    await more;

    expect(keys(feed)).toEqual(['learning_path:p9']);
  });

  it('waits for a new query to load its first page, so it never requests a page of the new query out of order', async () => {
    enrolledGet.mockResolvedValueOnce(feedResponse([course('c1')], 1, 3));
    await feed.load('org-1');

    const pending = deferred<ReturnType<typeof feedResponse>>();
    enrolledGet.mockReturnValueOnce(pending.promise);
    const load = feed.load('org-1', { status: 'in_progress' });
    await feed.loadMore();

    expect(enrolledGet).toHaveBeenCalledTimes(2);

    pending.resolve(feedResponse([course('c4')], 1, 3));
    await load;

    expect(feed.isLoadingFirstPage).toBe(false);
    expect(keys(feed)).toEqual(['course:c4']);
  });

  it('keeps the loaded items and flags a failed next page, and a retry requests the same page', async () => {
    enrolledGet
      .mockResolvedValueOnce(feedResponse([course('c1')], 1, 2))
      .mockResolvedValueOnce(failedResponse)
      .mockResolvedValueOnce(feedResponse([course('c2')], 2, 2));

    await feed.load('org-1');
    await feed.loadMore();

    expect(keys(feed)).toEqual(['course:c1']);
    expect(feed.loadMoreFailed).toBe(true);
    expect(feed.isLoadingMore).toBe(false);

    await feed.loadMore();

    expect(enrolledGet).toHaveBeenLastCalledWith({ query: { page: '2' } }, { headers: { 'cio-org-id': 'org-1' } });
    expect(keys(feed)).toEqual(['course:c1', 'course:c2']);
    expect(feed.loadMoreFailed).toBe(false);
  });
});
