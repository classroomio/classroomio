import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@cio/utils/errors';

const GIGABYTE = 1024 ** 3;

const mocks = vi.hoisted(() => ({
  getActiveOrganizationPlan: vi.fn(),
  sumAccountStorageBytes: vi.fn(),
  listAccountOrgIdsFor: vi.fn(),
  listActiveLimitGrants: vi.fn(),
  env: { PUBLIC_IS_SELFHOSTED: 'false' as string | undefined }
}));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan
}));
vi.mock('@cio/db/queries/limits', () => ({
  sumAccountStorageBytes: mocks.sumAccountStorageBytes,
  listAccountOrgIdsFor: mocks.listAccountOrgIdsFor,
  listActiveLimitGrants: mocks.listActiveLimitGrants
}));
vi.mock('@cio/core/config/env', () => ({ env: mocks.env }));

import { assertStorageCapacityOrThrow } from '@cio/core/services/assets/storage-limit';

describe('assertStorageCapacityOrThrow', () => {
  beforeEach(() => {
    mocks.getActiveOrganizationPlan.mockReset();
    mocks.sumAccountStorageBytes.mockReset();
    mocks.listAccountOrgIdsFor.mockReset().mockResolvedValue(['org-1', 'child-1']);
    mocks.listActiveLimitGrants.mockReset().mockResolvedValue({ addons: [], overrides: [] });
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
  });

  it('allows an upload that fits in the remaining storage', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'STARTER' });
    mocks.sumAccountStorageBytes.mockResolvedValue(99 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();
  });

  it('measures storage across the whole account', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'STARTER' });
    mocks.sumAccountStorageBytes.mockResolvedValue(0);

    await assertStorageCapacityOrThrow('org-1', GIGABYTE);

    expect(mocks.sumAccountStorageBytes).toHaveBeenCalledWith(['org-1', 'child-1'], expect.anything());
  });

  it('refuses an upload that would go past the plan storage', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'STARTER' });
    mocks.sumAccountStorageBytes.mockResolvedValue(99.5 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.STORAGE_LIMIT_REACHED,
      field: 'storageBytes',
      message: expect.stringContaining('100 GB')
    });
  });

  it('gives Growth 500 GB and Scale 2 TB', async () => {
    mocks.sumAccountStorageBytes.mockResolvedValue(499 * GIGABYTE);
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'GROWTH' });

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();
    await expect(assertStorageCapacityOrThrow('org-1', 2 * GIGABYTE)).rejects.toMatchObject({
      message: expect.stringContaining('500 GB')
    });

    mocks.sumAccountStorageBytes.mockResolvedValue(2047 * GIGABYTE);
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'SCALE' });

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();
    await expect(assertStorageCapacityOrThrow('org-1', 2 * GIGABYTE)).rejects.toMatchObject({
      message: expect.stringContaining('2 TB')
    });
  });

  it('gives Early Adopter 50 GB', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });
    mocks.sumAccountStorageBytes.mockResolvedValue(49 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();
    await expect(assertStorageCapacityOrThrow('org-1', 2 * GIGABYTE)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });
  });

  it('treats an org with no plan as Free, which cannot upload', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.sumAccountStorageBytes.mockResolvedValue(0);

    await expect(assertStorageCapacityOrThrow('org-1', 0.2 * GIGABYTE)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED,
      message: expect.stringContaining('requires a paid plan')
    });
  });

  it('lets an active storage override raise a Free org above zero until it ends', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.sumAccountStorageBytes.mockResolvedValue(0);
    mocks.listActiveLimitGrants.mockResolvedValue({
      addons: [],
      overrides: [{ limitKey: 'storageBytes', amount: 10 * GIGABYTE }]
    });

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();

    mocks.listActiveLimitGrants.mockResolvedValue({ addons: [], overrides: [] });

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });
  });

  it('never limits Enterprise, self-hosted, or an empty upload', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'ENTERPRISE' });
    await expect(assertStorageCapacityOrThrow('org-1', 5000 * GIGABYTE)).resolves.toBeUndefined();
    expect(mocks.sumAccountStorageBytes).not.toHaveBeenCalled();

    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'BASIC' });
    await expect(assertStorageCapacityOrThrow('org-1', 5000 * GIGABYTE)).resolves.toBeUndefined();

    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    await expect(assertStorageCapacityOrThrow('org-1', 0)).resolves.toBeUndefined();
    expect(mocks.getActiveOrganizationPlan).toHaveBeenCalledTimes(1);
  });
});
