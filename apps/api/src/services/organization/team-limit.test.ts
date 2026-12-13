import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  lock: vi.fn(),
  activePlan: vi.fn(),
  countSeats: vi.fn(),
  accountOrgIds: vi.fn(),
  grants: vi.fn(),
  selfHosted: { value: 'false' }
}));

vi.mock('@cio/core/config/env', () => ({
  get env() {
    return { PUBLIC_IS_SELFHOSTED: mocks.selfHosted.value };
  }
}));
vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/organization', () => ({ getActiveOrganizationPlan: mocks.activePlan }));
vi.mock('@cio/db/queries/limits', () => ({
  countAccountTeamSeats: mocks.countSeats,
  lockAccountRoot: mocks.lock,
  listAccountOrgIdsFor: mocks.accountOrgIds,
  listActiveLimitGrants: mocks.grants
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
    mocks.lock.mockReset().mockResolvedValue(ORG_ID);
    mocks.activePlan.mockReset();
    mocks.countSeats.mockReset().mockResolvedValue(0);
    mocks.accountOrgIds.mockReset().mockResolvedValue([ORG_ID, 'child-1']);
    mocks.grants.mockReset().mockResolvedValue({ addons: [], overrides: [] });
  });

  it('locks the account root before counting so concurrent invites serialize', async () => {
    planWith('STARTER');

    await assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX);

    expect(mocks.lock).toHaveBeenCalledWith(ORG_ID, TX);
  });

  it('counts seats across the parent and its academies', async () => {
    planWith('STARTER');

    await assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX);

    expect(mocks.countSeats).toHaveBeenCalledWith([ORG_ID, 'child-1'], { includePendingInvites: undefined }, TX);
  });

  it('allows a Starter org up to its 2 team members', async () => {
    planWith('STARTER');
    mocks.countSeats.mockResolvedValue(1);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).resolves.toBeUndefined();
  });

  it('blocks a Starter org whose seats, pending invites included, are full', async () => {
    planWith('STARTER');
    mocks.countSeats.mockResolvedValue(2);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).rejects.toMatchObject({
      statusCode: 403,
      code: 'UPGRADE_REQUIRED',
      field: 'teamMembers'
    });
  });

  it('counts admins and tutors together against one limit', async () => {
    planWith('GROWTH');
    mocks.countSeats.mockResolvedValue(4);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 2, TX)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('never removes people: an org already above its limit only loses the ability to add', async () => {
    planWith('STARTER');
    mocks.countSeats.mockResolvedValue(5);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 0, TX)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('keeps Early Adopter and Enterprise unlimited', async () => {
    planWith('EARLY_ADOPTER');
    mocks.countSeats.mockResolvedValue(500);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 10, TX)).resolves.toBeUndefined();
    expect(mocks.countSeats).not.toHaveBeenCalled();
  });

  it('blocks BASIC orgs from adding anyone beyond the owner', async () => {
    planWith('BASIC');
    mocks.countSeats.mockResolvedValue(1);

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX)).rejects.toMatchObject({
      statusCode: 403,
      message: 'Team members require a paid plan'
    });
  });

  it('adds an active team-member override to the plan limit', async () => {
    planWith('STARTER');
    mocks.countSeats.mockResolvedValue(2);
    mocks.grants.mockResolvedValue({ addons: [], overrides: [{ limitKey: 'teamMembers', amount: 3 }] });

    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 3, TX)).resolves.toBeUndefined();
    await expect(assertTeamMemberCapacityOrThrow(ORG_ID, 4, TX)).rejects.toMatchObject({ statusCode: 403 });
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
    mocks.countSeats.mockResolvedValue(1);

    await expect(
      assertTeamMemberCapacityOrThrow(ORG_ID, 1, TX, { includePendingInvites: false })
    ).resolves.toBeUndefined();
    expect(mocks.countSeats).toHaveBeenCalledWith([ORG_ID, 'child-1'], { includePendingInvites: false }, TX);
  });
});
