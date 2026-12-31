import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  getActiveOrganizationApiKeyByHash: vi.fn(),
  assertPublicApiAllowed: vi.fn(),
  isUserOrgAdmin: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  createOrganizationApiKey: vi.fn(),
  getActiveOrganizationApiKeyByHash: mocks.getActiveOrganizationApiKeyByHash,
  getOrganizationApiKeyById: vi.fn(),
  isUserOrgAdmin: mocks.isUserOrgAdmin,
  listOrganizationApiKeys: vi.fn(),
  rotateOrganizationApiKeyIfActive: vi.fn(),
  updateOrganizationApiKey: vi.fn()
}));
vi.mock('./automation-usage', () => ({
  assertOrganizationAutomationKeyCreationAllowed: vi.fn(),
  assertPublicApiAllowed: mocks.assertPublicApiAllowed
}));

import { authenticateOrganizationApiKeyService } from './automation-key';

const apiKey = { id: 'key-1', organizationId: 'org-1', type: 'api', expiresAt: null };
const mcpKey = { id: 'key-2', organizationId: 'org-1', type: 'mcp', expiresAt: null };

describe('authenticateOrganizationApiKeyService', () => {
  beforeEach(() => {
    mocks.getActiveOrganizationApiKeyByHash.mockReset();
    mocks.assertPublicApiAllowed.mockReset();
    mocks.isUserOrgAdmin.mockReset().mockResolvedValue(true);
  });

  it('accepts an API key while the organization plan includes the public API', async () => {
    mocks.getActiveOrganizationApiKeyByHash.mockResolvedValue(apiKey);
    mocks.assertPublicApiAllowed.mockResolvedValue('GROWTH');

    await expect(authenticateOrganizationApiKeyService('cio_api_secret')).resolves.toEqual(apiKey);
    expect(mocks.assertPublicApiAllowed).toHaveBeenCalledWith('org-1');
  });

  it('rejects an existing API key once the organization drops to a plan without the public API', async () => {
    mocks.getActiveOrganizationApiKeyByHash.mockResolvedValue(apiKey);
    mocks.assertPublicApiAllowed.mockRejectedValue(
      new AppError('Public API keys require a Growth, Scale or Enterprise plan', ErrorCodes.UPGRADE_REQUIRED, 403)
    );

    await expect(authenticateOrganizationApiKeyService('cio_api_secret')).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.UPGRADE_REQUIRED
    });
  });

  it('leaves MCP keys to the MCP usage limits', async () => {
    mocks.getActiveOrganizationApiKeyByHash.mockResolvedValue(mcpKey);

    await expect(authenticateOrganizationApiKeyService('cio_mcp_secret')).resolves.toEqual(mcpKey);
    expect(mocks.assertPublicApiAllowed).not.toHaveBeenCalled();
  });

  it('rejects an unknown key without checking the plan', async () => {
    mocks.getActiveOrganizationApiKeyByHash.mockResolvedValue(null);

    await expect(authenticateOrganizationApiKeyService('cio_api_unknown')).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.assertPublicApiAllowed).not.toHaveBeenCalled();
  });
});
