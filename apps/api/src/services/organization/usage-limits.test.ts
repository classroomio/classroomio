import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  students: vi.fn(),
  templates: vi.fn(),
  teamMembers: vi.fn(),
  pendingTeamMembers: vi.fn(),
  academies: vi.fn(),
  storageBytes: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  countActiveStudents: mocks.students,
  countActiveTeamMembers: mocks.teamMembers,
  countPendingTeamMemberInvites: mocks.pendingTeamMembers
}));
vi.mock('@cio/db/queries/course', () => ({ countOrgTemplates: mocks.templates }));
vi.mock('@cio/db/queries/account', () => ({ countWorkspacesForAccount: mocks.academies }));
vi.mock('@cio/db/queries/assets', () => ({ sumOrganizationStorageBytes: mocks.storageBytes }));

import { getOrganizationUsageLimits } from './usage-limits';

const GIGABYTE = 1024 ** 3;
const PRIMARY = { id: 'primary-org', parentOrganizationId: null };

describe('getOrganizationUsageLimits', () => {
  beforeEach(() => {
    mocks.students.mockReset().mockResolvedValue(120);
    mocks.templates.mockReset().mockResolvedValue(4);
    mocks.teamMembers.mockReset().mockResolvedValue(2);
    mocks.pendingTeamMembers.mockReset().mockResolvedValue(1);
    mocks.academies.mockReset().mockResolvedValue(2);
    mocks.storageBytes.mockReset().mockResolvedValue(3 * GIGABYTE);
  });

  it('reports usage and the Starter limits for a paid plan', async () => {
    const limits = await getOrganizationUsageLimits(PRIMARY, 'STARTER');

    expect(limits).toEqual({
      students: { used: 120, limit: 200 },
      teamMembers: { used: 3, limit: 2 },
      academies: { used: 2, limit: 1 },
      templates: { used: 4, limit: null },
      storageBytes: { used: 3 * GIGABYTE, limit: 25 * GIGABYTE }
    });
  });

  it('counts pending team invites in the team-member usage', async () => {
    mocks.pendingTeamMembers.mockResolvedValue(3);

    const limits = await getOrganizationUsageLimits(PRIMARY, 'GROWTH');

    expect(limits.teamMembers).toEqual({ used: 5, limit: 5 });
  });

  it('counts academies from the primary of the account, even when called for a secondary academy', async () => {
    const secondary = { id: 'secondary-org', parentOrganizationId: 'primary-org' };

    await getOrganizationUsageLimits(secondary, 'SCALE');

    expect(mocks.academies).toHaveBeenCalledWith('primary-org');
  });

  it('reports unlimited plans as null', async () => {
    const limits = await getOrganizationUsageLimits(PRIMARY, 'ENTERPRISE');

    expect(limits.students.limit).toBeNull();
    expect(limits.teamMembers.limit).toBeNull();
    expect(limits.academies.limit).toBeNull();
    expect(limits.templates.limit).toBeNull();
    expect(limits.storageBytes.limit).toBeNull();
  });

  it('falls back to the BASIC limits when there is no plan', async () => {
    const limits = await getOrganizationUsageLimits(PRIMARY, null);

    expect(limits.students.limit).toBe(20);
    expect(limits.teamMembers.limit).toBe(1);
    expect(limits.academies.limit).toBe(1);
    expect(limits.templates.limit).toBe(1);
    expect(limits.storageBytes.limit).toBe(GIGABYTE);
  });
});
