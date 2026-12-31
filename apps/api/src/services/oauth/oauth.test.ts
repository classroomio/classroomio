import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@api/utils/errors';

import {
  authenticateOAuthAccessTokenService,
  getOAuthClientTrustService,
  listOAuthConnectedAppsService,
  listOAuthOrganizationsService,
  revokeOAuthConnectedAppService,
  selectOAuthOrganizationService
} from './oauth';

const tokenErrors = vi.hoisted(() => ({
  InvalidOAuthTokenError: class InvalidOAuthTokenError extends Error {}
}));

const mocks = vi.hoisted(() => ({
  verifyOAuthAccessToken: vi.fn(),
  isActiveOrganizationAdmin: vi.fn(),
  findActiveOAuthConsent: vi.fn(),
  assertPublicApiAllowed: vi.fn(),
  getOrCreateOAuthGrantKey: vi.fn(),
  saveOAuthOrganizationSelection: vi.fn(),
  listOAuthConnectedApps: vi.fn(),
  listOAuthEligibleOrganizations: vi.fn(),
  revokeOAuthConsent: vi.fn(),
  revokeStaleOAuthTokens: vi.fn(),
  revokeUserGrants: vi.fn(),
  getActiveOrganizationPlan: vi.fn(),
  refreshOrgHasWebhookEndpoints: vi.fn(),
  isTrustedOAuthClient: vi.fn()
}));

vi.mock('@cio/db/auth', () => ({
  verifyOAuthAccessToken: mocks.verifyOAuthAccessToken,
  InvalidOAuthTokenError: tokenErrors.InvalidOAuthTokenError,
  isTrustedOAuthClient: mocks.isTrustedOAuthClient,
  PUBLIC_API_RESOURCE: 'http://localhost:3002/public-api/v1'
}));
vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan
}));
vi.mock('@cio/core/services/webhook/endpoint-cache', () => ({
  refreshOrgHasWebhookEndpoints: mocks.refreshOrgHasWebhookEndpoints
}));
vi.mock('@cio/core/config/env', () => ({
  env: {
    PUBLIC_IS_SELFHOSTED: 'false',
    ZAPIER_OAUTH_CLIENT_ID: 'zapier-client'
  }
}));
vi.mock('@api/services/organization/automation-usage', () => ({
  assertPublicApiAllowed: mocks.assertPublicApiAllowed
}));
vi.mock('@cio/db/queries/auth', () => ({
  findActiveOAuthConsent: mocks.findActiveOAuthConsent,
  getOrCreateOAuthGrantKey: mocks.getOrCreateOAuthGrantKey,
  isActiveOrganizationAdmin: mocks.isActiveOrganizationAdmin,
  saveOAuthOrganizationSelection: mocks.saveOAuthOrganizationSelection,
  listOAuthConnectedApps: mocks.listOAuthConnectedApps,
  listOAuthEligibleOrganizations: mocks.listOAuthEligibleOrganizations,
  revokeOAuthConsent: mocks.revokeOAuthConsent,
  revokeStaleOAuthTokens: mocks.revokeStaleOAuthTokens,
  revokeUserOAuthGrantsInOrganization: mocks.revokeUserGrants
}));

const ORG_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const USER_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const CONSENT_ID = 'c7a1f0d2-1b3e-4c5d-8e9f-0a1b2c3d4e5f';

const claims = {
  userId: USER_ID,
  clientId: 'client-1',
  organizationId: ORG_ID,
  scopes: ['course:read'],
  kind: 'mcp' as const,
  issuedAt: 1_800_000_100
};

const CONSENT = {
  id: CONSENT_ID,
  createdAt: new Date(1_800_000_000 * 1000),
  scopes: ['course:read']
};

