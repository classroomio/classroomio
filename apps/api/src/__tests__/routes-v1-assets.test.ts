import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { generateSpecs } from 'hono-openapi';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  complete: vi.fn(),
  release: vi.fn(),
  assertOrgMember: vi.fn(),
  assertOrgAdmin: vi.fn(),
  listOrganizationAssetsService: vi.fn(),
  getAssetService: vi.fn(),
  updateAssetService: vi.fn(),
  deleteAssetService: vi.fn()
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

vi.mock('@api/services/assets', () => ({
  listOrganizationAssetsService: mocks.listOrganizationAssetsService,
  getAssetService: mocks.getAssetService,
  updateAssetService: mocks.updateAssetService,
  deleteAssetService: mocks.deleteAssetService
}));

vi.mock('@api/services/v1/shared', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/v1/shared')>();

  return {
    ...original,
    assertOrgMember: mocks.assertOrgMember,
    assertOrgAdmin: mocks.assertOrgAdmin
  };
});

import { AppError, ErrorCodes } from '@api/utils/errors';
import { enrichPublicApiOpenApiSpec } from '@cio/utils/openapi/public-api';
import { v1Router } from '@api/routes/v1';

const ASSET_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';
const RAW_ASSET = {
  id: ASSET_ID,
  organizationId: 'private-org-id',
  kind: 'image',
  provider: 'upload',
  storageProvider: 's3',
  storageKey: 'private/storage/key.png',
  hlsManifestKey: 'private/manifest.m3u8',
  hlsAudioKey: null,
  sourceUrl: 'https://media.example.com/launch.png',
  mimeType: 'image/png',
  byteSize: 1024,
  checksum: 'private-checksum',
  title: 'Launch image',
  description: 'Course launch artwork',
  thumbnailUrl: 'https://media.example.com/launch-thumb.png',
  thumbnailCandidates: ['https://media.example.com/launch-thumb.png'],
  durationSeconds: null,
  aspectRatio: '16:9',
  isExternal: false,
  status: 'active',
  hlsStatus: 'none',
  hlsAttempt: 0,
  metadata: { alt: 'Students around a laptop' },
  createdByProfileId: 'private-profile-id',
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-02T12:00:00.000Z'
};
const PUBLIC_ASSET = {
  id: ASSET_ID,
  kind: 'image',
  provider: 'upload',
  sourceUrl: 'https://media.example.com/launch.png',
  mimeType: 'image/png',
  byteSize: 1024,
  title: 'Launch image',
  description: 'Course launch artwork',
  thumbnailUrl: 'https://media.example.com/launch-thumb.png',
  thumbnailCandidates: ['https://media.example.com/launch-thumb.png'],
  durationSeconds: null,
  aspectRatio: '16:9',
  isExternal: false,
  status: 'active',
  metadata: { alt: 'Students around a laptop' },
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-02T12:00:00.000Z'
};
const pagination = { page: 1, limit: 20, total: 1, totalPages: 1 };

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

const routes: Array<[string, string, unknown, string, number]> = [
  ['GET', '/assets', undefined, 'list_assets', 0],
  ['GET', `/assets/${ASSET_ID}`, undefined, 'get_asset', 0],
  ['PATCH', `/assets/${ASSET_ID}`, { title: 'Renamed image' }, 'update_asset', 1],
  ['DELETE', `/assets/${ASSET_ID}`, undefined, 'delete_asset', 1]
];

