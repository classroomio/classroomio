import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activePlan: vi.fn(),
  getSsoConfig: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn() } }));
vi.mock('@cio/db/queries/organization/organization', () => ({ getActiveOrganizationPlan: mocks.activePlan }));
vi.mock('@cio/db/queries/organization/sso', () => ({
  createOrganizationAuthPolicy: vi.fn(),
  createOrganizationSsoConfig: vi.fn(),
  deleteOrganizationSsoConfig: vi.fn(),
  getOrganizationAuthPolicy: vi.fn(),
  getOrganizationSsoConfig: mocks.getSsoConfig,
  updateOrganizationAuthPolicy: vi.fn(),
  updateOrganizationSsoConfig: vi.fn()
}));

import { createSsoConnection } from '@api/services/organization/sso';

const ORG_ID = 'org-1';

function create() {
  return createSsoConnection(
    ORG_ID,
    { provider: 'oidc' } as never,
    'profile-1',
    { registerSSOProvider: vi.fn() },
    undefined
  );
}

describe('SSO plan gate', () => {
  beforeEach(() => {
    mocks.activePlan.mockReset();
    mocks.getSsoConfig.mockReset().mockResolvedValue({ id: 'existing' });
  });

  it('judges the single ordered active plan, not any active row', async () => {
    mocks.activePlan.mockResolvedValue({ planName: 'BASIC', isActive: true });

    await expect(create()).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.activePlan).toHaveBeenCalledWith(ORG_ID);
    expect(mocks.getSsoConfig).not.toHaveBeenCalled();
  });

  it('lets an organization whose active plan includes SSO continue', async () => {
    mocks.activePlan.mockResolvedValue({ planName: 'ENTERPRISE', isActive: true });

    await expect(create()).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.getSsoConfig).toHaveBeenCalledWith(ORG_ID);
  });
});