describe('authenticateOAuthAccessTokenService', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.verifyOAuthAccessToken.mockResolvedValue(claims);
    mocks.isActiveOrganizationAdmin.mockResolvedValue(true);
    mocks.findActiveOAuthConsent.mockResolvedValue(CONSENT);
    mocks.revokeStaleOAuthTokens.mockResolvedValue(0);
    mocks.getOrCreateOAuthGrantKey.mockResolvedValue({
      id: 'key-1',
      organizationId: ORG_ID,
      createdByProfileId: USER_ID,
      type: 'mcp',
      scopes: []
    });
  });

  it('returns the grant key carrying only the token scopes', async () => {
    const { key } = await authenticateOAuthAccessTokenService('token', 'any');

    expect(key.scopes).toEqual(['course:read']);
    expect(key.organizationId).toBe(ORG_ID);
    expect(mocks.getOrCreateOAuthGrantKey).toHaveBeenCalledWith(
      expect.objectContaining({ consentId: CONSENT_ID, userId: USER_ID, type: 'mcp' })
    );
  });

  it('returns the name the OAuth client registered with, for attributing edits', async () => {
    mocks.findActiveOAuthConsent.mockResolvedValue({ ...CONSENT, clientName: 'Claude' });

    const key = await authenticateOAuthAccessTokenService('token', 'any');

    expect(key.clientName).toBe('Claude');
  });

  it('verifies the token against the requested resource', async () => {
    await authenticateOAuthAccessTokenService('token', 'api');

    expect(mocks.verifyOAuthAccessToken).toHaveBeenCalledWith('token', 'api');
  });

  it('rejects a token issued before the current grant was created', async () => {
    mocks.findActiveOAuthConsent.mockResolvedValue({ ...CONSENT, createdAt: new Date(1_800_000_200 * 1000) });

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.getOrCreateOAuthGrantKey).not.toHaveBeenCalled();
  });

  it('rejects a token carrying a scope the narrowed grant no longer covers and deletes stale tokens', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({ ...claims, scopes: ['course:read', 'course:member:write'] });

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.revokeStaleOAuthTokens).toHaveBeenCalledWith(USER_ID, 'client-1', ORG_ID, ['course:read']);
    expect(mocks.getOrCreateOAuthGrantKey).not.toHaveBeenCalled();
  });

  it('still rejects the token when deleting stale tokens fails', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({ ...claims, scopes: ['course:read', 'course:member:write'] });
    mocks.revokeStaleOAuthTokens.mockRejectedValue(new Error('database unavailable'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.getOrCreateOAuthGrantKey).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it('accepts a token whose scopes the widened grant covers', async () => {
    mocks.findActiveOAuthConsent.mockResolvedValue({ ...CONSENT, scopes: ['course:read', 'course:member:write'] });

    await authenticateOAuthAccessTokenService('token', 'any');

    expect(mocks.revokeStaleOAuthTokens).not.toHaveBeenCalled();
    expect(mocks.getOrCreateOAuthGrantKey).toHaveBeenCalled();
  });

  it('accepts a token carrying the learning path scopes once the grant was widened to hold them', async () => {
    const learningPathScopes = ['course:read', 'learning_path:read', 'learning_path:write'];
    mocks.verifyOAuthAccessToken.mockResolvedValue({ ...claims, scopes: learningPathScopes });
    mocks.findActiveOAuthConsent.mockResolvedValue({ ...CONSENT, scopes: learningPathScopes });

    const { key } = await authenticateOAuthAccessTokenService('token', 'any');

    expect(key.scopes).toEqual(learningPathScopes);
    expect(mocks.revokeStaleOAuthTokens).not.toHaveBeenCalled();
  });

  it('rejects a token carrying the learning path scopes when the grant does not hold them', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({
      ...claims,
      scopes: ['course:read', 'learning_path:read', 'learning_path:write']
    });

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.revokeStaleOAuthTokens).toHaveBeenCalledWith(USER_ID, 'client-1', ORG_ID, ['course:read']);
    expect(mocks.getOrCreateOAuthGrantKey).not.toHaveBeenCalled();
  });

  it('requires the public API plan for tokens issued for the public API', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({ ...claims, kind: 'api' });
    mocks.assertPublicApiAllowed.mockRejectedValue(
      Object.assign(new Error('Public API keys require an Early Adopter or Enterprise plan'), { statusCode: 403 })
    );

    await expect(authenticateOAuthAccessTokenService('token', 'api')).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.assertPublicApiAllowed).toHaveBeenCalledWith(ORG_ID);
    expect(mocks.getOrCreateOAuthGrantKey).not.toHaveBeenCalled();
  });

  it('does not apply the public API plan check to MCP tokens', async () => {
    await authenticateOAuthAccessTokenService('token', 'any');

    expect(mocks.assertPublicApiAllowed).not.toHaveBeenCalled();
  });

  it('rejects a token that fails verification', async () => {
    mocks.verifyOAuthAccessToken.mockRejectedValue(new tokenErrors.InvalidOAuthTokenError('expired'));

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.UNAUTHORIZED
    });
    expect(mocks.getOrCreateOAuthGrantKey).not.toHaveBeenCalled();
  });

  it('lets infrastructure failures surface instead of reporting them as an invalid token', async () => {
    mocks.verifyOAuthAccessToken.mockRejectedValue(new Error('database unavailable'));

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toThrow('database unavailable');
  });

  it('rejects once the user is no longer an active admin of the organization', async () => {
    mocks.isActiveOrganizationAdmin.mockResolvedValue(false);

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('deletes the user grants in that organization when admin access is gone', async () => {
    mocks.isActiveOrganizationAdmin.mockResolvedValue(false);

    await authenticateOAuthAccessTokenService('token', 'any').catch(() => null);

    expect(mocks.revokeUserGrants).toHaveBeenCalledWith(USER_ID, ORG_ID);
  });

  it('keeps the grants of an admin whose grant was already revoked untouched', async () => {
    mocks.findActiveOAuthConsent.mockResolvedValue(null);

    await authenticateOAuthAccessTokenService('token', 'any').catch(() => null);

    expect(mocks.revokeUserGrants).not.toHaveBeenCalled();
  });

  it('rejects once the grant has been revoked', async () => {
    mocks.findActiveOAuthConsent.mockResolvedValue(null);

    await expect(authenticateOAuthAccessTokenService('token', 'any')).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('selectOAuthOrganizationService', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
  });

  it('stores the selection for an admin', async () => {
    mocks.isActiveOrganizationAdmin.mockResolvedValue(true);

    await selectOAuthOrganizationService('session-1', USER_ID, ORG_ID);

    expect(mocks.saveOAuthOrganizationSelection).toHaveBeenCalledWith('session-1', ORG_ID);
  });

  it('refuses an organization the user does not administer', async () => {
    mocks.isActiveOrganizationAdmin.mockResolvedValue(false);

    await expect(selectOAuthOrganizationService('session-1', USER_ID, ORG_ID)).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.OAUTH_ORGANIZATION_NOT_ALLOWED
    });
    expect(mocks.saveOAuthOrganizationSelection).not.toHaveBeenCalled();
  });
});

