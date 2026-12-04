import { beforeEach, describe, expect, it, vi } from 'vitest';

const { starterGet, regeneratePost, tourPut, stateGet, startPost, snackbarError, completePost, goto } = vi.hoisted(
  () => ({
    starterGet: vi.fn(),
    regeneratePost: vi.fn(),
    tourPut: vi.fn(),
    stateGet: vi.fn(),
    startPost: vi.fn(),
    snackbarError: vi.fn(),
    completePost: vi.fn(),
    goto: vi.fn()
  })
);

vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: snackbarError, success: vi.fn() } }));
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return { currentOrg: writable({ id: '' }) };
});
vi.mock('$lib/utils/validation/validation', () => ({ mapZodErrorsToTranslations: () => ({}) }));

vi.mock('$lib/utils/services/api', async () => {
  const { BaseApiWithErrors } = await import('$lib/utils/services/api/base.svelte');
  const { hasErrorCode, matchesError } = await import('$lib/utils/services/api/errors');

  return {
    BaseApiWithErrors,
    classroomio: {
      onboarding: {
        state: { $get: stateGet },
        start: { $post: startPost },
        starter: { $get: starterGet, regenerate: { $post: regeneratePost } },
        tour: { $put: tourPut },
        complete: { $post: completePost }
      }
    },
    getRequestBaseUrl: () => '',
    hasErrorCode,
    matchesError
  };
});

import { ErrorCodes } from '@cio/utils/constants';

import { OnboardingFlowApi } from './onboarding-flow.svelte';

function respondLater() {
  let respond: (body: unknown) => void = () => {};
  const response = new Promise((done) => {
    respond = (body) => done({ json: () => Promise.resolve(body) });
  });

  return { response, respond };
}

function respond(body: unknown, status = 200) {
  return Promise.resolve({ status, json: () => Promise.resolve(body) });
}

function starter(id: string, status: string) {
  return { success: true, data: { id, status, drafts: [] } };
}

beforeEach(() => {
  starterGet.mockReset();
  regeneratePost.mockReset();
  tourPut.mockReset();
  stateGet.mockReset();
  completePost.mockReset();
  goto.mockReset();
});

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

describe('OnboardingFlowApi email verification', () => {
  async function loadState(state: Record<string, unknown>) {
    vi.stubGlobal('window', { location: { pathname: '/onboarding' } });
    try {
      const api = new OnboardingFlowApi();
      stateGet.mockResolvedValueOnce({ json: () => Promise.resolve({ success: true, data: state }) });
      await api.load();

      return api;
    } finally {
      vi.unstubAllGlobals();
    }
  }

  it('does not start onboarding for an unverified email', async () => {
    startPost.mockClear();
    const api = await loadState({ screen: 'business', hasSession: false, isEmailVerified: false });

    expect(api.isEmailVerificationRequired).toBe(true);
    expect(await api.start(false)).toBe(false);
    expect(startPost).not.toHaveBeenCalled();
  });

  it('starts onboarding for a verified email', async () => {
    startPost.mockClear();
    startPost.mockResolvedValueOnce({
      json: () => Promise.resolve({ success: true, data: { screen: 'business', isEmailVerified: true } })
    });
    const api = await loadState({ screen: 'business', hasSession: false, isEmailVerified: true });

    expect(api.isEmailVerificationRequired).toBe(false);
    expect(await api.start(false)).toBe(true);
    expect(startPost).toHaveBeenCalledTimes(1);
  });

  it('does not hold a finished flow at the verification step', async () => {
    const api = await loadState({ screen: 'complete', hasSession: false, isEmailVerified: false });

    expect(api.isEmailVerificationRequired).toBe(false);
  });

  it('clears the requirement once a reload reports the email verified', async () => {
    const api = await loadState({ screen: 'business', hasSession: false, isEmailVerified: false });
    vi.stubGlobal('window', { location: { pathname: '/onboarding' } });
    try {
      stateGet.mockResolvedValueOnce({
        json: () => Promise.resolve({ success: true, data: { screen: 'business', isEmailVerified: true } })
      });
      await api.load();
    } finally {
      vi.unstubAllGlobals();
    }

    expect(api.isEmailVerificationRequired).toBe(false);
  });

  it('asks for verification when the server refuses a request for an unverified email', async () => {
    snackbarError.mockClear();
    const api = await loadState({ screen: 'business', hasSession: false, isEmailVerified: true });
    startPost.mockImplementationOnce(() =>
      respond({ success: false, error: 'Verify your email to continue', code: 'EMAIL_NOT_VERIFIED' }, 403)
    );

    expect(await api.start(false)).toBe(false);

    expect(api.isEmailVerificationRequired).toBe(true);
    expect(snackbarError).toHaveBeenCalledWith('onboarding.v2.verify_email.required');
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

describe('OnboardingFlowApi without a starter job', () => {
  it('stops polling and records the missing starter so the person can continue', async () => {
    const api = new OnboardingFlowApi();
    const body = { success: false, error: 'No starter courses', code: ErrorCodes.ONBOARDING_STARTER_NOT_FOUND };
    starterGet.mockImplementation(() => Promise.resolve({ status: 404, json: () => Promise.resolve(body) }));

    await api.pollStarter(new AbortController().signal);

    expect(api.isStarterMissing).toBe(true);
    expect(starterGet).toHaveBeenCalledTimes(1);
  });

  it('clears the missing starter once a job is there again', async () => {
    const api = new OnboardingFlowApi();
    const body = { success: false, error: 'No starter courses', code: ErrorCodes.ONBOARDING_STARTER_NOT_FOUND };
    starterGet
      .mockImplementationOnce(() => Promise.resolve({ status: 404, json: () => Promise.resolve(body) }))
      .mockImplementationOnce(() => respond(starter('job-1', 'PENDING')));

    await api.refreshStarter();
    expect(api.isStarterMissing).toBe(true);

    await api.refreshStarter();
    expect(api.isStarterMissing).toBe(false);
  });
});

describe('OnboardingFlowApi complete without a workspace', () => {
  it('opens the organization chooser instead of a courses URL with no site name', async () => {
    const api = new OnboardingFlowApi();
    const data = { success: true, data: { screen: 'complete', organization: null } };
    completePost.mockImplementation(() => respond(data));
    goto.mockClear();

    expect(await api.complete('tour')).toBe(true);
    expect(goto).toHaveBeenCalledWith('/organizations', { replaceState: true });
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
