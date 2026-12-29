import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { ErrorCodes } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({ create: vi.fn(), generate: vi.fn(), snackbarError: vi.fn() }));

vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: mocks.snackbarError } }));
vi.mock('$lib/utils/services/api', async () => {
  const { BaseApiWithErrors } = await import('$lib/utils/services/api/base.svelte');
  const htmlPages = { $post: mocks.create, generate: { $post: mocks.generate } };

  return {
    BaseApiWithErrors,
    classroomio: { course: { ':courseId': { lesson: { ':lessonId': { blocks: { 'html-pages': htmlPages } } } } } }
  };
});

import { closeLimitReachedPrompt, limitReachedPrompt } from '$lib/utils/store/limit-reached';
import { HtmlPageApi } from './html-page.svelte';
import type { BlockEditHost } from '../utils/types';

const host = { courseId: 'course-1', lessonId: 'lesson-1' } as BlockEditHost;

function failWith(code: string, status: number) {
  const body = { success: false, error: 'Refused', code };

  return { status, json: async () => body };
}

describe.each([
  ['create', mocks.create, (api: HtmlPageApi) => api.create(host, { name: 'page.html', html: '<p>Hi</p>' })],
  ['generate', mocks.generate, (api: HtmlPageApi) => api.generate(host, { prompt: 'Quiz' })]
])('HtmlPageApi.%s errors', (_name, request, run) => {
  beforeEach(() => {
    vi.clearAllMocks();
    closeLimitReachedPrompt();
  });

  it('opens the storage limit prompt instead of a message when storage is full', async () => {
    request.mockResolvedValue(failWith(ErrorCodes.STORAGE_LIMIT_REACHED, 403));

    await expect(run(new HtmlPageApi())).resolves.toBeNull();

    expect(get(limitReachedPrompt)).toEqual({ resource: 'storageBytes' });
    expect(mocks.snackbarError).not.toHaveBeenCalled();
  });

  it('keeps the message for any other failure', async () => {
    request.mockResolvedValue(failWith(ErrorCodes.INTERNAL_ERROR, 500));

    await expect(run(new HtmlPageApi())).resolves.toBeNull();

    expect(get(limitReachedPrompt)).toBeNull();
    expect(mocks.snackbarError).toHaveBeenCalledOnce();
  });
});