describe('connected apps', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
  });

  it('formats last used time as ISO and keeps never-used grants null', async () => {
    mocks.listOAuthConnectedApps.mockResolvedValue([
      { consentId: 'a', lastUsedAt: '2026-10-27 12:42:13.437+00' },
      { consentId: 'b', lastUsedAt: null }
    ]);

    const apps = await listOAuthConnectedAppsService(ORG_ID);

    expect(apps[0]?.lastUsedAt).toBe('2026-10-27T12:42:13.437Z');
    expect(apps[1]?.lastUsedAt).toBeNull();
  });

  it('reports a missing grant as not found', async () => {
    mocks.revokeOAuthConsent.mockResolvedValue(false);

    await expect(revokeOAuthConnectedAppService(ORG_ID, CONSENT_ID)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.OAUTH_CONNECTED_APP_NOT_FOUND
    });
  });

  it('leaves Zapier grants out of the list', async () => {
    mocks.listOAuthConnectedApps.mockResolvedValue([]);

    await listOAuthConnectedAppsService(ORG_ID);

    expect(mocks.listOAuthConnectedApps).toHaveBeenCalledWith(ORG_ID, { excludeClientId: 'zapier-client' });
  });

  it('refreshes org webhook endpoints cache when revoking a consent', async () => {
    mocks.revokeOAuthConsent.mockResolvedValue(true);

    await revokeOAuthConnectedAppService(ORG_ID, CONSENT_ID);

    expect(mocks.revokeOAuthConsent).toHaveBeenCalledWith(CONSENT_ID, ORG_ID);
    expect(mocks.refreshOrgHasWebhookEndpoints).toHaveBeenCalledWith(ORG_ID);
  });
});

describe('listOAuthOrganizationsService', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
  });

  it('marks Basic orgs as ineligible for public API resource', async () => {
    mocks.listOAuthEligibleOrganizations.mockResolvedValue([
      { id: 'org-basic', name: 'Basic Org', siteName: 'basic', avatarUrl: null },
      { id: 'org-early', name: 'Early Org', siteName: 'early', avatarUrl: null },
      { id: 'org-ent', name: 'Enterprise Org', siteName: 'enterprise', avatarUrl: null }
    ]);
    mocks.getActiveOrganizationPlan.mockImplementation((orgId: string) => {
      if (orgId === 'org-basic') return Promise.resolve(null);
      if (orgId === 'org-early') return Promise.resolve({ planName: 'EARLY_ADOPTER' });
      if (orgId === 'org-ent') return Promise.resolve({ planName: 'ENTERPRISE' });
      return Promise.resolve(null);
    });

    const orgs = await listOAuthOrganizationsService(USER_ID, 'http://localhost:3002/public-api/v1');

    expect(orgs).toEqual([
      { id: 'org-basic', name: 'Basic Org', siteName: 'basic', avatarUrl: null, eligible: false, reason: 'plan' },
      { id: 'org-early', name: 'Early Org', siteName: 'early', avatarUrl: null, eligible: true, reason: null },
      { id: 'org-ent', name: 'Enterprise Org', siteName: 'enterprise', avatarUrl: null, eligible: true, reason: null }
    ]);
  });

  it('marks all orgs as eligible when no resource is provided', async () => {
    mocks.listOAuthEligibleOrganizations.mockResolvedValue([
      { id: 'org-basic', name: 'Basic Org', siteName: 'basic', avatarUrl: null }
    ]);

    const orgs = await listOAuthOrganizationsService(USER_ID);

    expect(orgs).toEqual([
      { id: 'org-basic', name: 'Basic Org', siteName: 'basic', avatarUrl: null, eligible: true, reason: null }
    ]);
    expect(mocks.getActiveOrganizationPlan).not.toHaveBeenCalled();
  });
});

describe('getOAuthClientTrustService', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
  });

  it('identifies trusted and zapier clients correctly', () => {
    mocks.isTrustedOAuthClient.mockReturnValue(true);

    const result = getOAuthClientTrustService('zapier-client');

    expect(result).toEqual({ clientId: 'zapier-client', trusted: true, kind: 'zapier' });
    expect(mocks.isTrustedOAuthClient).toHaveBeenCalledWith('zapier-client');
  });

  it('identifies untrusted non-zapier clients', () => {
    mocks.isTrustedOAuthClient.mockReturnValue(false);

    const result = getOAuthClientTrustService('untrusted-client');

    expect(result).toEqual({ clientId: 'untrusted-client', trusted: false, kind: 'app' });
  });
});
