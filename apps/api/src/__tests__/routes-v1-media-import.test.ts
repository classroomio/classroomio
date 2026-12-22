import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/v1/media/import', () => ({ importPublicApiVideoService: vi.fn() }));
vi.mock('@api/services/v1/media/assets', () => ({
  completePublicApiVideoUploadService: vi.fn(),
  createPublicApiAssetUploadService: vi.fn(),
  createPublicApiDocumentUploadService: vi.fn()
}));
vi.mock('@api/services/v1/media/thumbnails', () => ({
  getPublicApiAssetThumbnailsService: vi.fn(),
  regeneratePublicApiAssetThumbnailsService: vi.fn(),
  selectPublicApiAssetThumbnailService: vi.fn()
}));
vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(async () => 'reservation-1'),
  completeMcpAutomationUsage: vi.fn(async () => undefined),
  releaseMcpAutomationUsage: vi.fn(async () => undefined)
}));
vi.mock('@api/services/organization/automation-key', () => ({
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope))
}));

import type { TOrganizationApiKey } from '@cio/db/types';
import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { importPublicApiVideoService } from '@api/services/v1/media/import';
import { completeMcpAutomationUsage, reserveMcpAutomationUsage } from '@api/services/organization/automation-usage';
import { publicApiScopesMiddleware } from '@api/middlewares/public-api-scopes';
import { v1AutomationUsageMiddleware } from '@api/middlewares/v1-automation-usage';
import { v1AssetsRouter } from '@api/routes/v1/media/assets';

const ASSET_ID = '000000a1-0000-4000-8000-0000000000a1';
const LINK = 'https://zoom.us/rec/download/abc?access_token=t';

function buildApp(scopes: string[]) {
  const apiKey = { id: 'api-key', organizationId: 'org-1', type: 'api', scopes } as unknown as TOrganizationApiKey;
  const v1 = new Hono()
    .use('*', async (c, next) => {
      c.set('orgId', 'org-1');
      c.set('actorId', 'actor-1');
      c.set('automationKey', apiKey);
      await next();
    })
    .use('*', publicApiScopesMiddleware)
    .use('*', v1AutomationUsageMiddleware)
    .route('/assets', v1AssetsRouter);

  return new Hono().route('/public-api/v1', v1);
}

const send = (body: unknown, scopes = ['public_api:*']) =>
  buildApp(scopes).request('/public-api/v1/assets/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

describe('POST /public-api/v1/assets/import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 202 with the reserved asset', async () => {
    const data = { assetId: ASSET_ID, title: 'Weekly class', status: 'processing', hlsStatus: 'none' };
    vi.mocked(importPublicApiVideoService).mockResolvedValue(data);

    const response = await send({ url: LINK, title: 'Weekly class' });

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ success: true, data });
    expect(importPublicApiVideoService).toHaveBeenCalledWith('org-1', 'actor-1', { url: LINK, title: 'Weekly class' });
  });

  it('counts as one write request on an API key, not as an MCP tool call', async () => {
    vi.mocked(importPublicApiVideoService).mockResolvedValue({
      assetId: ASSET_ID,
      title: 'x',
      status: 'processing',
      hlsStatus: 'none'
    });

    await send({ url: LINK });

    expect(reserveMcpAutomationUsage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'api' }),
      'write',
      'pending POST'
    );
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('reservation-1', expect.stringContaining('POST'), 0);
  });

  it('rejects a link that is not http or https before calling the service', async () => {
    const response = await send({ url: 'ftp://example.com/video.mp4' });

    expect(response.status).toBe(400);
    expect(importPublicApiVideoService).not.toHaveBeenCalled();
  });

  it('rejects a key without media:write', async () => {
    const response = await send({ url: LINK }, ['course:read']);

    expect(response.status).toBe(403);
    expect(importPublicApiVideoService).not.toHaveBeenCalled();
  });

  it("passes the service's error through", async () => {
    vi.mocked(importPublicApiVideoService).mockRejectedValue(
      new AppError('Share the file with Anyone with the link.', ErrorCodes.IMPORT_SOURCE_NOT_VIDEO, 422)
    );

    const response = await send({ url: LINK });
    const body = (await response.json()) as { code: string; error: string };

    expect(response.status).toBe(422);
    expect(body.code).toBe('IMPORT_SOURCE_NOT_VIDEO');
    expect(body.error).toContain('Anyone with the link');
  });
});
