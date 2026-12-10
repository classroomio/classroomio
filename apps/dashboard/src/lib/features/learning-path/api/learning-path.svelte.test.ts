import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchEnrolled, certificatesGet } = vi.hoisted(() => ({
  fetchEnrolled: vi.fn(),
  certificatesGet: vi.fn()
}));

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    success = false;
    errors: Record<string, string> = {};

    async execute({ requestFn }: { requestFn: () => Promise<{ json: () => Promise<unknown> }> }) {
      const response = await requestFn();
      const result = (await response.json()) as { success: boolean };

      return result.success ? result : undefined;
    }
  }

  return {
    ApiError: class extends Error {},
    BaseApiWithErrors,
    classroomio: { organization: { certificates: { $get: certificatesGet } } }
  };
});

vi.mock('$features/lms/api/enrolled.svelte', () => ({ enrolledApi: { fetchEnrolled } }));
vi.mock('$features/ui/sidebar/org-sidebar/org-nav-counts.svelte', () => ({ orgNavCountsApi: {} }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), success: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$lib/utils/validation', () => ({ mapZodErrorsToTranslations: vi.fn() }));
vi.mock('$lib/utils/store/org', () => ({
  currentOrg: {
    subscribe(run: (value: { id: string }) => void) {
      run({ id: 'org-1' });

      return () => {};
    }
  }
}));

import { learnerPathStore } from './learning-path.svelte';

type FeedItem = { kind: 'course' | 'learning_path'; data: { id: string } };

function feedPage(items: FeedItem[], totalPages: number) {
  return { success: true, data: items, pagination: { page: 1, limit: 50, total: items.length, totalPages } };
}

const pathA: FeedItem = { kind: 'learning_path', data: { id: 'path-a' } };
const courseA: FeedItem = { kind: 'course', data: { id: 'course-a' } };
const courseB: FeedItem = { kind: 'course', data: { id: 'course-b' } };
const pathB: FeedItem = { kind: 'learning_path', data: { id: 'path-b' } };

function serveFeed(pages: FeedItem[][]) {
  fetchEnrolled.mockImplementation(async ({ page }: { page: number }) => feedPage(pages[page - 1], pages.length));
}

function ids(items: Array<{ id: string }>) {
  return items.map((item) => item.id);
}

beforeEach(() => {
  fetchEnrolled.mockReset();
  certificatesGet.mockReset();
  certificatesGet.mockResolvedValue({
    json: async () => ({ success: true, data: [], pagination: { totalPages: 1 } })
  });
  learnerPathStore.resetLearnerState();
});

describe('learnerPathStore.listEnrolled', () => {
  it('reads every page of the feed into paths and courses, in feed order', async () => {
    serveFeed([
      [courseA, pathA],
      [pathB, courseB]
    ]);

    await learnerPathStore.listEnrolled();

    expect(fetchEnrolled).toHaveBeenCalledTimes(2);
    expect(fetchEnrolled).toHaveBeenNthCalledWith(2, { status: 'all', limit: 50, page: 2 });
    expect(ids(learnerPathStore.enrolledPaths)).toEqual(['path-a', 'path-b']);
    expect(ids(learnerPathStore.enrolledCourses)).toEqual(['course-a', 'course-b']);
    expect(learnerPathStore.hasLoaded).toBe(true);
  });

  it('keeps the previous lists and flags the failure when a page fails', async () => {
    serveFeed([[courseA, pathA]]);
    await learnerPathStore.listEnrolled();
    expect(learnerPathStore.enrolledLoadFailed).toBe(false);

    fetchEnrolled.mockImplementation(async ({ page }: { page: number }) =>
      page === 1 ? feedPage([courseB], 2) : undefined
    );
    await learnerPathStore.listEnrolled();

    expect(ids(learnerPathStore.enrolledCourses)).toEqual(['course-a']);
    expect(ids(learnerPathStore.enrolledPaths)).toEqual(['path-a']);
    expect(learnerPathStore.enrolledLoadFailed).toBe(true);
  });

  it('stays unloaded when the first load fails', async () => {
    fetchEnrolled.mockResolvedValue(undefined);

    await learnerPathStore.listEnrolled();

    expect(learnerPathStore.hasLoaded).toBe(false);
    expect(learnerPathStore.enrolledLoadFailed).toBe(true);
  });
});

describe('learnerPathStore.refreshFor', () => {
  it('refetches the feed when it is already loaded for the same org and profile', async () => {
    serveFeed([[courseA]]);
    await learnerPathStore.refreshFor('org-1', 'profile-1');
    expect(certificatesGet).toHaveBeenCalledTimes(1);

    serveFeed([[courseB, pathA]]);
    await learnerPathStore.refreshFor('org-1', 'profile-1');

    expect(fetchEnrolled).toHaveBeenCalledTimes(2);
    expect(certificatesGet).toHaveBeenCalledTimes(1);
    expect(ids(learnerPathStore.enrolledCourses)).toEqual(['course-b']);
    expect(ids(learnerPathStore.enrolledPaths)).toEqual(['path-a']);
  });

  it('reloads everything for a different org', async () => {
    serveFeed([[courseA]]);
    await learnerPathStore.refreshFor('org-1', 'profile-1');

    serveFeed([[pathB]]);
    await learnerPathStore.refreshFor('org-2', 'profile-1');

    expect(certificatesGet).toHaveBeenCalledTimes(2);
    expect(ids(learnerPathStore.enrolledCourses)).toEqual([]);
    expect(ids(learnerPathStore.enrolledPaths)).toEqual(['path-b']);
  });
});
