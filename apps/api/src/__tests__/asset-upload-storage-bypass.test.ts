import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  createOrGetAssetByStorageKey: vi.fn(),
  getAssetOrganizationIdsByAssetIds: vi.fn(),
  getAssetOrganizationIdsByStorageKeys: vi.fn(),
  getMeteredBytesByStorageKey: vi.fn(),
  getAssetById: vi.fn(),
  deleteAsset: vi.fn(),
  finalizeHlsAsset: vi.fn(),
  createHlsAssetPlaceholder: vi.fn(),
  assertStorageCapacityOrThrow: vi.fn(),
  assertVideoUploadPlan: vi.fn(),
  headVideoObject: vi.fn(),
  isRedisConfigured: vi.fn(),
  s3Send: vi.fn()
}));

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    createOrGetAssetByStorageKey: mocks.createOrGetAssetByStorageKey,
    getAssetOrganizationIdsByAssetIds: mocks.getAssetOrganizationIdsByAssetIds,
    getAssetOrganizationIdsByStorageKeys: mocks.getAssetOrganizationIdsByStorageKeys,
    getMeteredBytesByStorageKey: mocks.getMeteredBytesByStorageKey,
    getAssetById: mocks.getAssetById,
    deleteAsset: mocks.deleteAsset,
    finalizeHlsAsset: mocks.finalizeHlsAsset,
    createHlsAssetPlaceholder: mocks.createHlsAssetPlaceholder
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
  assertVideoUploadPlan: mocks.assertVideoUploadPlan
}));

vi.mock('@cio/core/utils/s3', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, headVideoObject: mocks.headVideoObject, headDocumentObject: vi.fn() };
});

vi.mock('@cio/core/config/storage', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    getS3Client: () => ({ send: mocks.s3Send }),
    getStorageConfig: () => ({ bucketVideos: 'videos' })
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
  createAssetFromUploadService,
  finalizeHlsAssetService,
  initHlsAssetService
} from '@cio/core/services/assets/assets';
import { ZInitHlsAsset } from '@cio/utils/validation/assets';
import type { TAssetCreateUpload } from '@cio/utils/validation/assets';

const ORG_ID = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const ASSET_ID = 'd7efc006-e133-4aee-9944-0bce676407bc';
const PROFILE_ID = 'c1a2b3c4-d5e6-4f70-8a1b-9c0d1e2f3a4b';

function uploadAsset(overrides: Partial<TAssetCreateUpload> = {}): TAssetCreateUpload {
  return {
    kind: 'video',
    provider: 'upload',
    storageProvider: 's3',
    storageKey: `${ORG_ID}/video.mp4`,
    isExternal: false,
    ...overrides
  } as TAssetCreateUpload;
}

