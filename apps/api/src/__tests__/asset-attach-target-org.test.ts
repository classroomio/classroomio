import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/assets', () => ({
  assetUsageExistsForTarget: vi.fn().mockResolvedValue(false),
  AssetUsageAlreadyExistsError: class extends Error {},
  createAssetUsage: vi.fn().mockResolvedValue({ id: 'usage-1' }),
  getAssetById: vi.fn().mockResolvedValue({ id: 'asset-1', organizationId: 'org-1' }),
  getAssetTargetOrgId: vi.fn()
}));
vi.mock('@cio/db/queries', () => ({}));
vi.mock('@cio/db/queries/course', () => ({}));
vi.mock('@cio/core/services/jobs/media-jobs', () => ({}));

import { createAssetUsage, getAssetTargetOrgId } from '@cio/db/queries/assets';
import { attachAssetService } from '@cio/core/services/assets/assets';

const input = { targetType: 'lesson' as const, targetId: '11111111-1111-4111-8111-111111111111', slotType: 'video' };

describe('attachAssetService target ownership', () => {
  beforeEach(() => {
    vi.mocked(createAssetUsage).mockClear();
  });

  it('rejects a target owned by another organization', async () => {
    vi.mocked(getAssetTargetOrgId).mockResolvedValue('org-2');

    await expect(attachAssetService('org-1', 'asset-1', 'user-1', input)).rejects.toMatchObject({ statusCode: 404 });
    expect(createAssetUsage).not.toHaveBeenCalled();
  });

  it('rejects a target that does not exist', async () => {
    vi.mocked(getAssetTargetOrgId).mockResolvedValue(null);

    await expect(attachAssetService('org-1', 'asset-1', 'user-1', input)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('attaches a target in the same organization', async () => {
    vi.mocked(getAssetTargetOrgId).mockResolvedValue('org-1');

    await attachAssetService('org-1', 'asset-1', 'user-1', input);

    expect(createAssetUsage).toHaveBeenCalled();
  });
});
