import { describe, expect, it, vi } from 'vitest';

const { starterGet, regeneratePost } = vi.hoisted(() => ({
  starterGet: vi.fn(),
  regeneratePost: vi.fn()
}));

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), success: vi.fn() } }));
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return { currentOrg: writable({ id: '' }) };
});
vi.mock('$lib/utils/validation/validation', () => ({ mapZodErrorsToTranslations: () => ({}) }));

vi.mock('$lib/utils/services/api', () => ({
  BaseApiWithErrors: class {
    errors: Record<string, string> = {};
    lastError: unknown = null;

    handleValidationError() {}

    async execute({
      requestFn,
      onSuccess
    }: {
      requestFn: () => Promise<{ json: () => Promise<unknown> }>;
      onSuccess?: (result: unknown) => void;
    }) {
      const response = await requestFn();
      const result = await response.json();
      onSuccess?.(result);

      return result;
    }
  },
  classroomio: {
    onboarding: {
      starter: { $get: starterGet, regenerate: { $post: regeneratePost } }
    }
  },
  getRequestBaseUrl: () => '',
  hasErrorCode: () => false,
  matchesError: () => false
}));

import { OnboardingFlowApi } from './onboarding-flow.svelte';

function respondLater() {
  let respond: (body: unknown) => void = () => {};
  const response = new Promise((done) => {
    respond = (body) => done({ json: () => Promise.resolve(body) });
  });

  return { response, respond };
}

function starter(id: string, status: string) {
  return { success: true, data: { id, status, drafts: [] } };
}

describe('OnboardingFlowApi starter', () => {
  it('drops a refresh that started before a regeneration finished', async () => {
    const api = new OnboardingFlowApi();
    const staleRefresh = respondLater();
    starterGet.mockReturnValueOnce(staleRefresh.response);
    regeneratePost.mockResolvedValueOnce({ json: () => Promise.resolve(starter('new-job', 'PENDING')) });

    const refreshing = api.refreshStarter();
    await api.regenerateStarter();
    staleRefresh.respond(starter('old-job', 'COMPLETED'));
    await refreshing;

    expect(api.starter?.id).toBe('new-job');
  });

  it('applies a refresh that started after the regeneration', async () => {
    const api = new OnboardingFlowApi();
    regeneratePost.mockResolvedValueOnce({ json: () => Promise.resolve(starter('new-job', 'PENDING')) });
    starterGet.mockResolvedValueOnce({ json: () => Promise.resolve(starter('new-job', 'RUNNING')) });

    await api.regenerateStarter();
    await api.refreshStarter();

    expect(api.starter?.status).toBe('RUNNING');
  });
});
