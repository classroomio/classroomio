import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkoutsCreate: vi.fn(),
  getAccountOrganizations: vi.fn(),
  canBuyTranscriptionMinutes: vi.fn(),
  env: { POLAR_ACCESS_TOKEN: 'token' as string | undefined }
}));

vi.mock('@polar-sh/sdk', () => ({
  Polar: class {
    checkouts = { create: mocks.checkoutsCreate };
  }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/private', () => ({ env: mocks.env }));
vi.mock('$features/settings/api/billing.server', () => ({
  getAccountOrganizations: mocks.getAccountOrganizations,
  canBuyTranscriptionMinutes: mocks.canBuyTranscriptionMinutes
}));

import { TRANSCRIPTION_PACKS } from '@cio/utils/plans';
import { GET } from './+server';

const ORG_ID = 'org-1';

function organization(overrides: Record<string, unknown> = {}) {
  return { id: ORG_ID, siteName: 'acme', memberId: 42, roleId: 1, plans: [], ...overrides };
}

function buyMinutes(query: Record<string, string>, user: unknown = { id: 'user-1', email: 'admin@acme.test' }) {
  const url = new URL('https://app.classroomio.com/api/polar/buy-transcription-minutes');

  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  return GET({ url, locals: { user }, cookies: {} } as unknown as Parameters<typeof GET>[0]);
}

describe('GET /api/polar/buy-transcription-minutes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.POLAR_ACCESS_TOKEN = 'token';
    mocks.getAccountOrganizations.mockResolvedValue([organization()]);
    mocks.canBuyTranscriptionMinutes.mockResolvedValue(true);
    mocks.checkoutsCreate.mockResolvedValue({ url: 'https://polar.example/checkout/1' });
  });

  it('opens a checkout for the pack with the org and buyer taken from the session', async () => {
    const pack = TRANSCRIPTION_PACKS[0];
    const response = await buyMinutes({ pack: pack.id, orgId: ORG_ID, returnTo: '/org/acme/courses/1/lessons/2' });

    expect(response.status).toBe(303);
    expect(mocks.checkoutsCreate).toHaveBeenCalledWith({
      products: [pack.productId],
      customerEmail: 'admin@acme.test',
      successUrl: 'https://app.classroomio.com/org/acme/courses/1/lessons/2?minutes=success',
      metadata: { kind: 'transcription_pack', orgId: ORG_ID, orgSlug: 'acme', triggeredBy: 'user-1' }
    });
  });

  it('returns to Settings > Video when returnTo points off-site', async () => {
    await buyMinutes({ pack: '5h', orgId: ORG_ID, returnTo: '//evil.example/x' });

    expect(mocks.checkoutsCreate.mock.calls[0][0].successUrl).toBe(
      'https://app.classroomio.com/org/acme/settings/video?minutes=success'
    );
  });

  it('rejects signed-out callers and unknown packs', async () => {
    expect((await buyMinutes({ pack: '5h', orgId: ORG_ID }, null)).status).toBe(401);
    expect((await buyMinutes({ pack: '1000h', orgId: ORG_ID })).status).toBe(400);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('answers 400 when orgId is missing', async () => {
    expect((await buyMinutes({ pack: '5h' })).status).toBe(400);
    expect(mocks.getAccountOrganizations).not.toHaveBeenCalled();
  });

  it('checks the caller is an admin before asking the API about the plan', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([organization({ roleId: 3 })]);

    expect((await buyMinutes({ pack: '5h', orgId: ORG_ID })).status).toBe(403);
    expect(mocks.canBuyTranscriptionMinutes).not.toHaveBeenCalled();
  });

  it('rejects tutors, students and orgs the caller is not an admin of', async () => {
    for (const roleId of [2, 3]) {
      mocks.getAccountOrganizations.mockResolvedValue([organization({ roleId })]);
      expect((await buyMinutes({ pack: '5h', orgId: ORG_ID })).status).toBe(403);
    }

    mocks.getAccountOrganizations.mockResolvedValue([organization()]);
    expect((await buyMinutes({ pack: '5h', orgId: 'someone-elses' })).status).toBe(403);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('rejects a plan that cannot buy minutes', async () => {
    mocks.canBuyTranscriptionMinutes.mockResolvedValue(false);

    expect((await buyMinutes({ pack: '5h', orgId: ORG_ID })).status).toBe(409);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });
});
