import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `createProfileHook` only runs JIT org provisioning for a verified email: an
 * unverified signup can claim any address, so it must not accept that
 * address's pending invite or auto-join an SSO domain's org.
 */

const mocks = vi.hoisted(() => ({
  hasVerifiedEmailProvider: vi.fn(),
  getOrganizationCount: vi.fn(),
  ssoProvisioningHook: vi.fn()
}));

vi.mock('@db/drizzle', () => {
  const selectChain = { from: () => selectChain, where: () => selectChain, limit: async () => [] };

  return {
    db: {
      select: () => selectChain,
      insert: () => ({ values: async () => undefined }),
      update: () => ({ set: () => ({ where: async () => undefined }) })
    }
  };
});

vi.mock('@db/queries/auth/profile', () => ({
  hasVerifiedEmailProvider: mocks.hasVerifiedEmailProvider
}));

vi.mock('@db/queries/organization', () => ({
  getOrganizationCount: mocks.getOrganizationCount
}));

vi.mock('@cio/db/auth/hooks/sso-provisioning', () => ({
  ssoProvisioningHook: mocks.ssoProvisioningHook
}));

import { createProfileHook } from '@cio/db/auth/hooks/create-profile';

function authUser(overrides: Record<string, unknown> = {}) {
  return { id: 'user-1', email: 'victim@acme.test', emailVerified: false, ...overrides } as never;
}

describe('createProfileHook SSO provisioning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasVerifiedEmailProvider.mockResolvedValue(false);
    mocks.getOrganizationCount.mockResolvedValue(1);
    mocks.ssoProvisioningHook.mockResolvedValue(undefined);
  });

  it('skips provisioning for an unverified signup', async () => {
    await createProfileHook(authUser());

    expect(mocks.ssoProvisioningHook).not.toHaveBeenCalled();
  });

  it('provisions a signup whose email the auth user already verified', async () => {
    await createProfileHook(authUser({ emailVerified: true }));

    expect(mocks.ssoProvisioningHook).toHaveBeenCalledOnce();
  });

  it('provisions a signup verified through a linked OAuth or SSO account', async () => {
    mocks.hasVerifiedEmailProvider.mockResolvedValue(true);

    await createProfileHook(authUser());

    expect(mocks.ssoProvisioningHook).toHaveBeenCalledOnce();
  });
});
