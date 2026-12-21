import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  students: vi.fn(),
  templates: vi.fn(),
  teamSeats: vi.fn(),
  courses: vi.fn(),
  storageBytes: vi.fn(),
  transcriptionMinutes: vi.fn(),
  effective: vi.fn()
}));

vi.mock('@cio/db/queries/limits', () => ({
  countAccountStudents: mocks.students,
  countAccountTeamSeats: mocks.teamSeats,
  countAccountCourses: mocks.courses,
  sumAccountStorageBytes: mocks.storageBytes
}));
vi.mock('@cio/db/queries/course', () => ({ countOrgTemplates: mocks.templates }));
vi.mock('@cio/db/queries/transcription', () => ({ sumTranscriptionAllowanceMinutes: mocks.transcriptionMinutes }));
vi.mock('@cio/core/services/organization/effective-limits', () => ({
  getEffectiveOrgLimits: mocks.effective
}));

import { computeEffectiveLimit, PLAN_LIMIT_RESOURCES } from '@cio/utils/plans';

import { getOrganizationUsageLimits } from './usage-limits';

const GIGABYTE = 1024 ** 3;
const PRIMARY = { id: 'primary-org' };

function effectiveFor(planName: string | null, grants: Array<{ limitKey: string; amount: number }> = []) {
  const limits = Object.fromEntries(
    PLAN_LIMIT_RESOURCES.map((resource) => [resource, computeEffectiveLimit(resource, planName, [], grants)])
  );

  return { planName, accountRootId: PRIMARY.id, accountOrgIds: [PRIMARY.id, 'child-1'], limits };
}

describe('getOrganizationUsageLimits', () => {
  beforeEach(() => {
    mocks.students.mockReset().mockResolvedValue(120);
    mocks.templates.mockReset().mockResolvedValue(4);
    mocks.teamSeats.mockReset().mockResolvedValue(3);
    mocks.courses.mockReset().mockResolvedValue(7);
    mocks.storageBytes.mockReset().mockResolvedValue(3 * GIGABYTE);
    mocks.transcriptionMinutes.mockReset().mockResolvedValue(45);
    mocks.effective.mockReset().mockResolvedValue(effectiveFor('STARTER'));
  });

  it('reports pooled usage and the Starter limits for a paid plan', async () => {
    const limits = await getOrganizationUsageLimits(PRIMARY);

    expect(limits).toEqual({
      students: { used: 120, limit: 200 },
      teamMembers: { used: 3, limit: 2 },
      academies: { used: 2, limit: 1 },
      templates: { used: 4, limit: null },
      courses: { used: 7, limit: null },
      storageBytes: { used: 3 * GIGABYTE, limit: 100 * GIGABYTE },
      transcriptionMinutes: { used: 45, limit: 60 }
    });
  });

  it('counts across every academy of the account', async () => {
    await getOrganizationUsageLimits(PRIMARY);

    expect(mocks.students).toHaveBeenCalledWith([PRIMARY.id, 'child-1']);
    expect(mocks.teamSeats).toHaveBeenCalledWith([PRIMARY.id, 'child-1']);
    expect(mocks.courses).toHaveBeenCalledWith([PRIMARY.id, 'child-1']);
    expect(mocks.storageBytes).toHaveBeenCalledWith([PRIMARY.id, 'child-1']);
    expect(mocks.transcriptionMinutes).toHaveBeenCalledWith(PRIMARY.id, expect.any(Date));
  });

  it('reports the Free limits, five courses included', async () => {
    mocks.effective.mockResolvedValue(effectiveFor(null));

    const limits = await getOrganizationUsageLimits(PRIMARY);

    expect(limits.students.limit).toBe(20);
    expect(limits.courses.limit).toBe(5);
    expect(limits.storageBytes.limit).toBe(0);
    expect(limits.transcriptionMinutes.limit).toBe(0);
  });

  it('adds active add-ons and overrides to the reported limit', async () => {
    mocks.effective.mockResolvedValue(effectiveFor('GROWTH', [{ limitKey: 'academies', amount: 2 }]));

    const limits = await getOrganizationUsageLimits(PRIMARY);

    expect(limits.academies.limit).toBe(5);
  });

  it('reports null limits for an unlimited plan', async () => {
    mocks.effective.mockResolvedValue(effectiveFor('ENTERPRISE'));

    const limits = await getOrganizationUsageLimits(PRIMARY);

    expect(limits.students.limit).toBeNull();
    expect(limits.storageBytes.limit).toBeNull();
    expect(limits.transcriptionMinutes.limit).toBeNull();
  });
});
