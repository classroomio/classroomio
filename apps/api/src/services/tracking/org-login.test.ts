import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetOrgLoginGuard, trackOrgLogin } from './org-login';

const mocks = vi.hoisted(() => ({
  recordOrgMemberLogin: vi.fn()
}));

vi.mock('@cio/db/queries/tracking', () => ({
  recordOrgMemberLogin: (organizationId: string, profileId: string) =>
    mocks.recordOrgMemberLogin(organizationId, profileId)
}));

const ORG_A = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const ORG_B = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';
const USER_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

describe('trackOrgLogin', () => {
  beforeEach(() => {
    resetOrgLoginGuard();
    mocks.recordOrgMemberLogin.mockReset();
    mocks.recordOrgMemberLogin.mockResolvedValue('recorded');
  });

  it('writes once per member and organization per day', async () => {
    await trackOrgLogin(ORG_A, USER_ID);
    await trackOrgLogin(ORG_A, USER_ID);
    await trackOrgLogin(ORG_B, USER_ID);

    expect(mocks.recordOrgMemberLogin).toHaveBeenCalledTimes(2);
    expect(mocks.recordOrgMemberLogin).toHaveBeenCalledWith(ORG_A, USER_ID);
    expect(mocks.recordOrgMemberLogin).toHaveBeenCalledWith(ORG_B, USER_ID);
  });

  it('keeps skipping a member whose row already exists today', async () => {
    mocks.recordOrgMemberLogin.mockResolvedValueOnce('already_recorded');

    await trackOrgLogin(ORG_A, USER_ID);
    await trackOrgLogin(ORG_A, USER_ID);

    expect(mocks.recordOrgMemberLogin).toHaveBeenCalledTimes(1);
  });

  it('retries a user who was not an active member, so a restored member is recorded the same day', async () => {
    mocks.recordOrgMemberLogin.mockResolvedValueOnce('not_member').mockResolvedValueOnce('recorded');

    await trackOrgLogin(ORG_A, USER_ID);
    await trackOrgLogin(ORG_A, USER_ID);
    await trackOrgLogin(ORG_A, USER_ID);

    expect(mocks.recordOrgMemberLogin).toHaveBeenCalledTimes(2);
  });

  it('logs a failed write instead of throwing, and retries on the next request', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.recordOrgMemberLogin.mockRejectedValueOnce(new Error('database down'));

    await expect(trackOrgLogin(ORG_A, USER_ID)).resolves.toBeUndefined();
    await trackOrgLogin(ORG_A, USER_ID);

    expect(mocks.recordOrgMemberLogin).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
