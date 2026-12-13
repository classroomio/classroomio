import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn(), replaceState: vi.fn() }));
vi.mock('$app/state', () => ({
  page: { url: new URL('https://app.test/org/academy'), route: { id: '/org/[slug]' }, state: {} }
}));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

import { readUpgradeEntry, UPGRADE_CONFIRMATION_PARAM, UPGRADE_PLAN_PARAM } from './upgrade-modal';

describe('readUpgradeEntry', () => {
  it('reads a post-checkout confirmation for a named plan', () => {
    const params = new URLSearchParams(`upgrade=true&${UPGRADE_CONFIRMATION_PARAM}=true&${UPGRADE_PLAN_PARAM}=GROWTH`);

    expect(readUpgradeEntry(params)).toEqual({ isConfirming: true, requestedPlan: 'GROWTH' });
  });

  it('opens plainly when the link carries no confirmation', () => {
    expect(readUpgradeEntry(new URLSearchParams('upgrade=true'))).toEqual({
      isConfirming: false,
      requestedPlan: null
    });
  });
});
