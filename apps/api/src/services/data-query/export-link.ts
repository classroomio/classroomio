import { createHash, randomBytes } from 'node:crypto';

import { redis, type RedisClient } from '@cio/core/utils/redis/redis';
import { getOAuthConsentScopes } from '@cio/db/queries/auth';
import { DataQueryError } from '@cio/db/queries/data-query';
import { getUnrevokedOrganizationApiKeyById } from '@cio/db/queries/organization';
import type { TOrganizationApiKey } from '@cio/db/types';
import { DATA_QUERY_CATALOG_VERSION, DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
import type { TDataQueryExportLinkResponse } from '@cio/utils/validation/data-query';

import { API_SERVER_URL } from '@api/constants';
import { assertPublicApiAllowed } from '@api/services/organization/automation-usage';
import { assertOrgAdmin } from '@api/services/v1/shared';
import { AppError } from '@api/utils/errors';
import { validateDataQuery } from './data-query';
import { getKeyDataQueryPrincipal, type DataQueryPrincipal } from './principal';

export const DATA_EXPORT_DOWNLOAD_PATH = '/public-api/data-exports';

/** 32 random bytes (256 bits), base64url without padding. */
const TOKEN_BYTES = 32;
export const DATA_EXPORT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What a link stands for. The query runs only when the link is used, so no exported data is ever stored. `scopes` are
 * the credential's when the link was made, because an OAuth token's scopes live only on the token.
 */
export type DataExportLink = { orgId: string; keyId: string; query: string; scopes?: string[] };

export type ExportLinkStore = Pick<RedisClient, 'set' | 'get' | 'getDel' | 'isReady'>;

const linksUnavailable = () =>
  new DataQueryError('QUERY_UNAVAILABLE', 'Download links are unavailable right now. Try again later.');

/** Only this hash is stored, so the store never holds a usable link. */
const linkKey = (token: string) => `data_export_link:${createHash('sha256').update(token).digest('hex')}`;

function parseLink(stored: string | null): DataExportLink | null {
  return stored ? (JSON.parse(stored) as DataExportLink) : null;
}

/**
 * Checks the query now, then returns a link that runs it as a CSV export once, within 10 minutes. When the link is
 * used, the key must still be active and its creator still an org admin, and the key's scopes then decide what the
 * export can read.
 */
export async function createDataExportLinkService(
  key: TOrganizationApiKey,
  query: string,
  store: ExportLinkStore = redis
): Promise<TDataQueryExportLinkResponse> {
  const principal = getKeyDataQueryPrincipal(key);
  await assertOrgAdmin(principal.orgId, principal.actorId);
  validateDataQuery(principal, query, 'export');

  if (!store.isReady) throw linksUnavailable();

  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const link: DataExportLink = { orgId: key.organizationId, keyId: key.id, query, scopes: key.scopes ?? [] };
  const ttlSeconds = DATA_QUERY_LIMITS.exportLinkTtlSeconds;
  await store.set(linkKey(token), JSON.stringify(link), { EX: ttlSeconds });

  return {
    url: `${API_SERVER_URL}${DATA_EXPORT_DOWNLOAD_PATH}/${token}`,
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    catalogVersion: DATA_QUERY_CATALOG_VERSION
  };
}

/** The link a token stands for, without using it up; null when it is malformed, unknown, used or expired. */
export async function peekDataExportLink(
  token: string,
  store: ExportLinkStore = redis
): Promise<DataExportLink | null> {
  if (!DATA_EXPORT_TOKEN_PATTERN.test(token)) return null;
  if (!store.isReady) throw linksUnavailable();

  return parseLink(await store.get(linkKey(token)));
}

/** Uses the link up in one step, so of two concurrent downloads only one gets it; null when another got there first. */
export async function consumeDataExportLink(
  token: string,
  store: ExportLinkStore = redis
): Promise<DataExportLink | null> {
  if (!store.isReady) throw linksUnavailable();

  return parseLink(await store.getDel(linkKey(token)));
}

/**
 * Who a used link exports for, checked again now: null when its key was revoked or expired, lost data:read, its
 * creator is no longer an org admin, or the plan lost public API access. The link holder is not the key owner, so
 * every reason looks the same.
 */
export async function authorizeDataExportLink(
  link: DataExportLink
): Promise<{ key: TOrganizationApiKey; principal: DataQueryPrincipal } | null> {
  const key = await getUnrevokedOrganizationApiKeyById(link.orgId, link.keyId);
  if (!key || (key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now())) return null;

  const scopes = await scopesAtDownload(key, link);
  if (!scopes) return null;

  try {
    const principal = getKeyDataQueryPrincipal({ ...key, scopes });
    await assertOrgAdmin(principal.orgId, principal.actorId);
    if (key.type === 'api') await assertPublicApiAllowed(key.organizationId);
    return { key: { ...key, scopes }, principal };
  } catch (error) {
    // Only an authorization refusal means the link no longer works; anything else is a server fault.
    if (error instanceof AppError) return null;
    throw error;
  }
}

/** An API key's scopes as stored now; an OAuth grant's are the link's, limited to what the grant still holds. */
async function scopesAtDownload(key: TOrganizationApiKey, link: DataExportLink): Promise<string[] | null> {
  if (!key.oauthConsentId) return key.scopes ?? [];

  const granted = await getOAuthConsentScopes(key.oauthConsentId);
  if (!granted) return null;
  return (link.scopes ?? []).filter((scope) => granted.includes(scope));
}
