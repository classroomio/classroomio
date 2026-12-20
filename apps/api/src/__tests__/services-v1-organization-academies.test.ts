import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/account', () => ({
  countOrganizationsForAccount: vi.fn(),
  createSecondaryOrganization: vi.fn(),
  deleteSecondaryOrganization: vi.fn(),
  getAccountPrimary: vi.fn(),
  getActivePlanForPrimary: vi.fn(),
  listOrganizationsForAccount: vi.fn()
}));
vi.mock('@cio/db/queries/organization', () => ({
  checkSiteNameExists: vi.fn(),
  getOrganizationMemberRoleId: vi.fn(),
  lockOrganizationForUpdate: vi.fn()
}));
vi.mock('@cio/core/services/organization/effective-limits', () => ({ getEffectiveOrgLimits: vi.fn() }));
vi.mock('@api/services/account/quota', () => ({ getAccountUsage: vi.fn() }));
vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({})) }
}));
vi.mock('@cio/core/services/posthog', () => ({ capturePlanLimitReached: vi.fn() }));
vi.mock('@api/services/product-events', () => ({ captureOrganizationCreated: vi.fn() }));

import { db } from '@cio/db/drizzle';
import { getAccountUsage } from '@api/services/account/quota';
import { ROLE } from '@cio/utils/constants';
import {
  countOrganizationsForAccount,
  createSecondaryOrganization,
  deleteSecondaryOrganization,
  getAccountPrimary,
  getActivePlanForPrimary,
  listOrganizationsForAccount
} from '@cio/db/queries/account';
import { checkSiteNameExists, getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import {
  createAcademyService,
  deleteAcademyService,
  listAcademiesService
} from '@api/services/v1/organization/academies';

const PRIMARY_ID = 'primary-org';
const CHILD_ID = 'child-org';
const ACTOR_ID = 'actor-1';
const ACADEMY_ID = '2f1d0b8e-1c1c-4b6e-9a0a-5d0f6f0f6f0f';

const primary = { id: PRIMARY_ID, name: 'Primary Academy', siteName: 'primary', parentOrganizationId: null };
const child = { id: ACADEMY_ID, name: 'Second Academy', siteName: 'second', parentOrganizationId: PRIMARY_ID };
const input = { name: 'Second Academy', siteName: 'second' };

const useAllowance = (limit: number) =>
  vi.mocked(getEffectiveOrgLimits).mockResolvedValue({ limits: { academies: { limit } } } as never);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db.transaction).mockImplementation((async (callback: (tx: unknown) => unknown) => callback({})) as never);
  vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.ADMIN);
  vi.mocked(getAccountPrimary).mockResolvedValue(primary as never);
  vi.mocked(getActivePlanForPrimary).mockResolvedValue('GROWTH');
  vi.mocked(listOrganizationsForAccount).mockResolvedValue([primary, child] as never);
  vi.mocked(countOrganizationsForAccount).mockResolvedValue(1);
  vi.mocked(getAccountUsage).mockResolvedValue({
    organizationCount: 2,
    learnerCount: 5,
    learnerLimit: 100,
    tokensUsedThisMonth: 0,
    perOrganization: [
      {
        orgId: PRIMARY_ID,
        learnerCount: 3,
        courseCount: 2,
        lastActiveAt: '2026-12-01T10:00:00.000Z',
        tokensUsedThisMonth: 0
      },
      { orgId: ACADEMY_ID, learnerCount: 2, courseCount: 0, lastActiveAt: null, tokensUsedThisMonth: 0 }
    ]
  });
  vi.mocked(checkSiteNameExists).mockResolvedValue(false);
  vi.mocked(createSecondaryOrganization).mockResolvedValue(child as never);
  vi.mocked(deleteSecondaryOrganization).mockResolvedValue({ deleted: true } as never);
  useAllowance(3);
});

describe('who may call it', () => {
  const calls = {
    list: (actorId: string | null) => listAcademiesService(PRIMARY_ID, actorId),
    create: (actorId: string | null) => createAcademyService(PRIMARY_ID, actorId, input),
    delete: (actorId: string | null) => deleteAcademyService(PRIMARY_ID, actorId, ACADEMY_ID)
  };

  it.each(Object.entries(calls))('%s rejects a key with no actor with 401', async (_name, call) => {
    await expect(call(null)).rejects.toMatchObject({ statusCode: 401 });
  });

  it.each(Object.entries(calls))('%s rejects a non-admin with 403', async (_name, call) => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.TUTOR);

    await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
    expect(createSecondaryOrganization).not.toHaveBeenCalled();
    expect(deleteSecondaryOrganization).not.toHaveBeenCalled();
  });
});

