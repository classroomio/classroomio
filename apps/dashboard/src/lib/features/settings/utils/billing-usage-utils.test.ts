import { describe, expect, it } from 'vitest';

import { getBillingUsageMeters } from './billing-usage-utils';

const GIGABYTE = 1024 ** 3;

describe('getBillingUsageMeters', () => {
  it('lists students, team members, academies and storage in that order', () => {
    const meters = getBillingUsageMeters({
      storageBytes: { used: 5 * GIGABYTE, limit: 25 * GIGABYTE },
      academies: { used: 1, limit: 3 },
      teamMembers: { used: 2, limit: 5 },
      students: { used: 150, limit: 1000 },
      templates: { used: 0, limit: null }
    });

    expect(meters.map((meter) => meter.resource)).toEqual(['students', 'teamMembers', 'academies', 'storageBytes']);
    expect(meters[0]).toEqual({
      resource: 'students',
      used: 150,
      limit: 1000,
      usedLabel: '150',
      limitLabel: '1000',
      percent: 15
    });
    expect(meters[2].percent).toBe(33);
  });

  it('shows storage in readable units', () => {
    const [storage] = getBillingUsageMeters({ storageBytes: { used: 1.5 * GIGABYTE, limit: 1024 * GIGABYTE } });

    expect(storage.usedLabel).toBe('1.5 GB');
    expect(storage.limitLabel).toBe('1 TB');
    expect(storage.percent).toBe(0);
  });

  it('hides storage on a plan that has none', () => {
    expect(getBillingUsageMeters({ storageBytes: { used: 0, limit: 0 } })).toEqual([]);
  });

  it('shows an unlimited resource with an empty bar', () => {
    expect(getBillingUsageMeters({ students: { used: 9000, limit: null } })).toEqual([
      { resource: 'students', used: 9000, limit: null, usedLabel: '9000', limitLabel: null, percent: 0 }
    ]);
  });

  it('caps the bar at full when an org is over its limit or has none', () => {
    expect(getBillingUsageMeters({ students: { used: 250, limit: 200 } })[0].percent).toBe(100);
    expect(getBillingUsageMeters({ teamMembers: { used: 1, limit: 0 } })[0].percent).toBe(100);
  });

  it('returns no meters when the account payload has no limits', () => {
    expect(getBillingUsageMeters(undefined)).toEqual([]);
    expect(getBillingUsageMeters({})).toEqual([]);
  });
});
