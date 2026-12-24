import { describe, expect, it, vi } from 'vitest';

const pathGet = vi.hoisted(() => vi.fn());
const respond = (data: unknown) => ({ json: async () => ({ success: true, data }) });

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    errors: Record<string, string> = {};

    handleValidationError(result: { message: string; field?: string }) {
      if (result.field) {
        this.errors = { ...this.errors, [result.field]: result.message };
      } else {
        this.errors = { ...this.errors, general: result.message };
      }
    }
  }

  class ApiError extends Error {
    status = 500;
  }

  return { BaseApiWithErrors, ApiError, classroomio: { 'learning-path': { ':pathId': { $get: pathGet } } } };
});

vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { success: vi.fn(), error: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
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
  it('reloads cached course privacy after a settings change', async () => {
    const api = new LearningPathApi();
    const detail = (isPrivate: boolean) => {
      const path = pathDetail(true);
      return { ...path, courses: path.courses.map((course) => ({ ...course, isPrivate })) };
    };
    vi.spyOn(api, 'get').mockResolvedValueOnce(detail(true));
    pathGet.mockReset().mockResolvedValueOnce(respond(detail(false)));

    await api.ensurePath('PathB001');
    api.markCoursePrivacyChanged();

    await vi.waitFor(() => expect(api.currentPath?.courses[0]?.isPrivate).toBe(false));
    expect(pathGet).toHaveBeenCalledTimes(1);
  });

  it('keeps unsaved edits on the open path when refreshing course privacy', async () => {
    const api = new LearningPathApi();
    const detail = (isPrivate: boolean, description: string) => {
      const path = pathDetail(true);
      return { ...path, description, courses: path.courses.map((course) => ({ ...course, isPrivate })) };
    };
    vi.spyOn(api, 'get').mockResolvedValueOnce(detail(true, 'saved'));
    pathGet.mockReset().mockResolvedValueOnce(respond(detail(false, 'saved')));

    await api.ensurePath('PathB001');
    api.currentPath!.description = 'draft';
    api.markCoursePrivacyChanged();

    await vi.waitFor(() => expect(api.currentPath?.courses[0]?.isPrivate).toBe(false));
    expect(api.currentPath?.description).toBe('draft');
  });

  it('keeps the open path when the refresh after a privacy change fails', async () => {
    const api = new LearningPathApi();
    vi.spyOn(api, 'get').mockResolvedValueOnce(pathDetail(true)).mockResolvedValueOnce(pathDetail(false));
    pathGet.mockReset().mockRejectedValueOnce(new Error('offline'));

    await api.ensurePath('PathB001');
    api.markCoursePrivacyChanged();
    await vi.waitFor(() => expect(pathGet).toHaveBeenCalledTimes(1));
    await Promise.resolve();

    expect(api.currentPath?.courses[0]?.isPublished).toBe(true);
    expect(api.loadError).toBeNull();

    await api.ensurePath('PathB001');
    expect(api.currentPath?.courses[0]?.isPublished).toBe(false);
  });

  it('loads nothing on a privacy change when no path was opened', () => {
    const api = new LearningPathApi();
    pathGet.mockReset();

    api.markCoursePrivacyChanged();

    expect(pathGet).not.toHaveBeenCalled();
  });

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

describe('LearningPathApi.update', () => {
  function stubExecute(api: LearningPathApi, data: Partial<LearningPathDetail>) {
    Object.assign(api, {
      execute: async ({ onSuccess }: { onSuccess: (result: unknown) => Promise<void> }) => {
        await onSuccess({ success: true, data });

        return { success: true, data };
      }
    });
  }

  it('refreshes the open path after a publish even when it already shows as published', async () => {
    const api = new LearningPathApi();
    const get = vi.spyOn(api, 'get').mockResolvedValueOnce(pathDetail(false)).mockResolvedValueOnce(pathDetail(true));
    await api.ensurePath('PathB001');
    stubExecute(api, { id: 'path-b', publicId: 'PathB001', isPublished: true });

    await api.update('PathB001', { isPublished: true }, { showSuccessToast: false });

    expect(get).toHaveBeenCalledTimes(2);
    expect(api.currentPath?.courses[0]?.isPublished).toBe(true);
  });

  it('leaves a pending navigation alone when another path is published', async () => {
    const api = new LearningPathApi();
    const nextPath = deferred<LearningPathDetail | null>();
    const pathC = { ...pathDetail(true), id: 'path-c', publicId: 'PathC001' };
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce(pathDetail(false))
      .mockReturnValueOnce(nextPath.promise)
      .mockResolvedValueOnce(pathC);
    await api.ensurePath('PathB001');
    const navigation = api.ensurePath('PathC001');
    stubExecute(api, { id: 'path-a', publicId: 'PathA001', isPublished: true });

    await api.update('PathA001', { isPublished: true }, { showSuccessToast: false });
    nextPath.resolve(pathC);
    await navigation;

    expect(get.mock.calls.map(([pathId]) => pathId)).toEqual(['PathB001', 'PathC001', 'PathC001']);
    expect(api.currentPath?.publicId).toBe('PathC001');
  });

  it('leaves a pending navigation alone when the path still on screen is published', async () => {
    const api = new LearningPathApi();
    const nextPath = deferred<LearningPathDetail | null>();
    const pathC = { ...pathDetail(true), id: 'path-c', publicId: 'PathC001' };
    const unpublishedPathB = { ...pathDetail(false), isPublished: false };
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce(unpublishedPathB)
      .mockReturnValueOnce(nextPath.promise)
      .mockResolvedValueOnce(pathC);
    await api.ensurePath('PathB001');
    const navigation = api.ensurePath('PathC001');
    stubExecute(api, { id: 'path-b', publicId: 'PathB001', isPublished: true });

    await api.update('PathB001', { isPublished: true }, { showSuccessToast: false });
    nextPath.resolve(pathC);
    await navigation;

    expect(get.mock.calls.map(([pathId]) => pathId)).toEqual(['PathB001', 'PathC001', 'PathC001']);
    expect(api.currentPath?.publicId).toBe('PathC001');
  });

  function stubExecuteError(
    api: LearningPathApi,
    error: { message: string; code?: string; field?: string; status?: number; raw: unknown }
  ) {
    Object.assign(api, {
      execute: async ({ onError }: { onError?: (err: typeof error) => Promise<void> | void }) => {
        api.error = error.message;
        await onError?.(error);

        return undefined;
      }
    });
  }

  it('maps LEARNING_PATH_SLUG_TAKEN to the slug translation key', async () => {
    const api = new LearningPathApi();
    stubExecuteError(api, {
      message: 'Slug already taken',
      code: 'LEARNING_PATH_SLUG_TAKEN',
      status: 409,
      raw: {}
    });

    const result = await api.update('PathA001', { slug: 'taken-slug' }, { showSuccessToast: false });

    expect(result).toBeNull();
    expect(api.errors).toEqual({ slug: 'learningPath.settings.general.slug_taken' });
  });

  it('populates field validation errors such as selfEnrollment on update failure', async () => {
    const api = new LearningPathApi();
    const message = 'Self-enrollment cannot be enabled while the path includes private courses';
    stubExecuteError(api, {
      message,
      code: 'VALIDATION_ERROR',
      field: 'selfEnrollment',
      status: 400,
      raw: {}
    });

    const result = await api.update('PathA001', { selfEnrollment: true }, { showSuccessToast: false });

    expect(result).toBeNull();
    expect(api.errors).toEqual({ selfEnrollment: 'learningPath.settings.self_enrollment.private_course_blocked' });
    expect(api.error).toBe(message);
  });

  it('populates general errors when the API returns a non-field error', async () => {
    const api = new LearningPathApi();
    stubExecuteError(api, {
      message: 'Failed to update learning path',
      code: 'INTERNAL_ERROR',
      status: 500,
      raw: {}
    });

    const result = await api.update('PathA001', { name: 'Updated' }, { showSuccessToast: false });

    expect(result).toBeNull();
    expect(api.errors).toEqual({ general: 'Failed to update learning path' });
  });
});
