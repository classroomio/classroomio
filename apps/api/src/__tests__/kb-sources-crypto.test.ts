import { beforeAll, describe, expect, it } from 'vitest';

type CryptoModule = typeof import('@cio/core/services/kb-sources/crypto');
let crypto: CryptoModule;

beforeAll(async () => {
  process.env.PRIVATE_SERVER_KEY ??= 'test-private-server-key';
  crypto = await import('@cio/core/services/kb-sources/crypto');
});

describe('kb source credentials', () => {
  it('round-trips an encrypted token and rejects tampering', () => {
    const encrypted = crypto.encryptKbSourceToken('secret_notion_token');
    expect(encrypted).not.toContain('secret_notion_token');
    expect(crypto.decryptKbSourceToken(encrypted)).toBe('secret_notion_token');

    const parts = encrypted.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => crypto.decryptKbSourceToken(parts.join('.'))).toThrow();
  });

  it('accepts its own OAuth state and rejects forged or expired ones', () => {
    const state = crypto.createKbSourceOAuthState({ organizationId: 'org-1', profileId: 'user-1', provider: 'notion' });
    expect(crypto.readKbSourceOAuthState(state)).toMatchObject({
      organizationId: 'org-1',
      profileId: 'user-1',
      provider: 'notion'
    });

    const [payload] = state.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        organizationId: 'org-2',
        profileId: 'user-1',
        provider: 'notion',
        nonce: 'x',
        expiresAt: Date.now() + 60_000
      })
    ).toString('base64url');
    expect(crypto.readKbSourceOAuthState(`${forgedPayload}.${state.split('.')[1]}`)).toBeNull();
    expect(crypto.readKbSourceOAuthState(`${payload}.bad`)).toBeNull();

    const expired = JSON.parse(Buffer.from(payload!, 'base64url').toString('utf8'));
    expired.expiresAt = Date.now() - 1;
    expect(
      crypto.readKbSourceOAuthState(
        `${Buffer.from(JSON.stringify(expired)).toString('base64url')}.${state.split('.')[1]}`
      )
    ).toBeNull();
  });
});
