import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@cio/utils/errors';

const GIGABYTE = 1024 ** 3;

const mocks = vi.hoisted(() => ({
  getActiveOrganizationPlan: vi.fn(),
  sumOrganizationStorageBytes: vi.fn(),
  env: { PUBLIC_IS_SELFHOSTED: 'false' as string | undefined }
}));

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan
}));
vi.mock('@cio/db/queries/assets', () => ({
  sumOrganizationStorageBytes: mocks.sumOrganizationStorageBytes
}));
vi.mock('@cio/core/config/env', () => ({ env: mocks.env }));

import { assertStorageCapacityOrThrow } from '@cio/core/services/assets/storage-limit';

describe('assertStorageCapacityOrThrow', () => {
  beforeEach(() => {
    mocks.getActiveOrganizationPlan.mockReset();
    mocks.sumOrganizationStorageBytes.mockReset();
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
  });

  it('allows an upload that fits in the remaining storage', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'STARTER' });
    mocks.sumOrganizationStorageBytes.mockResolvedValue(24 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();
  });

  it('refuses an upload that would go past the plan storage', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'STARTER' });
    mocks.sumOrganizationStorageBytes.mockResolvedValue(24.5 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.STORAGE_LIMIT_REACHED,
      message: expect.stringContaining('25 GB')
    });
  });

  it('gives Early Adopter 100 GB', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'EARLY_ADOPTER' });
    mocks.sumOrganizationStorageBytes.mockResolvedValue(99 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', GIGABYTE)).resolves.toBeUndefined();
    await expect(assertStorageCapacityOrThrow('org-1', 2 * GIGABYTE)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });
  });

  it('treats an org with no plan as Free', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.sumOrganizationStorageBytes.mockResolvedValue(0.9 * GIGABYTE);

    await expect(assertStorageCapacityOrThrow('org-1', 0.2 * GIGABYTE)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });
  });

  it('never limits Enterprise, self-hosted, or an empty upload', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'ENTERPRISE' });
    await expect(assertStorageCapacityOrThrow('org-1', 5000 * GIGABYTE)).resolves.toBeUndefined();
    expect(mocks.sumOrganizationStorageBytes).not.toHaveBeenCalled();

    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'BASIC' });
    await expect(assertStorageCapacityOrThrow('org-1', 5000 * GIGABYTE)).resolves.toBeUndefined();

    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    await expect(assertStorageCapacityOrThrow('org-1', 0)).resolves.toBeUndefined();
    expect(mocks.getActiveOrganizationPlan).toHaveBeenCalledTimes(1);
  });
});
