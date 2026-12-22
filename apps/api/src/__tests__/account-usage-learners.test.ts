import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/drizzle', () => ({
  db: {
    select: vi.fn(() => ({ from: () => ({ where: () => ({ groupBy: async () => [] }) }) }))
  }
}));
vi.mock('@cio/db/queries/account', () => ({ listOrganizationActivity: vi.fn() }));
vi.mock('@cio/db/queries/limits', () => ({ countStudentsByOrganization: vi.fn(), listAccountOrgIdsFor: vi.fn() }));
vi.mock('@cio/core/services/organization/effective-limits', () => ({ getStudentSeatState: vi.fn() }));

import { listOrganizationActivity } from '@cio/db/queries/account';
import { countStudentsByOrganization, listAccountOrgIdsFor } from '@cio/db/queries/limits';
import { getStudentSeatState } from '@cio/core/services/organization/effective-limits';
import { getAccountUsage } from '@api/services/account/quota';

describe('getAccountUsage learner count', () => {
  beforeEach(() => {
    vi.mocked(listAccountOrgIdsFor).mockResolvedValue(['root', 'child']);
    vi.mocked(listOrganizationActivity).mockResolvedValue([]);
    vi.mocked(countStudentsByOrganization).mockResolvedValue(
      new Map([
        ['root', 600],
        ['child', 450]
      ])
    );
    vi.mocked(getStudentSeatState).mockResolvedValue({ planName: 'growth', limit: 1000, used: 900 } as never);
  });

  it('reports the deduplicated seat count the limit enforces, not the sum of per-academy rows', async () => {
    const usage = await getAccountUsage('root');

    expect(usage.learnerCount).toBe(900);
    expect(usage.learnerLimit).toBe(1000);
    expect(usage.perOrganization.map((row) => row.learnerCount)).toEqual([600, 450]);
  });
});
