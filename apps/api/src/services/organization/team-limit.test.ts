import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  lock: vi.fn(),
  activePlan: vi.fn(),
  countMembers: vi.fn(),
  countPending: vi.fn(),
  selfHosted: { value: 'false' }
}));

vi.mock('@cio/core/config/env', () => ({
  get env() {
    return { PUBLIC_IS_SELFHOSTED: mocks.selfHosted.value };
  }
}));
vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/organization', () => ({
  countActiveTeamMembers: mocks.countMembers,
  countPendingTeamMemberInvites: mocks.countPending,
  getActiveOrganizationPlan: mocks.activePlan,
  lockOrganizationForUpdate: mocks.lock
}));

import { assertTeamMemberCapacityOrThrow } from './team-limit';

const ORG_ID = 'org-1';
const TX = {} as never;

function planWith(planName: string | null) {
  mocks.activePlan.mockResolvedValue(planName ? { planName } : undefined);
}

describe('assertTeamMemberCapacityOrThrow', () => {
  beforeEach(() => {
    mocks.selfHosted.value = 'false';
    mocks.lock.mockReset().mockResolvedValue(undefined);
    mocks.activePlan.mockReset();
    mocks.countMembers.mockReset().mockResolvedValue(0);
    mocks.countPending.mockReset().mockResolvedValue(0);
  });

  it('locks the org row before counting so concurrent invites serialize', async () => {
    planWith('STARTER');

    await assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX);

    expect(mocks.lock).toHaveBeenCalledWith(ORG_ID, TX);
  });

  it('allows a Starter org up to its 2 team members', async () => {
    planWith('STARTER');
    mocks.countMembers.mockResolvedValue(1);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).resolves.toBeUndefined();
  });

  it('blocks a Starter org that would go past 2 once pending invites are counted', async () => {
    planWith('STARTER');
    mocks.countMembers.mockResolvedValue(1);
    mocks.countPending.mockResolvedValue(1);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).rejects.toMatchObject({
      statusCode: 403,
      code: 'UPGRADE_REQUIRED'
    });
  });

  it('counts admins and tutors together against one limit', async () => {
    planWith('GROWTH');
    mocks.countMembers.mockResolvedValue(3);
    mocks.countPending.mockResolvedValue(1);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 2, TX)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('never removes people: an org already above its limit only loses the ability to add', async () => {
    planWith('STARTER');
    mocks.countMembers.mockResolvedValue(5);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 0, TX)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('keeps Early Adopter and Enterprise unlimited', async () => {
    planWith('EARLY_ADOPTER');
    mocks.countMembers.mockResolvedValue(500);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 10, TX)).resolves.toBeUndefined();
    expect(mocks.countMembers).not.toHaveBeenCalled();
  });

  it('blocks BASIC orgs from adding anyone beyond the owner', async () => {
    planWith('BASIC');
    mocks.countMembers.mockResolvedValue(1);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).rejects.toMatchObject({
      statusCode: 403,
      message: 'Team members require a paid plan'
    });
  });

  it('skips the check entirely when there is nothing to add or on self-hosted', async () => {
    planWith('BASIC');

    await assertTeamMemberCapacityOrThrow(ORG_ID, 0, TX);
    expect(mocks.lock).not.toHaveBeenCalled();

    mocks.selfHosted.value = 'true';
    await assertTeamMemberCapacityOrThrow(ORG_ID, 5, TX);
    expect(mocks.lock).not.toHaveBeenCalled();
  });

  it('can exclude pending invites when the seat is taken by an accepted membership', async () => {
    planWith('STARTER');
    mocks.countMembers.mockResolvedValue(1);
    mocks.countPending.mockResolvedValue(5);

    await expect(
      assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX, { includePendingInvites: false })
    ).resolves.toBeUndefined();
    expect(mocks.countPending).not.toHaveBeenCalled();
  });
});
