import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  storageConfigured: true,
  createOrGetAssetByStorageKey: vi.fn(),
  getActiveAssetBySourceUrl: vi.fn(),
  headS3ObjectSize: vi.fn()
}));

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    createOrGetAssetByStorageKey: mocks.createOrGetAssetByStorageKey,
    getActiveAssetBySourceUrl: mocks.getActiveAssetBySourceUrl
  };
});

vi.mock('@cio/core/utils/s3', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, headS3ObjectSize: mocks.headS3ObjectSize };
});

vi.mock('@cio/core/config/storage', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    getStorageConfig: () => {
      if (!mocks.storageConfigured) throw new Error('Object storage is not configured');

      return { bucketMedia: 'media', mediaPublicBaseUrl: 'https://media.example.com' };
    }
  };
});

import { registerImageAsset } from '@cio/core/services/block/image-assets';

const orgId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const otherOrgId = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const nanoId = 'V1StGXR8_Z5jdHi6B-myT';
const ownKey = `${orgId}/${nanoId}-diagram.png`;
const ownUrl = `https://media.example.com/${ownKey}`;

describe('registerImageAsset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storageConfigured = true;
    mocks.getActiveAssetBySourceUrl.mockResolvedValue(null);
    mocks.headS3ObjectSize.mockResolvedValue(2048);
    mocks.createOrGetAssetByStorageKey.mockImplementation(async (values) => ({ id: 'asset-1', ...values }));
  });

  it('records a stored image as an active image asset titled by its file name', async () => {
    const asset = await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(asset).toMatchObject({ kind: 'image', title: 'diagram.png', mimeType: 'image/png', byteSize: 2048 });
    expect(mocks.createOrGetAssetByStorageKey).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: orgId,
        kind: 'image',
        provider: 'upload',
        storageKey: ownKey,
        sourceUrl: ownUrl,
        status: 'active',
        isExternal: false
      }),
      undefined
    );
  });

  it('returns the existing asset instead of creating a second one for the same url', async () => {
    mocks.getActiveAssetBySourceUrl.mockResolvedValue({ id: 'existing' });

    const asset = await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(asset).toEqual({ id: 'existing' });
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('skips images served from elsewhere', async () => {
    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: 'https://images.unsplash.com/photo-1.png'
    });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('skips an image whose key belongs to another organization', async () => {
    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: `https://media.example.com/${otherOrgId}/${nanoId}-diagram.png`
    });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('skips an image whose file is not in storage yet', async () => {
    mocks.headS3ObjectSize.mockResolvedValue(null);

    const asset = await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('keeps an unprefixed dashboard upload for the organization that saved it', async () => {
    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: `https://media.example.com/${nanoId}-photo.jpg`
    });

    expect(asset).toMatchObject({ title: 'photo.jpg', mimeType: 'image/jpeg' });
  });

  it('skips registration without throwing when object storage is not configured', async () => {
    mocks.storageConfigured = false;

    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: 'https://images.unsplash.com/photo.jpg'
    });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('registers a stored image by its path when the saved URL carries a query string', async () => {
    const asset = await registerImageAsset({ organizationId: orgId, profileId: null, url: `${ownUrl}?v=1#top` });

    expect(asset).toMatchObject({ kind: 'image', mimeType: 'image/png', storageKey: ownKey, sourceUrl: ownUrl });
  });
});
