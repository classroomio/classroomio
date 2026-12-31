import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/core/config/env', () => ({ env: { PUBLIC_IS_SELFHOSTED: 'false' } }));
vi.mock('@cio/core/services/organization/plan-features', () => ({
  assertOrgScormEnabled: vi.fn(async () => {
    const { AppError, ErrorCodes } = await import('@cio/utils/errors');
    throw new AppError('SCORM packages require the Growth plan or higher', ErrorCodes.UPGRADE_REQUIRED, 403, 'scorm');
  })
}));
vi.mock('@cio/db/queries/scorm', () => ({
  getActivityScormByActivityId: vi.fn(),
  upsertActivityScorm: vi.fn()
}));
vi.mock('@cio/db/queries/assets', () => ({
  createAssetUsage: vi.fn(),
  deleteAssetUsagesByTarget: vi.fn(),
  getAssetById: vi.fn()
}));

import { assertOrgScormEnabled } from '@cio/core/services/organization/plan-features';
import { getActivityScormByActivityId, upsertActivityScorm } from '@cio/db/queries/scorm';
import { ACTIVITY_PROVIDERS } from '@cio/core/services/activity/providers';
import { assertActivityKindAllowed } from '@api/services/activity/plan';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

describe('SCORM plan gate scope', () => {
  beforeEach(() => {
    vi.mocked(upsertActivityScorm).mockReset();
    vi.mocked(assertOrgScormEnabled).mockClear();
  });

  it('rejects a new SCORM import for an organization below Growth', async () => {
    await expect(assertActivityKindAllowed(ORG_ID, 'scorm')).rejects.toMatchObject({ code: 'UPGRADE_REQUIRED' });
  });

  it('copies a course activity that already holds a package into a Starter organization', async () => {
    vi.mocked(getActivityScormByActivityId).mockResolvedValue({
      assetId: 'asset-1',
      completionRule: 'all',
      minScorePercent: null,
      allowRetakes: true,
      moduleOrder: [],
      completionModules: []
    } as never);

    await ACTIVITY_PROVIDERS.scorm!.copy!(
      { activityId: 'source', organizationId: ORG_ID } as never,
      { activityId: 'target', organizationId: ORG_ID, userId: 'user-1' } as never,
      {} as never
    );

    expect(assertOrgScormEnabled).not.toHaveBeenCalled();
    expect(upsertActivityScorm).toHaveBeenCalled();
  });
});
