import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  profile: null as null | { id: string; email: string; fullname?: string; isEmailVerified: boolean },
  session: null as null | { phase: string; organizationId: string | null },
  createOrganization: vi.fn(),
  createOnboardingSession: vi.fn(),
  getOrganizationByProfileId: vi.fn(async () => [])
}));

vi.mock('@cio/db/queries', () => ({
  createOnboardingSession: mocks.createOnboardingSession,
  getOnboardingSession: vi.fn(async () => mocks.session),
  getOrganizationByProfileId: mocks.getOrganizationByProfileId,
  getOrganizationById: vi.fn(async () => null),
  getLatestStarterJob: vi.fn(async () => null),
  isUserOrgAdmin: vi.fn(async () => true),
  createOrganization: mocks.createOrganization
}));

vi.mock('@cio/db/queries/auth', () => ({
  syncProfileEmailVerificationFromAuthUser: vi.fn(async () => mocks.profile)
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn() } }));
vi.mock('@cio/core/config/env', () => ({ env: { PUBLIC_IS_SELFHOSTED: 'false' } }));
vi.mock('@api/services/jobs', () => ({ enqueueTransactionalEmail: vi.fn() }));

import {
  getOnboardingState,
  regenerateStarterCourses,
  startOnboarding,
  submitWorkspace
} from '@api/services/onboarding';

const PROFILE_ID = 'profile-1';
const unverified = { id: PROFILE_ID, email: 'owner@acme.com', fullname: 'Owner', isEmailVerified: false };
const verified = { ...unverified, isEmailVerified: true };
const notVerified = { statusCode: 403, code: 'EMAIL_NOT_VERIFIED' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile = verified;
  mocks.session = null;
});

describe('email verification gate', () => {
  it('refuses to start onboarding for an unverified email, without creating a session', async () => {
    mocks.profile = unverified;

    await expect(startOnboarding(PROFILE_ID, { termsAccepted: true })).rejects.toMatchObject(notVerified);
    expect(mocks.createOnboardingSession).not.toHaveBeenCalled();
  });

  it('refuses a missing profile and a profile with no email', async () => {
    mocks.profile = null;
    await expect(startOnboarding(PROFILE_ID, { termsAccepted: true })).rejects.toMatchObject(notVerified);

    mocks.profile = { ...verified, email: '' };
    await expect(startOnboarding(PROFILE_ID, { termsAccepted: true })).rejects.toMatchObject(notVerified);
  });

  it('creates the session for a verified email', async () => {
    await expect(startOnboarding(PROFILE_ID, { termsAccepted: true })).resolves.toMatchObject({
      isEmailVerified: true,
      hasSession: false
    });
    expect(mocks.createOnboardingSession).toHaveBeenCalledWith(expect.objectContaining({ profileId: PROFILE_ID }));
  });

  it('refuses the workspace step for an unverified email, before creating an organization', async () => {
    mocks.profile = unverified;
    mocks.session = { phase: 'workspace', organizationId: null };

    await expect(
      submitWorkspace(PROFILE_ID, { fullname: 'Owner', orgName: 'Acme', siteName: 'acme' } as never)
    ).rejects.toMatchObject(notVerified);
    expect(mocks.createOrganization).not.toHaveBeenCalled();
  });

  it('refuses a starter regeneration for an unverified email', async () => {
    mocks.profile = unverified;
    mocks.session = { phase: 'customise', organizationId: 'org-1' };

    await expect(regenerateStarterCourses(PROFILE_ID)).rejects.toMatchObject(notVerified);
  });

  it('keeps the state readable for an unverified email so the verify screen can show', async () => {
    mocks.profile = unverified;

    await expect(getOnboardingState(PROFILE_ID)).resolves.toMatchObject({
      screen: 'business',
      isEmailVerified: false,
      email: 'owner@acme.com',
      hasSession: false
    });
  });
});
