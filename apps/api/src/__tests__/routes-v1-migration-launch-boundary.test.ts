import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authenticateKey: vi.fn(),
  authenticateOAuth: vi.fn(),
  launch: vi.fn()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticateKey,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn()
}));
vi.mock('@api/services/oauth/oauth', () => ({
  authenticateOAuthAccessTokenService: mocks.authenticateOAuth
}));
vi.mock('@api/services/v1/migrations', () => ({
  createMigrationService: vi.fn(),
  listMigrationsService: vi.fn(),
  getMigrationService: vi.fn(),
  cancelMigrationService: vi.fn(),
  listMigrationMappingsService: vi.fn(),
  launchMigrationService: mocks.launch
}));

import { Hono } from '@api/utils/hono';
import { automationKeyOrOAuthMiddleware } from '@api/middlewares/automation-key-or-oauth';
import { publicApiScopesMiddleware } from '@api/middlewares/public-api-scopes';
import { v1MigrationsRouter } from '@api/routes/v1/migrations';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID = '22222222-2222-4222-8222-222222222222';
const KEY_CREATOR_ID = '33333333-3333-4333-8333-333333333333';
const LAUNCH_PATH = `/public-api/v1/migrations/${RUN_ID}/launch`;

const keyWith = (scopes: string[]) => ({
  id: 'key-1',
  type: 'api',
  organizationId: ORG_ID,
  createdByProfileId: KEY_CREATOR_ID,
  scopes
});

// Same guard order as the real v1 router: credential, then route scope.
function buildApp() {
  const v1 = new Hono()
    .use('*', automationKeyOrOAuthMiddleware)
    .use('*', publicApiScopesMiddleware)
    .route('/migrations', v1MigrationsRouter);

  return new Hono().route('/public-api/v1', v1);
}

const launchRequest = (headers: Record<string, string>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify({ organizationId: 'org-other', publish: true })
});

describe('POST /public-api/v1/migrations/:migrationId/launch caller boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.launch.mockResolvedValue({ id: RUN_ID, launchStatus: 'QUEUED' });
  });

  it.each([
    ['an org member', 'better-auth.session_token=member-session'],
    ['an org admin', 'better-auth.session_token=admin-session'],
    ['a user of another organization', 'better-auth.session_token=outsider-session']
  ])('rejects a session cookie from %s with 401 and launches nothing', async (_caller, cookie) => {
    const response = await buildApp().request(LAUNCH_PATH, launchRequest({ cookie }));

    expect(response.status).toBe(401);
    expect(mocks.launch).not.toHaveBeenCalled();
  });

  it.each([
    ['migration:write without course:member:write', ['migration:write'], 'course:member:write'],
    ['course:member:write without migration:write', ['course:member:write'], 'migration:write']
  ])('refuses a key with %s', async (_label, scopes, requiredScope) => {
    mocks.authenticateKey.mockResolvedValue(keyWith(scopes));

    const response = await buildApp().request(LAUNCH_PATH, launchRequest({ Authorization: 'Bearer cio_api_abc' }));

    expect(response.status).toBe(403);
    expect(((await response.json()) as { requiredScope: string }).requiredScope).toBe(requiredScope);
    expect(mocks.launch).not.toHaveBeenCalled();
  });

  it.each([
    ['migration:write and course:member:write', ['migration:write', 'course:member:write']],
    ['public_api:*', ['public_api:*']]
  ])('accepts a key with %s and takes the organization and actor from the key', async (_label, scopes) => {
    mocks.authenticateKey.mockResolvedValue(keyWith(scopes));

    const response = await buildApp().request(
      LAUNCH_PATH,
      launchRequest({ Authorization: 'Bearer cio_api_abc', cookie: 'better-auth.session_token=admin-session' })
    );

    expect(response.status).toBe(202);
    expect(mocks.launch).toHaveBeenCalledWith(
      ORG_ID,
      KEY_CREATOR_ID,
      { migrationId: RUN_ID },
      { publish: true, sendEmail: false, sendWebhooks: true }
    );
  });
});
