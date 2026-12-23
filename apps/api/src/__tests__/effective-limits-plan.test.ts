import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activePlan: vi.fn(),
  accountOrgIds: vi.fn(),
  grants: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/organization', () => ({ getActiveOrganizationPlan: mocks.activePlan }));
vi.mock('@cio/db/queries/limits', () => ({
  countAccountStudents: vi.fn(),
  listAccountOrgIdsFor: mocks.accountOrgIds,
  listActiveLimitGrants: mocks.grants
}));

import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';

const ROOT_ID = 'root-org';
const CHILD_ID = 'child-org';

describe('getEffectiveOrgLimits plan resolution', () => {
  beforeEach(() => {
    mocks.activePlan.mockReset().mockResolvedValue({ planName: 'GROWTH', payload: { aiTokenAllowance: 1 } });
    mocks.accountOrgIds.mockReset().mockResolvedValue([ROOT_ID, CHILD_ID]);
    mocks.grants.mockReset().mockResolvedValue({ addons: [], overrides: [] });
  });

  it('reads the plan once, on the account root, and returns the plan row', async () => {
    const effective = await getEffectiveOrgLimits(CHILD_ID);

    expect(mocks.activePlan).toHaveBeenCalledTimes(1);
    expect(mocks.activePlan).toHaveBeenCalledWith(ROOT_ID, expect.anything());
    expect(effective.plan).toEqual({ planName: 'GROWTH', payload: { aiTokenAllowance: 1 } });
    expect(effective.planName).toBe('GROWTH');
    expect(effective.accountRootId).toBe(ROOT_ID);
  });

  it('returns a null plan when the account has none', async () => {
    mocks.activePlan.mockResolvedValue(null);

    const effective = await getEffectiveOrgLimits(ROOT_ID);

    expect(effective.plan).toBeNull();
    expect(effective.planName).toBeNull();
  });
});
