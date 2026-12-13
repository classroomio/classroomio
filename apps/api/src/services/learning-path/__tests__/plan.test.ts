import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ orgHasLearningPathsEnabled: vi.fn() }));

vi.mock('@cio/core/services/organization/plan-features', () => ({
  orgHasLearningPathsEnabled: mocks.orgHasLearningPathsEnabled
}));

import { ErrorCodes } from '@api/utils/errors';
import { assertLearningPathsEnabled } from '../plan';

describe('assertLearningPathsEnabled', () => {
  beforeEach(() => {
    mocks.orgHasLearningPathsEnabled.mockReset();
  });

  it('passes when the plan includes learning paths', async () => {
    mocks.orgHasLearningPathsEnabled.mockResolvedValue(true);

    await expect(assertLearningPathsEnabled('org-1')).resolves.toBeUndefined();
    expect(mocks.orgHasLearningPathsEnabled).toHaveBeenCalledWith('org-1');
  });

  it('throws 403 UPGRADE_REQUIRED when the plan does not include learning paths', async () => {
    mocks.orgHasLearningPathsEnabled.mockResolvedValue(false);

    await expect(assertLearningPathsEnabled('org-1')).rejects.toMatchObject({
      code: ErrorCodes.UPGRADE_REQUIRED,
      statusCode: 403
    });
  });
});