describe('asset upload storage bypasses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(false);
    mocks.getAssetOrganizationIdsByAssetIds.mockResolvedValue(new Map());
    mocks.getAssetOrganizationIdsByStorageKeys.mockResolvedValue(new Map());
    mocks.getMeteredBytesByStorageKey.mockResolvedValue(0);
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
    mocks.assertVideoUploadPlan.mockResolvedValue(undefined);
    mocks.headVideoObject.mockResolvedValue({ exists: true, byteSize: 5000 });
    mocks.createOrGetAssetByStorageKey.mockResolvedValue({ id: ASSET_ID, kind: 'video', provider: 'upload' });
  });

  it('meters an uploaded asset that claims isExternal: true', async () => {
    await createAssetFromUploadService(ORG_ID, PROFILE_ID, uploadAsset({ isExternal: true, byteSize: 100 }));

    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(ORG_ID, 5000, expect.anything());
    expect(mocks.createOrGetAssetByStorageKey.mock.calls[0][0]).toMatchObject({ isExternal: false, byteSize: 5000 });
  });

  it('meters the real object size when the client reports byteSize 0 or omits it', async () => {
    await createAssetFromUploadService(ORG_ID, PROFILE_ID, uploadAsset({ byteSize: 0 }));
    await createAssetFromUploadService(ORG_ID, PROFILE_ID, uploadAsset({ byteSize: undefined }));

    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledTimes(2);
    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenNthCalledWith(1, ORG_ID, 5000, expect.anything());
  });

  it('refuses an uploaded video on a plan without video upload', async () => {
    mocks.assertVideoUploadPlan.mockRejectedValue(new AppError('upgrade', ErrorCodes.UPGRADE_REQUIRED, 403));

    await expect(createAssetFromUploadService(ORG_ID, PROFILE_ID, uploadAsset({ byteSize: 1 }))).rejects.toMatchObject({
      code: ErrorCodes.UPGRADE_REQUIRED
    });
    expect(mocks.createOrGetAssetByStorageKey).not.toHaveBeenCalled();
  });

  it('rejects an HLS init with byteSize 0', () => {
    expect(ZInitHlsAsset.safeParse({ fileName: 'a.mp4', byteSize: 0, mimeType: 'video/mp4' }).success).toBe(false);
    expect(ZInitHlsAsset.safeParse({ fileName: 'a.mp4', byteSize: 1, mimeType: 'video/mp4' }).success).toBe(true);
  });

  it('refuses an HLS init on a plan without video upload', async () => {
    mocks.assertVideoUploadPlan.mockRejectedValue(new AppError('upgrade', ErrorCodes.UPGRADE_REQUIRED, 403));

    await expect(
      initHlsAssetService(ORG_ID, PROFILE_ID, { fileName: 'a.mp4', byteSize: 10, mimeType: 'video/mp4' })
    ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED });
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
  });
});

describe('HLS finalize measures stored bytes', () => {
  const finalizeInput = {
    manifestKey: `${ASSET_ID}/hls/master.m3u8`,
    durationSeconds: 10,
    byteSize: 1
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
    mocks.getAssetById.mockResolvedValue({ id: ASSET_ID, status: 'processing', byteSize: 10, metadata: {} });
    mocks.finalizeHlsAsset.mockImplementation(async (_id: string, _org: string, values: { byteSize: number }) => ({
      id: ASSET_ID,
      byteSize: values.byteSize
    }));
    mocks.deleteAsset.mockResolvedValue({ id: ASSET_ID });
  });

  function storedObjects(sizes: number[]) {
    mocks.s3Send.mockResolvedValue({
      Contents: sizes.map((Size, index) => ({ Key: `${ASSET_ID}/hls/${index}.ts`, Size })),
      IsTruncated: false
    });
  }

  it('stores the measured size, not the client value', async () => {
    storedObjects([4000, 6000]);

    await finalizeHlsAssetService(ORG_ID, ASSET_ID, PROFILE_ID, finalizeInput as never);

    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(ORG_ID, 9990);
    expect(mocks.finalizeHlsAsset.mock.calls[0][2]).toMatchObject({ byteSize: 10000 });
  });

  it('rejects and deletes the asset when the stored bytes exceed the limit', async () => {
    storedObjects([4000, 6000]);
    mocks.assertStorageCapacityOrThrow.mockRejectedValue(
      new AppError('limit', ErrorCodes.STORAGE_LIMIT_REACHED, 403, 'storageBytes')
    );

    await expect(finalizeHlsAssetService(ORG_ID, ASSET_ID, PROFILE_ID, finalizeInput as never)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });
    expect(mocks.deleteAsset).toHaveBeenCalledWith(ASSET_ID, ORG_ID);
    expect(mocks.finalizeHlsAsset).not.toHaveBeenCalled();
  });

  it('rejects a finalize with nothing stored', async () => {
    storedObjects([]);

    await expect(finalizeHlsAssetService(ORG_ID, ASSET_ID, PROFILE_ID, finalizeInput as never)).rejects.toMatchObject({
      statusCode: 409
    });
    expect(mocks.finalizeHlsAsset).not.toHaveBeenCalled();
  });
});
