import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  createOrGetAssetByStorageKey: vi.fn(),
  createAssetAndUsage: vi.fn(),
  getAssetOrganizationIdsByAssetIds: vi.fn(),
  getAssetOrganizationIdsByStorageKeys: vi.fn(),
  getMeteredBytesByStorageKey: vi.fn(),
  getAssetById: vi.fn(),
  updateAsset: vi.fn(),
  assertStorageCapacityOrThrow: vi.fn(),
  isRedisConfigured: vi.fn(),
  enqueueMediaPostProcessingSpy: vi.fn()
}));

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    createOrGetAssetByStorageKey: mocks.createOrGetAssetByStorageKey,
    createAssetAndUsage: mocks.createAssetAndUsage,
    getAssetOrganizationIdsByAssetIds: mocks.getAssetOrganizationIdsByAssetIds,
    getAssetOrganizationIdsByStorageKeys: mocks.getAssetOrganizationIdsByStorageKeys,
    getMeteredBytesByStorageKey: mocks.getMeteredBytesByStorageKey,
    getAssetById: mocks.getAssetById,
    updateAsset: mocks.updateAsset
  };
});

vi.mock('@cio/db/drizzle', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    db: { transaction: async (run: (tx: unknown) => unknown) => run({ __tx: true }) }
  };
});

vi.mock('@cio/db/queries/limits', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, lockAccountRoot: vi.fn() };
});

vi.mock('@cio/core/services/assets/storage-limit', () => ({
  assertStorageCapacityOrThrow: mocks.assertStorageCapacityOrThrow
}));

vi.mock('@cio/core/services/organization/plan-features', () => ({
  assertVideoUploadPlan: async () => undefined
}));

vi.mock('@cio/core/utils/s3', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    headVideoObject: async () => ({ exists: false, byteSize: 0 }),
    headDocumentObject: async () => ({ exists: false, byteSize: 0 })
  };
});

vi.mock('@cio/jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, isRedisConfigured: mocks.isRedisConfigured };
});

vi.mock('@cio/core/services/jobs/media-jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, startMediaJob: vi.fn().mockResolvedValue({ id: 'media-job-1' }) };
});

import {
  createAndAttachAssetService,
  createAssetFromUploadService,
  updateAssetService
} from '@cio/core/services/assets/assets';
import type { TAssetCreateAndAttach, TAssetCreateUpload } from '@cio/utils/validation/assets';

const callerOrgId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const otherOrgId = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';
const foreignAssetId = 'd7efc006-e133-4aee-9944-0bce676407bc';
const profileId = 'c1a2b3c4-d5e6-4f70-8a1b-9c0d1e2f3a4b';

function uploadAsset(overrides: Partial<TAssetCreateUpload> = {}): TAssetCreateUpload {
  return {
    kind: 'video',
    provider: 'upload',
    storageProvider: 's3',
    byteSize: 1000,
    isExternal: false,
    ...overrides
  } as TAssetCreateUpload;
}

