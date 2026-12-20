import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  storageConfigured: true,
  createOrGetAssetByStorageKey: vi.fn(),
  getActiveAssetBySourceUrl: vi.fn(),
  headS3Object: vi.fn(),
  getAssetOrganizationIdsByStorageKeys: vi.fn(),
  getMeteredBytesByStorageKey: vi.fn(),
  lockAccountRoot: vi.fn(),
  assertStorageCapacityOrThrow: vi.fn()
}));

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    createOrGetAssetByStorageKey: mocks.createOrGetAssetByStorageKey,
    getActiveAssetBySourceUrl: mocks.getActiveAssetBySourceUrl,
    getAssetOrganizationIdsByStorageKeys: mocks.getAssetOrganizationIdsByStorageKeys,
    getMeteredBytesByStorageKey: mocks.getMeteredBytesByStorageKey
  };
});

vi.mock('@cio/db/queries/limits', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, lockAccountRoot: mocks.lockAccountRoot };
});

vi.mock('@cio/core/services/assets/storage-limit', () => ({
  assertStorageCapacityOrThrow: mocks.assertStorageCapacityOrThrow
}));

vi.mock('@cio/core/utils/s3', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, headS3Object: mocks.headS3Object };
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
    mocks.headS3Object.mockResolvedValue({ size: 2048, contentType: 'image/png' });
    mocks.getAssetOrganizationIdsByStorageKeys.mockResolvedValue(new Map());
    mocks.createOrGetAssetByStorageKey.mockImplementation(async (values) => ({ id: 'asset-1', ...values }));
    mocks.getMeteredBytesByStorageKey.mockResolvedValue(0);
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
  });

  it('counts a newly registered image toward the account storage limit under the account lock', async () => {
    await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(mocks.lockAccountRoot).toHaveBeenCalledWith(orgId, undefined);
    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(orgId, 2048, undefined);
  });

  it('refuses to register an image past the storage limit', async () => {
    mocks.assertStorageCapacityOrThrow.mockRejectedValue(
      new AppError('Storage limit reached', ErrorCodes.STORAGE_LIMIT_REACHED, 403, 'storageBytes')
    );

    await expect(registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl })).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('does not check storage for an image the library already holds', async () => {
    mocks.getActiveAssetBySourceUrl.mockResolvedValue({ id: 'existing' });

    await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(mocks.assertStorageCapacityOrThrow).not.toHaveBeenCalled();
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
      undefined,
      { updateOnConflict: false }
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
    mocks.headS3Object.mockResolvedValue(null);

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

    expect(asset).toMatchObject({ title: 'photo.jpg', mimeType: 'image/png' });
  });

  it('skips media derived from another asset, such as a video thumbnail, so deleting its row never exposes it to cleanup', async () => {
    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: 'https://media.example.com/thumbnails/d7efc006-e133-4aee-9944-0bce676407bc/frame-1.jpg'
    });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('skips an unprefixed key that another organization already holds', async () => {
    const key = `${nanoId}-photo.jpg`;
    mocks.getAssetOrganizationIdsByStorageKeys.mockResolvedValue(new Map([[key, [otherOrgId]]]));

    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: `https://media.example.com/${key}`
    });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('reads the stored content type, so a mismatched file name does not decide the type', async () => {
    mocks.headS3Object.mockResolvedValue({ size: 10, contentType: 'image/jpeg; charset=binary' });

    const asset = await registerImageAsset({
      organizationId: orgId,
      profileId: null,
      url: `https://media.example.com/${orgId}/${nanoId}-diagram.bin`
    });

    expect(asset).toMatchObject({ mimeType: 'image/jpeg', title: 'diagram.bin' });
  });

  it('skips a stored file whose content type is not an image', async () => {
    mocks.headS3Object.mockResolvedValue({ size: 10, contentType: 'application/pdf' });

    const asset = await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('never rewrites the row that already holds the storage key, and ignores a non-image row', async () => {
    mocks.createOrGetAssetByStorageKey.mockResolvedValue({ id: 'doc-1', kind: 'document' });

    const asset = await registerImageAsset({ organizationId: orgId, profileId: null, url: ownUrl });

    expect(asset).toBeNull();
    expect(mocks.createOrGetAssetByStorageKey).toHaveBeenCalledWith(expect.anything(), undefined, {
      updateOnConflict: false
    });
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
