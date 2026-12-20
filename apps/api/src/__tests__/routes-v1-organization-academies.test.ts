import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { generateSpecs } from 'hono-openapi';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  complete: vi.fn(),
  release: vi.fn(),
  academies: {
    listAcademiesService: vi.fn(),
    createAcademyService: vi.fn(),
    deleteAcademyService: vi.fn()
  }
}));

vi.mock('@hono/node-server/conninfo', () => ({
  getConnInfo: () => ({ remote: { address: '127.0.0.1' } })
}));

vi.mock('@api/middlewares/rate-limiter', () => ({
  createAuthenticationFailureRateLimiter: () => async (_c: Context, next: Next) => next(),
  createRateLimiter: () => async (_c: Context, next: Next) => next()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticate,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn().mockResolvedValue('reservation-id'),
  completeMcpAutomationUsage: mocks.complete,
  releaseMcpAutomationUsage: mocks.release
}));

vi.mock('@api/services/v1/organization/academies', () => mocks.academies);

import { AppError, ErrorCodes } from '@api/utils/errors';
import { enrichPublicApiOpenApiSpec } from '@cio/utils/openapi/public-api';
import { v1Router } from '@api/routes/v1';

const ACADEMY_ID = '2f1d0b8e-1c1c-4b6e-9a0a-5d0f6f0f6f0f';
const SCOPES = ['organization:read', 'organization:write'];

const academy = {
  id: ACADEMY_ID,
  name: 'Second Academy',
  siteName: 'second',
  avatarUrl: null,
  studentLockAt: null,
  isPrimary: false
};
const list = {
  academies: [academy],
  limits: { used: 2, allowance: 3, canCreate: true, requiresUpgrade: false, limitReachedAction: 'upgrade' }
};

const app = new Hono().route('/public-api/v1', v1Router);

const request = (method: string, path: string, body?: unknown) =>
  app.request(`/public-api/v1${path}`, {
    method,
    headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

const useKey = (type: 'mcp' | 'api', scopes: string[]) =>
  mocks.authenticate.mockResolvedValue({
    id: 'key-id',
    organizationId: 'org-id',
    createdByProfileId: 'actor-id',
    type,
    scopes
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.complete.mockResolvedValue(undefined);
  mocks.release.mockResolvedValue(undefined);
  mocks.academies.listAcademiesService.mockResolvedValue(list);
  mocks.academies.createAcademyService.mockResolvedValue(academy);
  mocks.academies.deleteAcademyService.mockResolvedValue({ id: ACADEMY_ID });
  useKey('mcp', SCOPES);
});

describe('public API organization academies', () => {
  it.each([
    ['GET', '/organization/academies', undefined, 200, 'list_academies', 0],
    ['POST', '/organization/academies', { name: 'Second Academy', siteName: 'second' }, 201, 'create_academy', 1],
    ['DELETE', `/organization/academies/${ACADEMY_ID}`, undefined, 200, 'delete_academy', 1]
  ])('%s %s meters %s', async (method, path, body, status, toolName, credits) => {
    const response = await request(method, path, body);

    expect(response.status).toBe(status);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', toolName, credits);
  });

  it('passes the key creator, never a body identity, to create', async () => {
    await request('POST', '/organization/academies', {
      name: 'Second Academy',
      siteName: 'second',
      ownerProfileId: 'someone-else'
    });

    expect(mocks.academies.createAcademyService).toHaveBeenCalledWith('org-id', 'actor-id', {
      name: 'Second Academy',
      siteName: 'second'
    });
  });

  it('returns the list without caching it', async () => {
    const response = await request('GET', '/organization/academies');

    expect(await response.json()).toEqual({ success: true, data: list });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('lets organization:read list but not write', async () => {
    useKey('mcp', ['organization:read']);

    expect((await request('GET', '/organization/academies')).status).toBe(200);
    expect(
      (await request('POST', '/organization/academies', { name: 'Second Academy', siteName: 'second' })).status
    ).toBe(403);
    expect((await request('DELETE', `/organization/academies/${ACADEMY_ID}`)).status).toBe(403);
    expect(mocks.academies.createAcademyService).not.toHaveBeenCalled();
    expect(mocks.academies.deleteAcademyService).not.toHaveBeenCalled();
  });

  it.each([
    ['a short name', { name: 'abc', siteName: 'second' }],
    ['a blocked site name', { name: 'Second Academy', siteName: 'staging' }],
    ['a missing site name', { name: 'Second Academy' }]
  ])('returns 400 for %s', async (_label, body) => {
    expect((await request('POST', '/organization/academies', body)).status).toBe(400);
    expect(mocks.academies.createAcademyService).not.toHaveBeenCalled();
  });

  it('returns 400 for a malformed academy id', async () => {
    expect((await request('DELETE', '/organization/academies/not-a-uuid')).status).toBe(400);
  });

  it.each([
    [
      'ORGANIZATION_LIMIT_REACHED',
      new AppError('Organization limit reached', ErrorCodes.ORGANIZATION_LIMIT_REACHED, 409),
      409
    ],
    ['PLAN_UPGRADE_REQUIRED', new AppError('Upgrade', ErrorCodes.PLAN_UPGRADE_REQUIRED, 402), 402],
    ['SITENAME_EXISTS', new AppError('Taken', ErrorCodes.SITENAME_EXISTS, 409), 409]
  ])('surfaces %s from create', async (code, error, status) => {
    mocks.academies.createAcademyService.mockRejectedValue(error);

    const response = await request('POST', '/organization/academies', { name: 'Second Academy', siteName: 'second' });

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ success: false, code });
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('surfaces ORGANIZATION_HAS_COURSES from delete', async () => {
    mocks.academies.deleteAcademyService.mockRejectedValue(
      new AppError('Has courses', ErrorCodes.ORGANIZATION_HAS_COURSES, 409)
    );

    const response = await request('DELETE', `/organization/academies/${ACADEMY_ID}`);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ success: false, code: ErrorCodes.ORGANIZATION_HAS_COURSES });
  });

  it('returns 403 when the key creator is not an org admin or the key is a child academy', async () => {
    mocks.academies.listAcademiesService.mockRejectedValue(
      new AppError('Not primary', ErrorCodes.NOT_PRIMARY_ORGANIZATION, 403)
    );

    const response = await request('GET', '/organization/academies');

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: ErrorCodes.NOT_PRIMARY_ORGANIZATION });
  });

  it('documents every route under the Organization Academies tag', async () => {
    const spec = enrichPublicApiOpenApiSpec((await generateSpecs(app)) as never) as {
      paths: Record<string, Record<string, { summary?: string; tags?: string[] }>>;
    };
    const tags = ['Organization Academies'];

    expect(spec.paths['/public-api/v1/organization/academies'].get).toMatchObject({
      summary: 'List organizations in the account',
      tags
    });
    expect(spec.paths['/public-api/v1/organization/academies'].post).toMatchObject({
      summary: 'Create an organization',
      tags
    });
    expect(spec.paths['/public-api/v1/organization/academies/{academyId}'].delete).toMatchObject({
      summary: 'Delete an organization',
      tags
    });
  });
});
