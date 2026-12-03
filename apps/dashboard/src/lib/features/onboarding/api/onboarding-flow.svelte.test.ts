import { describe, expect, it, vi } from 'vitest';

const { starterGet, regeneratePost, tourPut, stateGet, goto } = vi.hoisted(() => ({
  starterGet: vi.fn(),
  regeneratePost: vi.fn(),
  tourPut: vi.fn(),
  stateGet: vi.fn(),
  goto: vi.fn()
}));

vi.mock('$app/navigation', () => ({ goto }));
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
      state: { $get: stateGet },
      starter: { $get: starterGet, regenerate: { $post: regeneratePost } },
      tour: { $put: tourPut }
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

  it('drops a refresh that a newer refresh already replaced', async () => {
    const api = new OnboardingFlowApi();
    const firstRefresh = respondLater();
    const secondRefresh = respondLater();
    starterGet.mockReturnValueOnce(firstRefresh.response).mockReturnValueOnce(secondRefresh.response);

    const refreshingFirst = api.refreshStarter();
    const refreshingSecond = api.refreshStarter();
    secondRefresh.respond(starter('new-job', 'RUNNING'));
    await refreshingSecond;
    firstRefresh.respond(starter('old-job', 'COMPLETED'));
    await refreshingFirst;

    expect(api.starter?.id).toBe('new-job');
  });
});

describe('OnboardingFlowApi load', () => {
  it('drops a load that a newer load already replaced', async () => {
    vi.stubGlobal('window', { location: { pathname: '/onboarding/business' } });
    try {
      const api = new OnboardingFlowApi();
      const firstLoad = respondLater();
      const secondLoad = respondLater();
      stateGet.mockReturnValueOnce(firstLoad.response).mockReturnValueOnce(secondLoad.response);

      const loadingFirst = api.load();
      const loadingSecond = api.load();
      secondLoad.respond({ success: true, data: { screen: 'business' } });
      const latest = await loadingSecond;
      firstLoad.respond({ success: true, data: { screen: 'customise' } });
      const superseded = await loadingFirst;

      expect(superseded).toBeNull();
      expect(latest?.screen).toBe('business');
      expect(api.state?.screen).toBe('business');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('OnboardingFlowApi tour', () => {
  it('sends a tour change only after the earlier one has settled', async () => {
    const api = new OnboardingFlowApi();
    const activeWrite = respondLater();
    const sentStatuses: string[] = [];
    tourPut.mockImplementation(({ json }: { json: { status: string } }) => {
      sentStatuses.push(json.status);

      return json.status === 'active'
        ? activeWrite.response
        : Promise.resolve({ json: () => Promise.resolve({ success: true, data: { status: json.status } }) });
    });

    const takingTour = api.updateTour({ status: 'active' });
    const dismissing = api.updateTour({ status: 'dismissed' });
    await Promise.resolve();
    expect(sentStatuses).toEqual(['active']);

    activeWrite.respond({ success: true, data: { status: 'active' } });
    await Promise.all([takingTour, dismissing]);

    expect(sentStatuses).toEqual(['active', 'dismissed']);
    expect(await api.updateTour({ status: 'completed' })).toBe(true);
  });
});

describe('OnboardingFlowApi goToScreen', () => {
  it('opens the organization chooser when a finished flow has no workspace', async () => {
    const api = new OnboardingFlowApi();
    goto.mockClear();
    api.state = { screen: 'complete', organization: null } as unknown as NonNullable<OnboardingFlowApi['state']>;

    await api.goToScreen();

    expect(goto).toHaveBeenCalledWith('/organizations', { replaceState: true });
  });

  it('opens the workspace courses when the finished flow names one', async () => {
    const api = new OnboardingFlowApi();
    goto.mockClear();
    api.state = { screen: 'complete', organization: { siteName: 'acme' } } as unknown as NonNullable<
      OnboardingFlowApi['state']
    >;

    await api.goToScreen();

    expect(goto).toHaveBeenCalledWith('/org/acme/courses', { replaceState: true });
  });
});
