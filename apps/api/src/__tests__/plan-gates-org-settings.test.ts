import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getOrganizationById: vi.fn(),
  getActiveOrganizationPlan: vi.fn(),
  updateOrganization: vi.fn(),
  env: { PUBLIC_IS_SELFHOSTED: 'false' }
}));

const TX = { tx: true };

vi.mock('@cio/core/config/env', () => ({ env: mocks.env }));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: vi.fn((run: (tx: unknown) => unknown) => run(TX)) }
}));

vi.mock('@cio/db/queries/organization', async (importOriginal) => {
  const actual = await importOriginal<object>();

  return {
    ...actual,
    getOrganizationById: mocks.getOrganizationById,
    getActiveOrganizationPlan: mocks.getActiveOrganizationPlan,
    updateOrganization: mocks.updateOrganization,
    checkSiteNameExists: vi.fn()
  };
});

vi.mock('@api/services/organization/invite', () => ({ inviteTeamMembers: vi.fn() }));

import { AppError, ErrorCodes } from '@api/utils/errors';
import { PLAN } from '@cio/utils/plans';
import { updateOrg } from '@api/services/organization';
import { assertCertificateExpiryChangeAllowed } from '@api/services/course/certificate-plan';

const ORG_ID = 'org-1';
const REJECTED_PLANS = [PLAN.BASIC, PLAN.STARTER];
const ACCEPTED_PLANS = [PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE, PLAN.EARLY_ADOPTER];

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    return error as AppError;
  }

  throw new Error('Expected rejection');
}

function onPlan(planName: string) {
  mocks.getActiveOrganizationPlan.mockResolvedValue({ planName });
}

describe('organization-level enrollment gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    mocks.getOrganizationById.mockResolvedValue({ id: ORG_ID, settings: {}, customization: {} });
    mocks.updateOrganization.mockResolvedValue({ id: ORG_ID });
  });

  it.each(REJECTED_PLANS)('rejects turning it on for %s', async (planName) => {
    onPlan(planName);
    const error = await rejection(updateOrg(ORG_ID, { settings: { internalEnrollmentOnly: true } }));

    expect(error.code).toBe(ErrorCodes.UPGRADE_REQUIRED);
    expect(error.statusCode).toBe(403);
    expect(error.field).toBe('orgEnrollment');
    expect(error.message).toContain('Growth');
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
  });

  it.each(ACCEPTED_PLANS)('accepts turning it on for %s', async (planName) => {
    onPlan(planName);
    await updateOrg(ORG_ID, { settings: { internalEnrollmentOnly: true } });

    expect(mocks.updateOrganization).toHaveBeenCalled();
  });

  it('accepts turning it off and re-saving it on, on Starter', async () => {
    onPlan(PLAN.STARTER);
    mocks.getOrganizationById.mockResolvedValue({ id: ORG_ID, settings: { internalEnrollmentOnly: true } });

    await updateOrg(ORG_ID, { settings: { internalEnrollmentOnly: true } });
    await updateOrg(ORG_ID, { settings: { internalEnrollmentOnly: false } });

    expect(mocks.updateOrganization).toHaveBeenCalledTimes(2);
  });

  it('does not gate self-hosted', async () => {
    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    onPlan(PLAN.BASIC);
    await updateOrg(ORG_ID, { settings: { internalEnrollmentOnly: true } });

    expect(mocks.updateOrganization).toHaveBeenCalled();
  });
});

describe('custom branding gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
    mocks.getOrganizationById.mockResolvedValue({
      id: ORG_ID,
      settings: {},
      favicon: 'https://cdn.test/old.png',
      customization: { auth: { backgroundImage: 'https://cdn.test/old-bg.png' } }
    });
    mocks.updateOrganization.mockResolvedValue({ id: ORG_ID });
  });

  it('rejects a new favicon on Free with field customBranding', async () => {
    onPlan(PLAN.BASIC);
    const error = await rejection(updateOrg(ORG_ID, { favicon: 'https://cdn.test/new.png' }));

    expect(error.code).toBe(ErrorCodes.UPGRADE_REQUIRED);
    expect(error.statusCode).toBe(403);
    expect(error.field).toBe('customBranding');
  });

  it('rejects a new login background on Free', async () => {
    onPlan(PLAN.BASIC);
    const error = await rejection(
      updateOrg(ORG_ID, { customization: { auth: { backgroundImage: 'https://cdn.test/new-bg.png' } } as never })
    );

    expect(error.field).toBe('customBranding');
  });

  it.each([PLAN.STARTER, ...ACCEPTED_PLANS])('accepts a new favicon and login background on %s', async (planName) => {
    onPlan(planName);
    await updateOrg(ORG_ID, {
      favicon: 'https://cdn.test/new.png',
      customization: { auth: { backgroundImage: 'https://cdn.test/new-bg.png' } } as never
    });

    expect(mocks.updateOrganization).toHaveBeenCalled();
  });

  it('keeps saving the stored values and clearing them on Free', async () => {
    onPlan(PLAN.BASIC);
    await updateOrg(ORG_ID, {
      favicon: 'https://cdn.test/old.png',
      customization: { auth: { backgroundImage: 'https://cdn.test/old-bg.png' } } as never
    });
    await updateOrg(ORG_ID, { favicon: null, customization: { auth: { backgroundImage: '' } } as never });

    expect(mocks.updateOrganization).toHaveBeenCalledTimes(2);
  });

  it('does not gate self-hosted', async () => {
    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    onPlan(PLAN.BASIC);
    await updateOrg(ORG_ID, { favicon: 'https://cdn.test/new.png' });

    expect(mocks.updateOrganization).toHaveBeenCalled();
  });
});

describe('verifiable certificate expiry gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
  });

  it.each(REJECTED_PLANS)('rejects setting an expiry on %s', async (planName) => {
    onPlan(planName);
    const error = await rejection(assertCertificateExpiryChangeAllowed(ORG_ID, null, 12));

    expect(error.code).toBe(ErrorCodes.UPGRADE_REQUIRED);
    expect(error.statusCode).toBe(403);
    expect(error.field).toBe('verifiableCertificates');
    expect(error.message).toContain('Growth');
  });

  it.each(ACCEPTED_PLANS)('accepts setting an expiry on %s', async (planName) => {
    onPlan(planName);
    await assertCertificateExpiryChangeAllowed(ORG_ID, null, 12);
  });

  it('keeps stored and cleared expiries allowed on Starter', async () => {
    onPlan(PLAN.STARTER);
    await assertCertificateExpiryChangeAllowed(ORG_ID, 12, 12);
    await assertCertificateExpiryChangeAllowed(ORG_ID, 12, null);
    await assertCertificateExpiryChangeAllowed(ORG_ID, undefined, undefined);

    expect(mocks.getActiveOrganizationPlan).not.toHaveBeenCalled();
  });

  it('does not gate self-hosted', async () => {
    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    onPlan(PLAN.BASIC);
    await assertCertificateExpiryChangeAllowed(ORG_ID, null, 12);
  });
});
