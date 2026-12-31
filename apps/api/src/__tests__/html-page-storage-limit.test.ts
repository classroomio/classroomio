import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  createAsset: vi.fn(),
  lockAccountRoot: vi.fn(),
  assertStorageCapacityOrThrow: vi.fn(),
  uploadToS3: vi.fn(),
  deleteFromS3: vi.fn()
}));

vi.mock('@cio/db/drizzle', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    db: { transaction: async (run: (tx: unknown) => unknown) => run({ __tx: true }) }
  };
});

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, createAsset: mocks.createAsset };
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
  return { ...actual, uploadToS3: mocks.uploadToS3, deleteFromS3: mocks.deleteFromS3 };
});

vi.mock('@cio/core/config/storage', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, getStorageConfig: () => ({ bucketDocuments: 'documents' }) };
});

import { createHtmlPage } from '@cio/core/services/block/html-page';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const page = {
  organizationId,
  profileId: 'c1a2b3c4-d5e6-4f70-8a1b-9c0d1e2f3a4b',
  name: 'quiz.html',
  html: '<p>Hi</p>'
};

describe('createHtmlPage storage limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uploadToS3.mockResolvedValue({ success: true });
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
    mocks.createAsset.mockImplementation(async (values) => ({ id: 'asset-1', ...values }));
  });

  it('counts the page toward the account storage limit under the account lock', async () => {
    await expect(createHtmlPage(page)).resolves.toMatchObject({ assetId: 'asset-1', size: 9 });

    expect(mocks.lockAccountRoot).toHaveBeenCalledWith(organizationId, { __tx: true });
    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(organizationId, 9, { __tx: true });
    expect(mocks.createAsset).toHaveBeenCalledWith(expect.objectContaining({ kind: 'html', byteSize: 9 }), {
      __tx: true
    });
  });

  it('refuses a page past the storage limit and removes the stored file', async () => {
    mocks.assertStorageCapacityOrThrow.mockRejectedValue(
      new AppError('Storage limit reached', ErrorCodes.STORAGE_LIMIT_REACHED, 403, 'storageBytes')
    );

    await expect(createHtmlPage(page)).rejects.toMatchObject({ code: ErrorCodes.STORAGE_LIMIT_REACHED });

    expect(mocks.createAsset).not.toHaveBeenCalled();
    expect(mocks.deleteFromS3).toHaveBeenCalledWith(expect.objectContaining({ Bucket: 'documents' }));
  });
});
