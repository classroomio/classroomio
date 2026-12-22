import { getKbSourceWithCredentials, updateKbSource } from '@cio/db/queries/kb';
import type { TKbSource } from '@cio/db/types';

import { createConfluenceConnector } from './confluence';
import { decryptKbSourceToken, encryptKbSourceToken } from './crypto';
import { KbSourceAuthError, type KbSourceFetch } from './http';
import { createNotionConnector } from './notion';
import { refreshKbSourceTokens } from './oauth';
import type { KbSourceConnector, KbSourceSession } from './types';

/**
 * Token access for one source: decrypts the stored token, refreshes it when it expires, and saves the rotated pair.
 */
export function createKbSourceSession(source: TKbSource, fetchImpl?: KbSourceFetch): KbSourceSession {
  let accessToken = decryptKbSourceToken(source.accessTokenEncrypted);
  let refreshToken = source.refreshTokenEncrypted ? decryptKbSourceToken(source.refreshTokenEncrypted) : null;
  let expiresAt = source.tokenExpiresAt ? Date.parse(source.tokenExpiresAt) : null;

  const refresh = async () => {
    if (!refreshToken) {
      throw new KbSourceAuthError('Access expired. Reconnect the source.');
    }

    const latest = await getKbSourceWithCredentials(source.id);
    if (latest?.refreshTokenEncrypted) refreshToken = decryptKbSourceToken(latest.refreshTokenEncrypted);

    const tokens = await refreshKbSourceTokens(source.provider, refreshToken!, fetchImpl);
    accessToken = tokens.accessToken;
    refreshToken = tokens.refreshToken;
    expiresAt = tokens.expiresAt ? Date.parse(tokens.expiresAt) : null;
    await updateKbSource(source.id, {
      accessTokenEncrypted: encryptKbSourceToken(tokens.accessToken),
      refreshTokenEncrypted: tokens.refreshToken ? encryptKbSourceToken(tokens.refreshToken) : null,
      tokenExpiresAt: tokens.expiresAt
    });

    return accessToken;
  };

  return {
    async accessToken() {
      if (expiresAt !== null && expiresAt <= Date.now()) return refresh();

      return accessToken;
    },
    refresh
  };
}

export function createKbSourceConnector(source: TKbSource, fetchImpl?: KbSourceFetch): KbSourceConnector {
  const session = createKbSourceSession(source, fetchImpl);
  if (source.provider === 'notion') return createNotionConnector(session, fetchImpl);

  return createConfluenceConnector(
    session,
    { cloudId: source.externalAccountId, siteUrl: source.accountUrl },
    fetchImpl
  );
}
