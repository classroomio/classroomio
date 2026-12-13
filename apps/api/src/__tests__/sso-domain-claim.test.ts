import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  getClaim: vi.fn(),
  register: vi.fn(),
  create: vi.fn()
}));

vi.mock('@cio/db/queries/organization/sso', () => ({
  createOrganizationAuthPolicy: vi.fn(),
  createOrganizationSsoConfig: mocks.create,
  deleteOrganizationSsoConfig: vi.fn(),
  getOrganizationAuthPolicy: vi.fn(),
  getOrganizationSsoConfig: mocks.getConfig,
  getOrganizationSsoConfigClaimingDomain: mocks.getClaim,
  updateOrganizationAuthPolicy: vi.fn(),
  updateOrganizationSsoConfig: vi.fn()
}));
vi.mock('@cio/db/queries/organization/organization', () => ({
  getOrganizationPlanStatus: vi.fn().mockResolvedValue([{ planName: 'ENTERPRISE', isActive: true }])
}));
vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (fn: () => unknown) => fn() } }));

import { createSsoConnection } from '@api/services/organization/sso';

const DATA = {
  provider: 'OIDC',
  issuer: 'https://idp.test',
  domain: 'victim.test',
  clientId: 'id',
  clientSecret: 'secret',
  scopes: 'openid email',
  displayName: 'SSO'
};

describe('createSsoConnection domain claim', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getConfig.mockResolvedValue(null);
  });

  it('rejects a domain already claimed by another organization', async () => {
    mocks.getClaim.mockResolvedValue({ organizationId: 'org-other' });

    await expect(
      createSsoConnection('org-1', DATA as never, 'profile-1', { registerSSOProvider: mocks.register })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.register).not.toHaveBeenCalled();
  });
});
