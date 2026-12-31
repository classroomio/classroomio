import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticateKey: vi.fn(),
  authenticateOAuth: vi.fn(),
  addStudents: vi.fn(),
  launch: vi.fn(),
  reserveUsage: vi.fn(),
  completeUsage: vi.fn(),
  releaseUsage: vi.fn(),
  assertPublicApiAllowed: vi.fn()
}));

vi.mock('@hono/node-server/conninfo', () => ({
  getConnInfo: () => ({ remote: { address: '127.0.0.1' } })
}));
vi.mock('@api/middlewares/rate-limiter', () => ({
  createAuthenticationFailureRateLimiter: () => async (_context: Context, next: Next) => next(),
  createRateLimiter: () => async (_context: Context, next: Next) => next()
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
vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: mocks.reserveUsage,
  completeMcpAutomationUsage: mocks.completeUsage,
  releaseMcpAutomationUsage: mocks.releaseUsage,
  assertPublicApiAllowed: mocks.assertPublicApiAllowed
}));
vi.mock('@api/services/v1/migrations', () => ({
  createMigrationService: vi.fn(),
  listMigrationsService: vi.fn(),
  getMigrationService: vi.fn(),
  addMigrationStudentsService: mocks.addStudents,
  cancelMigrationService: vi.fn(),
  listMigrationMappingsService: vi.fn(),
  launchMigrationService: mocks.launch
}));

import { v1Router } from '@api/routes/v1';
import { AppError, ErrorCodes } from '@api/utils/errors';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID = '22222222-2222-4222-8222-222222222222';
const KEY_CREATOR_ID = '33333333-3333-4333-8333-333333333333';
const LAUNCH_PATH = `/public-api/v1/migrations/${RUN_ID}/launch`;
const STUDENTS_PATH = `/public-api/v1/migrations/${RUN_ID}/students`;

const keyWith = (scopes: string[], type: 'api' | 'mcp' = 'api') => ({
  id: 'key-1',
  type,
  organizationId: ORG_ID,
  createdByProfileId: KEY_CREATOR_ID,
  scopes
});

function buildApp() {
  return new Hono().route('/public-api/v1', v1Router);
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
    mocks.reserveUsage.mockResolvedValue('usage-1');
    mocks.completeUsage.mockResolvedValue(undefined);
    mocks.releaseUsage.mockResolvedValue(undefined);
    mocks.assertPublicApiAllowed.mockResolvedValue('EARLY_ADOPTER');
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

  it('accepts a migration:write key for staging students and uses its organization and actor', async () => {
    mocks.authenticateKey.mockResolvedValue(keyWith(['migration:write'], 'mcp'));
    mocks.addStudents.mockResolvedValue({ id: RUN_ID, status: 'ANALYZED' });

    const response = await buildApp().request(STUDENTS_PATH, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer cio_api_abc',
        'content-type': 'application/json',
        'cio-org-id': 'org-spoofed'
      },
      body: JSON.stringify({
        students: [
          {
            sourceId: 'legacy-student-1',
            email: 'student@example.com',
            name: 'Student',
            enrollments: [{ courseSourceId: 'legacy-course-1' }]
          }
        ]
      })
    });

    expect(response.status).toBe(200);
    expect(mocks.addStudents).toHaveBeenCalledWith(
      ORG_ID,
      KEY_CREATOR_ID,
      { migrationId: RUN_ID },
      {
        students: [
          {
            sourceId: 'legacy-student-1',
            email: 'student@example.com',
            name: 'Student',
            enrollments: [{ courseSourceId: 'legacy-course-1' }]
          }
        ]
      }
    );
    expect(mocks.completeUsage).toHaveBeenCalledWith('usage-1', 'add_migration_students', 1);
  });

  it('requires migration:write for student staging', async () => {
    mocks.authenticateKey.mockResolvedValue(keyWith(['course:member:write'], 'mcp'));

    const response = await buildApp().request(STUDENTS_PATH, {
      method: 'POST',
      headers: { Authorization: 'Bearer cio_api_abc', 'content-type': 'application/json' },
      body: JSON.stringify({
        students: [
          {
            sourceId: 'legacy-student-1',
            email: 'student@example.com',
            name: 'Student',
            enrollments: [{ courseSourceId: 'legacy-course-1' }]
          }
        ]
      })
    });

    expect(response.status).toBe(403);
    expect(mocks.addStudents).not.toHaveBeenCalled();
    expect(mocks.reserveUsage).not.toHaveBeenCalled();
  });

  it('rejects migration access for an MCP key when its organization plan is ineligible', async () => {
    mocks.authenticateKey.mockResolvedValue(keyWith(['migration:write'], 'mcp'));
    mocks.assertPublicApiAllowed.mockRejectedValue(
      new AppError('Public API requires an eligible plan', ErrorCodes.UPGRADE_REQUIRED, 403)
    );

    const response = await buildApp().request(STUDENTS_PATH, {
      method: 'POST',
      headers: { Authorization: 'Bearer cio_mcp_abc', 'content-type': 'application/json' },
      body: JSON.stringify({
        students: [
          {
            sourceId: 'legacy-student-1',
            email: 'student@example.com',
            name: 'Student',
            enrollments: [{ courseSourceId: 'legacy-course-1' }]
          }
        ]
      })
    });

    expect(response.status).toBe(403);
    expect(mocks.assertPublicApiAllowed).toHaveBeenCalledWith(ORG_ID);
    expect(mocks.addStudents).not.toHaveBeenCalled();
    expect(mocks.completeUsage).not.toHaveBeenCalled();
    expect(mocks.releaseUsage).toHaveBeenCalledWith('usage-1');
  });

  it.each([
    ['an org member', 'better-auth.session_token=member-session'],
    ['an org admin', 'better-auth.session_token=admin-session'],
    ['a user of another organization', 'better-auth.session_token=outsider-session']
  ])('rejects a session cookie from %s on student staging', async (_caller, cookie) => {
    const response = await buildApp().request(STUDENTS_PATH, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ students: [] })
    });

    expect(response.status).toBe(401);
    expect(mocks.addStudents).not.toHaveBeenCalled();
  });
});
