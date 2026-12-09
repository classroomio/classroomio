import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    errors: Record<string, string> = {};
  }

  class ApiError extends Error {
    status = 500;
  }

  return { BaseApiWithErrors, ApiError, classroomio: {} };
});

vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { success: vi.fn(), error: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$features/lms/api/enrolled.svelte', () => ({ enrolledApi: {} }));
vi.mock('$features/ui/sidebar/org-sidebar/org-nav-counts.svelte', () => ({ orgNavCountsApi: {} }));
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return { currentOrg: writable({ id: 'org-1' }) };
});

import { LearningPathApi } from './learning-path.svelte';
import type { LearningPathDetail } from '../utils/types';

function pathDetail(isPublished: boolean): LearningPathDetail {
  return {
    id: 'path-b',
    publicId: 'PathB001',
    isPublished: true,
    courses: [{ courseId: 'course-1', isPublished, slug: isPublished ? 'course-1' : null }]
  } as unknown as LearningPathDetail;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

describe('LearningPathApi.ensurePath', () => {
  it('refetches a reused request that started before a course change', async () => {
    const api = new LearningPathApi();
    const staleRequest = deferred<LearningPathDetail | null>();
    const get = vi.spyOn(api, 'get').mockReturnValueOnce(staleRequest.promise).mockResolvedValueOnce(pathDetail(true));

    const firstVisit = api.ensurePath('PathB001');
    api.markCourseChanged();
    const secondVisit = api.ensurePath('PathB001');

    staleRequest.resolve(pathDetail(false));
    await Promise.all([firstVisit, secondVisit]);

    expect(get).toHaveBeenCalledTimes(2);
    expect(api.currentPath?.courses[0]?.isPublished).toBe(true);
  });

  it('applies a reused request when no course changed', async () => {
    const api = new LearningPathApi();
    const request = deferred<LearningPathDetail | null>();
    const get = vi.spyOn(api, 'get').mockReturnValueOnce(request.promise);

    const firstVisit = api.ensurePath('PathB001');
    const secondVisit = api.ensurePath('PathB001');

    request.resolve(pathDetail(false));
    await Promise.all([firstVisit, secondVisit]);

    expect(get).toHaveBeenCalledTimes(1);
    expect(api.currentPath?.courses[0]?.isPublished).toBe(false);
  });
});
