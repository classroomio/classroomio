import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkEmailPasswordAllowed = vi.fn();
const checkGoogleAuthAllowed = vi.fn();

vi.mock('@db/auth/hooks/auth-settings', () => ({
  checkEmailPasswordAllowed: (email: string) => checkEmailPasswordAllowed(email),
  checkGoogleAuthAllowed: (email: string) => checkGoogleAuthAllowed(email)
}));

describe('sign-in method guard', () => {
  beforeEach(() => {
    checkEmailPasswordAllowed.mockReset();
    checkGoogleAuthAllowed.mockReset();
  });

  it('rejects email sign-in when the org disables email/password', async () => {
    checkEmailPasswordAllowed.mockResolvedValue({ allowed: false, message: 'disabled' });
    const { emailPasswordSignInGuard } = await import('@db/auth/hooks/sign-in-method-guard');

    await expect(
      emailPasswordSignInGuard({ path: '/sign-in/email', body: { email: 'a@org.test' }, context: {} } as never)
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('lets email sign-in through when allowed and ignores other paths', async () => {
    checkEmailPasswordAllowed.mockResolvedValue({ allowed: true });
    const { emailPasswordSignInGuard } = await import('@db/auth/hooks/sign-in-method-guard');

    await expect(
      emailPasswordSignInGuard({ path: '/sign-in/email', body: { email: 'a@org.test' }, context: {} } as never)
    ).resolves.toBeUndefined();
    await emailPasswordSignInGuard({ path: '/sign-up/email', body: { email: 'a@org.test' }, context: {} } as never);
    expect(checkEmailPasswordAllowed).toHaveBeenCalledTimes(1);
  });

  it('revokes a Google session when the org disables Google auth', async () => {
    checkGoogleAuthAllowed.mockResolvedValue({ allowed: false, message: 'disabled' });
    const deleteSession = vi.fn();
    const { googleSignInGuard } = await import('@db/auth/hooks/sign-in-method-guard');

    await expect(
      googleSignInGuard({
        path: '/callback/:id',
        params: { id: 'google' },
        context: {
          newSession: { session: { token: 'tok' }, user: { email: 'a@org.test' } },
          internalAdapter: { deleteSession }
        },
        setCookie: vi.fn(),
        responseHeaders: new Headers()
      } as never)
    ).rejects.toBeDefined();
    expect(deleteSession).toHaveBeenCalledWith('tok');
  });
});