describe('generic asset routes through the v1 router', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.complete.mockResolvedValue(undefined);
    mocks.release.mockResolvedValue(undefined);
    mocks.assertOrgMember.mockResolvedValue(undefined);
    mocks.assertOrgAdmin.mockResolvedValue(undefined);
    mocks.listOrganizationAssetsService.mockResolvedValue({
      items: [RAW_ASSET],
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1
    });
    mocks.getAssetService.mockResolvedValue(RAW_ASSET);
    mocks.updateAssetService.mockResolvedValue(RAW_ASSET);
    mocks.deleteAssetService.mockResolvedValue(RAW_ASSET);
    useKey('mcp', ['media:write']);
  });

  it.each(routes)('%s %s is reachable by an MCP key and metered as %s', async (method, path, body, tool, credits) => {
    const response = await request(method, path, body);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true });
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', tool, credits);
  });

  it.each(routes)('%s %s is closed to a key without media:write', async (method, path, body) => {
    useKey('mcp', ['course:read', 'course:write']);

    expect((await request(method, path, body)).status).toBe(403);
    expect(mocks.listOrganizationAssetsService).not.toHaveBeenCalled();
    expect(mocks.getAssetService).not.toHaveBeenCalled();
    expect(mocks.updateAssetService).not.toHaveBeenCalled();
    expect(mocks.deleteAssetService).not.toHaveBeenCalled();
  });

  it.each(routes)('%s %s is open to an API key with public_api:*', async (method, path, body) => {
    useKey('api', ['public_api:*']);

    expect((await request(method, path, body)).status).toBe(200);
  });

  it('passes every list filter to the generic dashboard service', async () => {
    await request('GET', '/assets?kind=image&status=active&search=%20launch%20&includeExternal=false&page=2&limit=50');

    expect(mocks.assertOrgMember).toHaveBeenCalledWith('org-id', 'actor-id');
    expect(mocks.listOrganizationAssetsService).toHaveBeenCalledWith('org-id', {
      kind: 'image',
      status: 'active',
      search: 'launch',
      includeExternal: false,
      page: 2,
      limit: 50
    });
  });

  it('defaults the list query and keeps the public pagination envelope', async () => {
    const response = await request('GET', '/assets');

    expect(mocks.listOrganizationAssetsService).toHaveBeenCalledWith('org-id', {
      page: 1,
      limit: 20,
      includeExternal: true
    });
    expect(await response.json()).toEqual({ success: true, data: [PUBLIC_ASSET], pagination });
  });

  it('forwards get, partial update and delete with their role checks', async () => {
    await request('GET', `/assets/${ASSET_ID}`);
    expect(mocks.getAssetService).toHaveBeenCalledWith('org-id', ASSET_ID);

    const payload = {
      title: 'Renamed image',
      description: '',
      thumbnailUrl: 'https://media.example.com/new-thumb.png',
      durationSeconds: 0,
      aspectRatio: '4:3',
      status: 'archived',
      metadata: { replacement: true }
    };
    await request('PATCH', `/assets/${ASSET_ID}`, payload);
    expect(mocks.updateAssetService).toHaveBeenCalledWith('org-id', ASSET_ID, payload);

    await request('DELETE', `/assets/${ASSET_ID}`);
    expect(mocks.deleteAssetService).toHaveBeenCalledWith('org-id', ASSET_ID);
    expect(mocks.assertOrgMember).toHaveBeenCalledTimes(2);
    expect(mocks.assertOrgAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.assertOrgAdmin).toHaveBeenCalledWith('org-id', 'actor-id');
  });

  it('accepts an empty partial update without changing the update contract', async () => {
    await request('PATCH', `/assets/${ASSET_ID}`, {});

    expect(mocks.updateAssetService).toHaveBeenCalledWith('org-id', ASSET_ID, {});
  });

  it('returns only public asset fields for get, update and delete', async () => {
    for (const [method, path, body] of routes.slice(1)) {
      const response = await request(method, path, body);

      expect(await response.json()).toEqual({ success: true, data: PUBLIC_ASSET });
    }
  });

  it.each([
    ['GET', '/assets?limit=101', undefined],
    ['GET', '/assets?includeExternal=perhaps', undefined],
    ['GET', '/assets/not-a-uuid', undefined],
    ['PATCH', '/assets/not-a-uuid', { title: 'New' }],
    ['PATCH', `/assets/${ASSET_ID}`, { thumbnailUrl: 'not-a-url' }],
    ['PATCH', `/assets/${ASSET_ID}`, { durationSeconds: -1 }],
    ['DELETE', '/assets/not-a-uuid', undefined]
  ])('%s %s with %j is a 400 that is not metered', async (method, path, body) => {
    const response = await request(method, path, body);

    expect(response.status).toBe(400);
    expect(mocks.listOrganizationAssetsService).not.toHaveBeenCalled();
    expect(mocks.getAssetService).not.toHaveBeenCalled();
    expect(mocks.updateAssetService).not.toHaveBeenCalled();
    expect(mocks.deleteAssetService).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(mocks.release).toHaveBeenCalledWith('reservation-id');
  });

  it('returns 403 when the key creator is not an organization member', async () => {
    mocks.assertOrgMember.mockRejectedValue(
      new AppError('Automation actor must be an organization member', ErrorCodes.UNAUTHORIZED, 403)
    );

    const response = await request('GET', '/assets');

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ success: false, code: ErrorCodes.UNAUTHORIZED });
  });

  it('returns 403 when a non-admin tries to delete', async () => {
    mocks.assertOrgAdmin.mockRejectedValue(
      new AppError('Automation actor must be an organization admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403)
    );

    const response = await request('DELETE', `/assets/${ASSET_ID}`);

    expect(response.status).toBe(403);
    expect(mocks.deleteAssetService).not.toHaveBeenCalled();
  });

  it('preserves not-found errors from the generic service', async () => {
    mocks.getAssetService.mockRejectedValue(new AppError('Asset not found', ErrorCodes.ASSET_NOT_FOUND, 404));

    expect((await request('GET', `/assets/${ASSET_ID}`)).status).toBe(404);
  });

  it('returns 404 when the asset disappears during deletion', async () => {
    mocks.deleteAssetService.mockResolvedValue(null);

    expect((await request('DELETE', `/assets/${ASSET_ID}`)).status).toBe(404);
  });

  it('preserves ASSET_IN_USE when deletion is rejected', async () => {
    mocks.deleteAssetService.mockRejectedValue(new AppError('Asset is still in use', ErrorCodes.ASSET_IN_USE, 409));

    const response = await request('DELETE', `/assets/${ASSET_ID}`);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ success: false, code: ErrorCodes.ASSET_IN_USE });
  });

  it('documents all four generic routes under the Public API Assets tag', async () => {
    const spec = enrichPublicApiOpenApiSpec((await generateSpecs(app)) as never) as {
      paths: Record<string, Record<string, { summary?: string; tags?: string[] }>>;
    };

    expect(spec.paths['/public-api/v1/assets'].get).toMatchObject({
      summary: 'List assets',
      tags: ['Public API Assets']
    });
    expect(spec.paths['/public-api/v1/assets/{assetId}']).toMatchObject({
      get: { summary: 'Get an asset', tags: ['Public API Assets'] },
      patch: { summary: 'Update an asset', tags: ['Public API Assets'] },
      delete: { summary: 'Delete an asset', tags: ['Public API Assets'] }
    });
  });
});
