import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Hono } from '@api/utils/hono';

import { orgLoginActivity } from './org-login-activity';

const mocks = vi.hoisted(() => ({
  trackOrgLogin: vi.fn()
}));

vi.mock('@api/services/tracking/org-login', () => ({
  trackOrgLogin: (organizationId: string, profileId: string) => mocks.trackOrgLogin(organizationId, profileId)
}));

const ORG_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const OTHER_ORG_ID = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';
const USER_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

type SessionState = {
  signedIn?: boolean;
  orgRoles?: Record<string, number>;
};

function buildApp({ signedIn = true, orgRoles = { [ORG_ID]: 3 } }: SessionState = {}) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('user', signedIn ? ({ id: USER_ID } as never) : null);
      c.set('session', signedIn ? ({ userId: USER_ID } as never) : null);
      c.set('orgRoles', orgRoles);
      await next();
    })
    .use('*', orgLoginActivity)
    .get('/ping', (c) => c.json({ success: true }));
}

function request(app: ReturnType<typeof buildApp>, orgId?: string) {
  return app.request('/ping', { headers: orgId ? { 'cio-org-id': orgId } : {} });
}

describe('orgLoginActivity', () => {
  beforeEach(() => {
    mocks.trackOrgLogin.mockReset();
    mocks.trackOrgLogin.mockResolvedValue(undefined);
  });

  it('records a login for a member of the organization in the header', async () => {
    const response = await request(buildApp(), ORG_ID);

    expect(response.status).toBe(200);
    expect(mocks.trackOrgLogin).toHaveBeenCalledWith(ORG_ID, USER_ID);
  });

  it('records nothing for an organization the user is not a member of', async () => {
    const response = await request(buildApp(), OTHER_ORG_ID);

    expect(response.status).toBe(200);
    expect(mocks.trackOrgLogin).not.toHaveBeenCalled();
  });

  it('records nothing without an organization header, with a malformed one, or when signed out', async () => {
    await request(buildApp());
    await request(buildApp(), 'not-a-uuid');
    await request(buildApp({ signedIn: false }), ORG_ID);

    expect(mocks.trackOrgLogin).not.toHaveBeenCalled();
  });
});
