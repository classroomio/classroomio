import type { Context, Next } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (c: Context, next: Next) => {
    c.set('user', { id: 'profile-1' });
    await next();
  }
}));

vi.mock('@cio/db/queries', () => ({
  checkSiteNameExists: vi.fn(),
  createOrganization: vi.fn(),
  createOrganizationMember: vi.fn(),
  createOrganizationPlan: vi.fn(),
  getOrganizationByProfileId: vi.fn(),
  getOrganizationCount: vi.fn()
}));

vi.mock('@cio/db/queries/auth', () => ({
  getProfileById: vi.fn(),
  updateProfile: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({
  db: {
    transaction: vi.fn()
  }
}));

vi.mock('@cio/core/config/env', () => ({
  env: { PUBLIC_IS_SELFHOSTED: 'false' }
}));

vi.mock('@api/services/jobs', () => ({
  enqueueTransactionalEmail: vi.fn()
}));

import { contrastAgainstWhite, normaliseBrandColour } from '@cio/core/services/onboarding/brand-colour';
import { isPrivateAddress } from '@cio/core/services/onboarding/safe-fetch';
import { onboardingRouter } from '@api/routes/onboarding/onboarding';
import {
  checkSiteNameExists,
  createOrganization,
  createOrganizationMember,
  getOrganizationByProfileId
} from '@cio/db/queries';
import { updateProfile } from '@cio/db/queries/auth';
import { db } from '@cio/db/drizzle';

describe('normaliseBrandColour', () => {
  it('expands short hex and keeps a readable colour unchanged', () => {
    expect(normaliseBrandColour('#036')).toEqual({ hex: '#003366', adjusted: false });
  });

  it('darkens a colour until white text reaches 3:1', () => {
    const result = normaliseBrandColour('#ffee00');

    expect(result?.adjusted).toBe(true);
    expect(contrastAgainstWhite(result!.hex)).toBeGreaterThanOrEqual(3);
  });

  it('rejects values that are not hex colours', () => {
    expect(normaliseBrandColour('rebeccapurple')).toBeNull();
    expect(normaliseBrandColour('url(javascript:alert(1))')).toBeNull();
  });
});

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1'
  ])('blocks %s', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows %s', (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });

  it('blocks IPv4-mapped private addresses', () => {
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
  });

  it.each(['::ffff:7f00:1', '::127.0.0.1', '64:ff9b::a00:1', '2002:c0a8:101::1', 'fec0::1', 'ff02::1', '::'])(
    'blocks IPv6 form %s that hides a private or reserved address',
    (address) => {
      expect(isPrivateAddress(address)).toBe(true);
    }
  );

  it.each(['::ffff:8.8.8.8', '64:ff9b::808:808', '2002:808:808::1', '2001:4860:4860::8888'])(
    'allows public IPv6 form %s',
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    }
  );
});

const PROFILE_ID = 'profile-1';
const ORGANIZATION_ID = 'organization-1';

describe('deprecated onboarding routes kept for dashboards that predate the guided onboarding', () => {
  const transactionClient = { transaction: true };

  const post = (path: string, body: unknown) =>
    onboardingRouter.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkSiteNameExists).mockResolvedValue(false);
    vi.mocked(createOrganization).mockResolvedValue({ id: ORGANIZATION_ID, siteName: 'acme-academy' } as never);
    vi.mocked(createOrganizationMember).mockResolvedValue({ id: 1 } as never);
    vi.mocked(getOrganizationByProfileId).mockResolvedValue([{ id: ORGANIZATION_ID }] as never);
    vi.mocked(db.transaction).mockImplementation(async (callback) => callback(transactionClient as never));
  });

  it('creates the organization with the caller as owner through POST /create-org', async () => {
    const response = await post('/create-org', {
      fullname: 'Ada Lovelace',
      orgName: 'Acme Academy',
      siteName: 'acme-academy'
    });

    expect(response.status).toBe(201);
    expect(createOrganization).toHaveBeenCalledWith(
      { name: 'Acme Academy', siteName: 'acme-academy' },
      transactionClient
    );
    expect(createOrganizationMember).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORGANIZATION_ID, profileId: PROFILE_ID }),
      transactionClient
    );
    expect(updateProfile).toHaveBeenCalledWith(PROFILE_ID, { fullname: 'Ada Lovelace' }, transactionClient);
    expect(await response.json()).toEqual({
      success: true,
      data: {
        organization: { id: ORGANIZATION_ID, siteName: 'acme-academy' },
        member: { id: 1 },
        organizations: [{ id: ORGANIZATION_ID }]
      }
    });
  });

  it('rejects an invalid site name on POST /create-org without creating anything', async () => {
    const response = await post('/create-org', {
      fullname: 'Ada Lovelace',
      orgName: 'Acme Academy',
      siteName: 'Acme Academy'
    });

    expect(response.status).toBe(400);
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it('saves the questionnaire to the profile through POST /update-metadata', async () => {
    const profile = { id: PROFILE_ID, fullname: 'Ada Lovelace' };
    vi.mocked(updateProfile).mockResolvedValue(profile as never);

    const response = await post('/update-metadata', {
      fullname: 'Ada Lovelace',
      useCases: ['team-training'],
      learningMethod: 'self-serve',
      companySize: '2-9',
      jobRole: 'product-ops',
      source: '',
      locale: 'fr'
    });

    expect(response.status).toBe(200);
    expect(updateProfile).toHaveBeenCalledWith(PROFILE_ID, {
      fullname: 'Ada Lovelace',
      useCases: ['team-training'],
      learningMethod: 'self-serve',
      companySize: '2-9',
      jobRole: 'product-ops',
      source: null,
      locale: 'fr'
    });
    expect(await response.json()).toEqual({ success: true, data: profile });
  });

  it('rejects an incomplete questionnaire on POST /update-metadata', async () => {
    const response = await post('/update-metadata', { fullname: 'Ada Lovelace', useCases: [] });

    expect(response.status).toBe(400);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('returns 404 from POST /update-metadata when the profile does not exist', async () => {
    vi.mocked(updateProfile).mockResolvedValue(null as never);

    const response = await post('/update-metadata', {
      fullname: 'Ada Lovelace',
      useCases: ['sell-courses'],
      learningMethod: 'help-docs',
      companySize: 'solo',
      jobRole: 'founder'
    });

    expect(response.status).toBe(404);
  });
});
