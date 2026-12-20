import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/agent', () => ({
  aggregateTokenUsageByUser: vi.fn(),
  countRequests: vi.fn(),
  getDailyTokenUsageHistory: vi.fn(),
  getMonthlyTokenUsage: vi.fn(),
  getOrgCreditBalance: vi.fn(),
  insertTokenUsageAndDrainCredits: vi.fn(),
  summarizePurchases: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: vi.fn()
}));

vi.mock('@cio/core/services/organization/effective-limits', () => ({
  getEffectiveOrgLimits: vi.fn()
}));

import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { getTokenBalance, recordTokenUsage } from '@cio/core/services/agent/usage';
import { getMonthlyTokenUsage, getOrgCreditBalance, insertTokenUsageAndDrainCredits } from '@cio/db/queries/agent';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';

const ROOT_ID = 'root-org';
const CHILD_ID = 'child-org';

function mockAccount(aiTokens: { planLimit: number; addonAmount: number; overrideAmount: number; limit: number }) {
  vi.mocked(getEffectiveOrgLimits).mockResolvedValue({
    planName: 'GROWTH',
    accountRootId: ROOT_ID,
    accountOrgIds: [ROOT_ID, CHILD_ID],
    limits: { aiTokens }
  } as unknown as Awaited<ReturnType<typeof getEffectiveOrgLimits>>);
}

describe('account-wide AI pool', () => {
  beforeEach(() => {
    vi.mocked(getMonthlyTokenUsage).mockReset();
    vi.mocked(getOrgCreditBalance).mockReset();
    vi.mocked(insertTokenUsageAndDrainCredits).mockReset();
    vi.mocked(getActiveOrganizationPlan).mockResolvedValue({
      planName: 'GROWTH',
      payload: null
    } as unknown as Awaited<ReturnType<typeof getActiveOrganizationPlan>>);
    mockAccount({ planLimit: 1_000, addonAmount: 0, overrideAmount: 0, limit: 1_000 });
  });

  it('reads the allowance from the account root plan, summing usage and credits across every academy', async () => {
    vi.mocked(getMonthlyTokenUsage).mockResolvedValue(400);
    vi.mocked(getOrgCreditBalance).mockResolvedValue(50);

    const balance = await getTokenBalance(CHILD_ID);

    expect(getEffectiveOrgLimits).toHaveBeenCalledWith(CHILD_ID);
    expect(getActiveOrganizationPlan).toHaveBeenCalledWith(ROOT_ID);
    expect(vi.mocked(getMonthlyTokenUsage).mock.calls[0][0]).toEqual([ROOT_ID, CHILD_ID]);
    expect(vi.mocked(getOrgCreditBalance).mock.calls[0][0]).toEqual([ROOT_ID, CHILD_ID]);
    expect(balance).toEqual({ used: 400, allowance: 1_000, creditBalance: 50, remaining: 650 });
  });

  it('adds aiTokens add-ons and overrides to the pooled allowance', async () => {
    mockAccount({ planLimit: 1_000, addonAmount: 500, overrideAmount: 250, limit: 1_750 });
    vi.mocked(getMonthlyTokenUsage).mockResolvedValue(0);
    vi.mocked(getOrgCreditBalance).mockResolvedValue(0);

    const balance = await getTokenBalance(ROOT_ID);

    expect(balance.allowance).toBe(1_750);
  });

  it('adds grants on top of a custom allowance stored on the root plan', async () => {
    vi.mocked(getActiveOrganizationPlan).mockResolvedValue({
      planName: 'GROWTH',
      payload: { aiTokenAllowance: 5_000 }
    } as unknown as Awaited<ReturnType<typeof getActiveOrganizationPlan>>);
    mockAccount({ planLimit: 1_000, addonAmount: 500, overrideAmount: 0, limit: 1_500 });
    vi.mocked(getMonthlyTokenUsage).mockResolvedValue(0);
    vi.mocked(getOrgCreditBalance).mockResolvedValue(0);

    const balance = await getTokenBalance(ROOT_ID);

    expect(balance.allowance).toBe(5_500);
  });

  it('records usage against the calling academy but drains the pool held on the root', async () => {
    await recordTokenUsage(
      CHILD_ID,
      'user-1',
      'course-1',
      { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
      'kimi-k2.6'
    );

    expect(vi.mocked(insertTokenUsageAndDrainCredits).mock.calls[0][0]).toMatchObject({
      orgId: CHILD_ID,
      accountOrgIds: [ROOT_ID, CHILD_ID],
      creditOrgId: ROOT_ID,
      planAllowance: 1_000,
      costUnits: 150
    });
  });
});
