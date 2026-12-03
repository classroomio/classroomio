import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  getOrgSsoInfo: vi.fn(),
  discoverSso: vi.fn(),
  getAssetById: vi.fn(),
  getMediaTranscriptByAsset: vi.fn(),
  getPendingOrgInviteForUser: vi.fn(),
  updateUser: vi.fn(),
  isUserOrgAdmin: vi.fn()
}));

vi.mock('@cio/db/queries/organization', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/db/queries/organization')>();

  return { ...original, isUserOrgAdmin: mocks.isUserOrgAdmin };
});

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (context: Context, next: Next) => {
    context.set('user', { id: 'profile-1', email: 'student@example.com' });
    await next();
  }
}));

vi.mock('@api/middlewares/rate-limiter', () => ({
  createRateLimiter: () => async (_context: Context, next: Next) => next()
}));

vi.mock('@api/services/auth/sso', () => ({
  getOrgSsoInfo: mocks.getOrgSsoInfo,
  discoverSso: mocks.discoverSso
}));

vi.mock('@cio/db/queries/assets', () => ({ getAssetById: mocks.getAssetById }));
vi.mock('@cio/db/queries', () => ({ getMediaTranscriptByAsset: mocks.getMediaTranscriptByAsset }));

vi.mock('@api/services/account', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/account')>();

  return { ...original, updateUser: mocks.updateUser };
});

vi.mock('@api/services/organization/invite', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/organization/invite')>();

  return { ...original, getPendingOrgInviteForUser: mocks.getPendingOrgInviteForUser };
});

import { accountRouter } from './account/account';
import { hlsRouter } from './hls/hls';
import { inviteRouter } from './invite/invite';
import { ssoDiscoveryRouter } from './sso/discovery';
import { orgAdminOrApiKeyMiddleware } from '@api/middlewares/org-admin-or-api-key';
import { transcriptsRouter } from './transcripts/transcripts';

const ORG_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const ASSET_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

async function expectInvalidId(response: Response, label: string) {
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    success: false,
    error: `Invalid ${label} ID`,
    code: ErrorCodes.VALIDATION_ERROR
  });
}

describe('public routes that take an id in the path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrgSsoInfo.mockResolvedValue({ hasSso: false });
    mocks.getAssetById.mockResolvedValue(null);
  });

  it('GET /sso/org/:orgId answers 400 for a malformed org id without reading SSO config', async () => {
    const app = new Hono().route('/sso', ssoDiscoveryRouter);

    await expectInvalidId(await app.request('/sso/org/not-a-uuid'), 'organization');
    expect(mocks.getOrgSsoInfo).not.toHaveBeenCalled();
  });

  it('GET /sso/org/:orgId still serves a well-formed org id', async () => {
    const app = new Hono().route('/sso', ssoDiscoveryRouter);

    const response = await app.request(`/sso/org/${ORG_ID}`);

    expect(response.status).toBe(200);
    expect(mocks.getOrgSsoInfo).toHaveBeenCalledWith(ORG_ID);
  });

  it('GET /transcripts/:assetId/track.vtt answers 400 for a malformed asset id without a lookup', async () => {
    const app = new Hono().route('/transcripts', transcriptsRouter);

    await expectInvalidId(await app.request('/transcripts/not-a-uuid/track.vtt'), 'asset');
    expect(mocks.getAssetById).not.toHaveBeenCalled();
  });

  it('GET /transcripts/:assetId/track.vtt looks up a well-formed asset id', async () => {
    const app = new Hono().route('/transcripts', transcriptsRouter);

    await app.request(`/transcripts/${ASSET_ID}/track.vtt`);

    expect(mocks.getAssetById).toHaveBeenCalledWith(ASSET_ID);
  });

  it('GET /hls/:assetId/* answers 400 for a malformed asset id without a lookup', async () => {
    const app = new Hono().route('/hls', hlsRouter);

    await expectInvalidId(await app.request('/hls/not-a-uuid/master.m3u8'), 'asset');
    expect(mocks.getAssetById).not.toHaveBeenCalled();
  });
});

describe('routes that read the cio-org-id header without an org middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPendingOrgInviteForUser.mockResolvedValue(null);
    mocks.updateUser.mockResolvedValue({ id: 'profile-1' });
  });

  it('GET /invite/organization/pending answers 400 for a malformed org id without a lookup', async () => {
    const app = new Hono().route('/invite', inviteRouter);

    const response = await app.request('/invite/organization/pending', { headers: { 'cio-org-id': 'not-a-uuid' } });

    await expectInvalidId(response, 'organization');
    expect(mocks.getPendingOrgInviteForUser).not.toHaveBeenCalled();
  });

  it('GET /invite/organization/pending still answers null when no org id is sent', async () => {
    const app = new Hono().route('/invite', inviteRouter);

    const response = await app.request('/invite/organization/pending');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: null });
  });

  it('GET /invite/organization/pending looks up a well-formed org id', async () => {
    const app = new Hono().route('/invite', inviteRouter);

    await app.request('/invite/organization/pending', { headers: { 'cio-org-id': ORG_ID } });

    expect(mocks.getPendingOrgInviteForUser).toHaveBeenCalledWith(ORG_ID, 'student@example.com');
  });

  it('PUT /account/profile answers 400 for a malformed org id without updating the profile', async () => {
    const app = new Hono().route('/account', accountRouter);

    const response = await app.request('/account/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'cio-org-id': 'not-a-uuid' },
      body: JSON.stringify({ fullname: 'Ada Lovelace' })
    });

    await expectInvalidId(response, 'organization');
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});

describe('orgAdminOrApiKeyMiddleware', () => {
  const app = new Hono().get('/probe', orgAdminOrApiKeyMiddleware, (c) => c.json({ success: true }));

  it('answers 400 for a malformed org id header before checking admin status', async () => {
    mocks.isUserOrgAdmin.mockClear();

    const response = await app.request('/probe', { headers: { 'cio-org-id': 'not-a-uuid' } });

    await expectInvalidId(response, 'organization');
    expect(mocks.isUserOrgAdmin).not.toHaveBeenCalled();
  });
});