describe('asset storage key ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(false);
    mocks.getAssetOrganizationIdsByAssetIds.mockResolvedValue(new Map());
    mocks.getAssetOrganizationIdsByStorageKeys.mockResolvedValue(new Map());
    mocks.getMeteredBytesByStorageKey.mockResolvedValue(0);
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
    mocks.createOrGetAssetByStorageKey.mockResolvedValue({
      id: 'asset-1',
      organizationId: callerOrgId,
      kind: 'video',
      provider: 'upload',
      storageKey: 'placeholder'
    });
    mocks.createAssetAndUsage.mockResolvedValue({
      asset: {
        id: 'asset-1',
        organizationId: callerOrgId,
        kind: 'video',
        provider: 'upload',
        storageKey: 'placeholder'
      },
      usage: { id: 'usage-1' }
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createAssetFromUploadService', () => {
    it('rejects a storage key prefixed with another organization id', async () => {
      const storageKey = `${otherOrgId}/some-video.mp4`;

      await expect(
        createAssetFromUploadService(callerOrgId, profileId, uploadAsset({ storageKey }))
      ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

      expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
      expect(mocks.assertStorageCapacityOrThrow).not.toHaveBeenCalled();
    });

    it('rejects a storage key scoped to another organization asset id', async () => {
      const storageKey = `${foreignAssetId}/source.mp4`;
      mocks.getAssetOrganizationIdsByAssetIds.mockResolvedValue(new Map([[foreignAssetId, otherOrgId]]));

      await expect(
        createAssetFromUploadService(callerOrgId, profileId, uploadAsset({ storageKey }))
      ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

      expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
    });

    it('rejects a bare key another organization already claims', async () => {
      const storageKey = 'legacy-key-no-prefix.mp4';
      mocks.getAssetOrganizationIdsByStorageKeys.mockResolvedValue(new Map([[storageKey, [otherOrgId]]]));

      await expect(
        createAssetFromUploadService(callerOrgId, profileId, uploadAsset({ storageKey }))
      ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

      expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
    });

    it('allows a storage key prefixed with the caller’s own organization id', async () => {
      const storageKey = `${callerOrgId}/some-video.mp4`;

      await expect(
        createAssetFromUploadService(callerOrgId, profileId, uploadAsset({ storageKey }))
      ).resolves.toBeDefined();

      expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(callerOrgId, 1000, { __tx: true });
      expect(mocks.createOrGetAssetByStorageKey).toHaveBeenCalledOnce();
    });

    it('allows a storage key scoped to one of the caller’s own existing assets', async () => {
      const ownAssetId = 'f3e2d1c0-0000-4000-8000-000000000000';
      const storageKey = `${ownAssetId}/source.mp4`;
      mocks.getAssetOrganizationIdsByAssetIds.mockResolvedValue(new Map([[ownAssetId, callerOrgId]]));

      await expect(
        createAssetFromUploadService(callerOrgId, profileId, uploadAsset({ storageKey }))
      ).resolves.toBeDefined();

      expect(mocks.createOrGetAssetByStorageKey).toHaveBeenCalledOnce();
    });

    it('allows a brand new key with no determinable owner', async () => {
      const storageKey = 'unprefixed-new-upload.mp4';

      await expect(
        createAssetFromUploadService(callerOrgId, profileId, uploadAsset({ storageKey }))
      ).resolves.toBeDefined();

      expect(mocks.createOrGetAssetByStorageKey).toHaveBeenCalledOnce();
    });

    it('does not check ownership for non-upload providers', async () => {
      await expect(
        createAssetFromUploadService(
          callerOrgId,
          profileId,
          uploadAsset({ provider: 'youtube', storageKey: undefined, sourceUrl: 'https://youtube.com/watch?v=abc' })
        )
      ).resolves.toBeDefined();

      expect(mocks.getAssetOrganizationIdsByAssetIds).not.toHaveBeenCalled();
      expect(mocks.getAssetOrganizationIdsByStorageKeys).not.toHaveBeenCalled();
      expect(mocks.createOrGetAssetByStorageKey).toHaveBeenCalledOnce();
    });
  });

  describe('createAndAttachAssetService', () => {
    const attach: TAssetCreateAndAttach['attach'] = {
      targetType: 'lesson',
      targetId: 'lesson-1',
      slotType: 'lesson_video'
    };

    it('rejects a storage key scoped to another organization asset id before attaching', async () => {
      const storageKey = `${foreignAssetId}/source.mp4`;
      mocks.getAssetOrganizationIdsByAssetIds.mockResolvedValue(new Map([[foreignAssetId, otherOrgId]]));

      await expect(
        createAndAttachAssetService(callerOrgId, profileId, { asset: uploadAsset({ storageKey }), attach })
      ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

      expect(mocks.createAssetAndUsage).not.toHaveBeenCalled();
    });

    it('allows a storage key owned by the caller’s own organization', async () => {
      const storageKey = `${callerOrgId}/some-video.mp4`;

      await expect(
        createAndAttachAssetService(callerOrgId, profileId, { asset: uploadAsset({ storageKey }), attach })
      ).resolves.toBeDefined();

      expect(mocks.createAssetAndUsage).toHaveBeenCalledOnce();
    });
  });

  describe('updateAssetService', () => {
    const assetId = 'e4d3c2b1-0000-4000-8000-000000000000';

    function storedAsset(overrides: Record<string, unknown> = {}) {
      return {
        id: assetId,
        organizationId: callerOrgId,
        kind: 'image',
        provider: 'upload',
        status: 'archived',
        isExternal: false,
        byteSize: 5000,
        metadata: {},
        ...overrides
      };
    }

    beforeEach(() => {
      mocks.updateAsset.mockImplementation(async (_id, _orgId, data) => storedAsset(data));
    });

    it('checks storage for the bytes an archived upload brings back when it is restored', async () => {
      mocks.getAssetById.mockResolvedValue(storedAsset());

      await expect(updateAssetService(callerOrgId, assetId, { status: 'active' })).resolves.toMatchObject({
        status: 'active'
      });

      expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(callerOrgId, 5000, { __tx: true });
    });

    it('refuses to restore an archived upload past the storage limit', async () => {
      mocks.getAssetById.mockResolvedValue(storedAsset());
      mocks.assertStorageCapacityOrThrow.mockRejectedValue(
        new AppError('Storage limit reached', ErrorCodes.STORAGE_LIMIT_REACHED, 403, 'storageBytes')
      );

      await expect(updateAssetService(callerOrgId, assetId, { status: 'active' })).rejects.toMatchObject({
        code: ErrorCodes.STORAGE_LIMIT_REACHED
      });

      expect(mocks.updateAsset).not.toHaveBeenCalled();
    });

    it('does not check storage when an asset is renamed or is already active', async () => {
      mocks.getAssetById.mockResolvedValue(storedAsset({ status: 'active' }));

      await updateAssetService(callerOrgId, assetId, { title: 'Renamed' });
      await updateAssetService(callerOrgId, assetId, { status: 'active' });

      expect(mocks.assertStorageCapacityOrThrow).not.toHaveBeenCalled();
    });
  });
});