describe("a child academy's key", () => {
  const childCalls = {
    list: () => listAcademiesService(CHILD_ID, ACTOR_ID),
    create: () => createAcademyService(CHILD_ID, ACTOR_ID, input),
    delete: () => deleteAcademyService(CHILD_ID, ACTOR_ID, ACADEMY_ID)
  };

  it.each(Object.entries(childCalls))('%s is rejected with NOT_PRIMARY_ORGANIZATION', async (_name, call) => {
    await expect(call()).rejects.toMatchObject({ statusCode: 403, code: 'NOT_PRIMARY_ORGANIZATION' });
    expect(createSecondaryOrganization).not.toHaveBeenCalled();
    expect(deleteSecondaryOrganization).not.toHaveBeenCalled();
  });
});

describe('listAcademiesService', () => {
  it('returns the public academy shape and the limits without the plan name', async () => {
    const result = await listAcademiesService(PRIMARY_ID, ACTOR_ID);

    expect(result.academies).toEqual([
      {
        id: PRIMARY_ID,
        name: 'Primary Academy',
        siteName: 'primary',
        avatarUrl: null,
        studentLockAt: null,
        isPrimary: true,
        learnerCount: 3,
        courseCount: 2,
        lastActiveAt: '2026-12-01T10:00:00.000Z'
      },
      {
        id: ACADEMY_ID,
        name: 'Second Academy',
        siteName: 'second',
        avatarUrl: null,
        studentLockAt: null,
        isPrimary: false,
        learnerCount: 2,
        courseCount: 0,
        lastActiveAt: null
      }
    ]);
    expect(result.limits).toMatchObject({
      used: 1,
      allowance: 3,
      learnerCount: 5,
      learnerAllowance: 100,
      canCreate: true,
      requiresUpgrade: false
    });
    expect(result.limits).not.toHaveProperty('planName');
  });
});

describe('createAcademyService', () => {
  it('creates the academy for the key creator, never a body-supplied owner', async () => {
    const result = await createAcademyService(PRIMARY_ID, ACTOR_ID, input);

    expect(createSecondaryOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ parentOrganizationId: PRIMARY_ID, ownerProfileId: ACTOR_ID, ownerRoleId: ROLE.ADMIN }),
      expect.anything()
    );
    expect(result).toMatchObject({ id: ACADEMY_ID, isPrimary: false });
  });

  it('returns ORGANIZATION_LIMIT_REACHED 409 when the account is at its allowance', async () => {
    vi.mocked(countOrganizationsForAccount).mockResolvedValue(3);

    await expect(createAcademyService(PRIMARY_ID, ACTOR_ID, input)).rejects.toMatchObject({
      statusCode: 409,
      code: 'ORGANIZATION_LIMIT_REACHED'
    });
    expect(createSecondaryOrganization).not.toHaveBeenCalled();
  });

  it('returns PLAN_UPGRADE_REQUIRED 402 when the plan allows one academy', async () => {
    useAllowance(1);

    await expect(createAcademyService(PRIMARY_ID, ACTOR_ID, input)).rejects.toMatchObject({
      statusCode: 402,
      code: 'PLAN_UPGRADE_REQUIRED'
    });
  });

  it('returns SITENAME_EXISTS 409 for a taken site name', async () => {
    vi.mocked(checkSiteNameExists).mockResolvedValue(true);

    await expect(createAcademyService(PRIMARY_ID, ACTOR_ID, input)).rejects.toMatchObject({
      statusCode: 409,
      code: 'SITENAME_EXISTS'
    });
  });
});

describe('deleteAcademyService', () => {
  it('deletes a child academy', async () => {
    await expect(deleteAcademyService(PRIMARY_ID, ACTOR_ID, ACADEMY_ID)).resolves.toEqual({ id: ACADEMY_ID });
    expect(deleteSecondaryOrganization).toHaveBeenCalledWith(ACADEMY_ID);
  });

  it('refuses to delete the primary', async () => {
    await expect(deleteAcademyService(PRIMARY_ID, ACTOR_ID, PRIMARY_ID)).rejects.toMatchObject({
      statusCode: 400,
      code: 'ORGANIZATION_IS_PRIMARY'
    });
  });

  it('returns ORGANIZATION_HAS_COURSES 409 while the academy still has courses', async () => {
    vi.mocked(deleteSecondaryOrganization).mockResolvedValue({ deleted: false, reason: 'HAS_COURSES' });

    await expect(deleteAcademyService(PRIMARY_ID, ACTOR_ID, ACADEMY_ID)).rejects.toMatchObject({
      statusCode: 409,
      code: 'ORGANIZATION_HAS_COURSES'
    });
  });

  it('returns 404 for an academy outside the account', async () => {
    await expect(
      deleteAcademyService(PRIMARY_ID, ACTOR_ID, '9f1d0b8e-1c1c-4b6e-9a0a-5d0f6f0f6f0f')
    ).rejects.toMatchObject({ statusCode: 404, code: 'ORGANIZATION_NOT_FOUND' });
  });
});
