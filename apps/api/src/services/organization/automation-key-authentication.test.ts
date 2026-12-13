import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getKey: vi.fn(),
  isAdmin: vi.fn(),
  assertPublicApiAllowed: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  createOrganizationApiKey: vi.fn(),
  getActiveOrganizationApiKeyByHash: mocks.getKey,
  getOrganizationApiKeyById: vi.fn(),
  isUserOrgAdmin: mocks.isAdmin,
  listOrganizationApiKeys: vi.fn(),
  rotateOrganizationApiKeyIfActive: vi.fn(),
  updateOrganizationApiKey: vi.fn()
}));

vi.mock('./automation-usage', () => ({
  assertOrganizationAutomationKeyCreationAllowed: vi.fn(),
  assertPublicApiAllowed: mocks.assertPublicApiAllowed
}));

import { authenticateOrganizationApiKeyService } from './automation-key';

const baseKey = {
  id: 'key-1',
  organizationId: 'org-1',
  createdByProfileId: 'profile-1',
  type: 'api',
  expiresAt: null
};

describe('authenticateOrganizationApiKeyService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getKey.mockResolvedValue(baseKey);
    mocks.isAdmin.mockResolvedValue(true);
    mocks.assertPublicApiAllowed.mockResolvedValue('EARLY_ADOPTER');
  });

  it('accepts a key whose creator is still an admin on a plan with the public API', async () => {
    await expect(authenticateOrganizationApiKeyService('cio_api_secret')).resolves.toBe(baseKey);
    expect(mocks.isAdmin).toHaveBeenCalledWith('org-1', 'profile-1');
  });

  it('rejects a key whose creator was demoted or removed', async () => {
    mocks.isAdmin.mockResolvedValue(false);

    await expect(authenticateOrganizationApiKeyService('cio_api_secret')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects an api key once the organization no longer has the public API', async () => {
    mocks.assertPublicApiAllowed.mockRejectedValue(Object.assign(new Error('Upgrade'), { statusCode: 403 }));

    await expect(authenticateOrganizationApiKeyService('cio_api_secret')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('applies the public API plan gate to a legacy key that holds public_api scopes', async () => {
    mocks.getKey.mockResolvedValue({ ...baseKey, type: 'zapier', scopes: ['public_api:*'] });

    await authenticateOrganizationApiKeyService('cio_zapier_secret');

    expect(mocks.assertPublicApiAllowed).toHaveBeenCalledWith('org-1');
  });

  it('does not apply the public API plan gate to keys without public_api scopes', async () => {
    mocks.getKey.mockResolvedValue({ ...baseKey, type: 'mcp', scopes: ['mcp:*'] });

    await authenticateOrganizationApiKeyService('cio_mcp_secret');

    expect(mocks.assertPublicApiAllowed).not.toHaveBeenCalled();
  });

  it('rejects an unknown key', async () => {
    mocks.getKey.mockResolvedValue(null);

    await expect(authenticateOrganizationApiKeyService('cio_api_missing')).rejects.toMatchObject({ statusCode: 401 });
  });
});
