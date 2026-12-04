import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  advanceOnboardingPhase: vi.fn(),
  captureServerEvent: vi.fn(),
  requireOnboardingSession: vi.fn()
}));

vi.mock('@cio/core/services/posthog', () => ({ captureServerEvent: mocks.captureServerEvent }));
vi.mock('@cio/core/services/onboarding/index', () => ({ extractWebsiteBrand: vi.fn() }));
vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn(async (work: (tx: unknown) => unknown) => work({})) } }));
vi.mock('@cio/db/queries', () => ({
  advanceOnboardingPhase: mocks.advanceOnboardingPhase,
  updateOnboardingSession: vi.fn(),
  getOnboardingSessionForUpdate: vi.fn(async () => ({ business: {}, brand: {} }))
}));
vi.mock('@cio/db/queries/auth', () => ({ updateProfile: vi.fn() }));
vi.mock('@api/services/onboarding/session', () => ({
  getOnboardingState: vi.fn(async () => ({ screen: 'business', brand: {} })),
  phasesFrom: vi.fn(() => ['business', 'workspace', 'customise']),
  requireOnboardingSession: mocks.requireOnboardingSession
}));

import { profilePatchFromBusiness, submitBusiness } from '@api/services/onboarding/business';

const business = {
  firstOutcome: 'onboard-customers',
  contextMode: 'none',
  jobRole: 'founder',
  companySize: 'solo',
  learningMethod: 'self-serve'
} as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireOnboardingSession.mockResolvedValue({ phase: 'business', business: {}, brand: {} });
});

describe('profilePatchFromBusiness', () => {
  it('clears a profile answer the draft clears, as the session does, and keeps one the draft leaves out', () => {
    const patch = profilePatchFromBusiness({ jobRole: null, companySize: null, firstOutcome: null, source: null });

    expect(patch).toEqual({ jobRole: null, companySize: null, useCases: [], source: null });
    expect(patch).not.toHaveProperty('learningMethod');
  });
});

describe('submitBusiness', () => {
  it('records the submission once, when it moves the session to the workspace step', async () => {
    mocks.advanceOnboardingPhase.mockResolvedValue({ phase: 'workspace' });

    await submitBusiness('profile-1', business);

    expect(mocks.captureServerEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'onboarding_business_submitted' })
    );
    expect(mocks.captureServerEvent).toHaveBeenCalledTimes(1);
  });

  it('records no second submission when the person resubmits after going back', async () => {
    mocks.requireOnboardingSession.mockResolvedValue({ phase: 'customise', business: {}, brand: {} });
    mocks.advanceOnboardingPhase.mockResolvedValue(null);

    await submitBusiness('profile-1', business);

    expect(mocks.captureServerEvent).not.toHaveBeenCalled();
  });
});
