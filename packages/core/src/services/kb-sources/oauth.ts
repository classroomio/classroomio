import type { TKbSourceProvider } from '@cio/db/types';

import { env } from '../../config/env';
import { getAppBaseUrl } from '../../config/dashboard-url';
import { KbSourceAuthError, readJson, type KbSourceFetch } from './http';
import type { KbSourceAccount, KbSourceTokens } from './types';

export const NOTION_API_URL = 'https://api.notion.com/v1';
export const NOTION_VERSION = '2026-03-11';
export const ATLASSIAN_AUTH_URL = 'https://auth.atlassian.com';
export const ATLASSIAN_API_URL = 'https://api.atlassian.com';
export const CONFLUENCE_SCOPES = [
  'read:space:confluence',
  'read:page:confluence',
  'read:attachment:confluence',
  'read:content-details:confluence',
  'offline_access'
];

interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

function readCredentials(provider: TKbSourceProvider): ProviderCredentials | null {
  const clientId = provider === 'notion' ? env.NOTION_OAUTH_CLIENT_ID : env.ATLASSIAN_OAUTH_CLIENT_ID;
  const clientSecret = provider === 'notion' ? env.NOTION_OAUTH_CLIENT_SECRET : env.ATLASSIAN_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  return { clientId, clientSecret };
}

function requireCredentials(provider: TKbSourceProvider): ProviderCredentials {
  const credentials = readCredentials(provider);
  if (!credentials) {
    throw new Error(`${provider} is not set up on this server`);
  }

  return credentials;
}

export function isKbSourceProviderConfigured(provider: TKbSourceProvider): boolean {
  return readCredentials(provider) !== null;
}

export function kbSourceRedirectUri(): string {
  return env.KB_SOURCES_OAUTH_REDIRECT_URL || `${getAppBaseUrl()}/oauth/kb-source`;
}

/**
 * Builds the provider consent URL the admin approves in a popup.
 */
export function buildKbSourceAuthorizeUrl(provider: TKbSourceProvider, state: string): string {
  const { clientId } = requireCredentials(provider);
  const redirectUri = kbSourceRedirectUri();

  if (provider === 'notion') {
    const url = new URL(`${NOTION_API_URL}/oauth/authorize`);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('owner', 'user');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);

    return url.toString();
  }

  const url = new URL(`${ATLASSIAN_AUTH_URL}/authorize`);
  url.searchParams.set('audience', 'api.atlassian.com');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('scope', CONFLUENCE_SCOPES.join(' '));
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('prompt', 'consent');

  return url.toString();
}

interface NotionTokenResponse {
  access_token: string;
  refresh_token?: string | null;
  workspace_id: string;
  workspace_name?: string | null;
}

interface AtlassianTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

interface AtlassianResource {
  id: string;
  name: string;
  url: string;
  scopes: string[];
}

function expiresAtFrom(expiresInSeconds: number | undefined): string | null {
  if (!expiresInSeconds) return null;

  return new Date(Date.now() + (expiresInSeconds - 60) * 1000).toISOString();
}

async function requestNotionToken(body: Record<string, string>, fetchImpl: KbSourceFetch) {
  const { clientId, clientSecret } = requireCredentials('notion');
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const response = await fetchImpl(`${NOTION_API_URL}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/json',
      'Notion-Version': NOTION_VERSION
    },
    body: JSON.stringify(body)
  });

  return readJson<NotionTokenResponse>(response, 'Notion token request');
}

async function requestAtlassianToken(body: Record<string, string>, fetchImpl: KbSourceFetch) {
  const { clientId, clientSecret } = requireCredentials('confluence');
  const response = await fetchImpl(`${ATLASSIAN_AUTH_URL}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, client_id: clientId, client_secret: clientSecret })
  });

  return readJson<AtlassianTokenResponse>(response, 'Atlassian token request');
}

/**
 * Exchanges an authorization code for tokens and identifies the connected workspace or site.
 * @throws KbSourceAuthError when the provider returns no Confluence site the app may read.
 */
export async function exchangeKbSourceCode(
  provider: TKbSourceProvider,
  code: string,
  fetchImpl: KbSourceFetch = fetch
): Promise<{ tokens: KbSourceTokens; account: KbSourceAccount }> {
  const redirectUri = kbSourceRedirectUri();

  if (provider === 'notion') {
    const token = await requestNotionToken(
      { grant_type: 'authorization_code', code, redirect_uri: redirectUri },
      fetchImpl
    );

    return {
      tokens: { accessToken: token.access_token, refreshToken: token.refresh_token ?? null, expiresAt: null },
      account: {
        externalAccountId: token.workspace_id,
        accountName: token.workspace_name || 'Notion workspace',
        accountUrl: null
      }
    };
  }

  const token = await requestAtlassianToken(
    { grant_type: 'authorization_code', code, redirect_uri: redirectUri },
    fetchImpl
  );
  const resourcesResponse = await fetchImpl(`${ATLASSIAN_API_URL}/oauth/token/accessible-resources`, {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' }
  });
  const resources = await readJson<AtlassianResource[]>(resourcesResponse, 'Atlassian accessible resources');
  const site = resources.find((resource) => resource.scopes.some((scope) => scope.includes('confluence')));
  if (!site) {
    throw new KbSourceAuthError('No Confluence site was shared with ClassroomIO');
  }

  return {
    tokens: {
      accessToken: token.access_token,
      refreshToken: token.refresh_token ?? null,
      expiresAt: expiresAtFrom(token.expires_in)
    },
    account: { externalAccountId: site.id, accountName: new URL(site.url).host, accountUrl: site.url }
  };
}

/**
 * Trades a refresh token for a new access token. Both providers rotate the refresh token, so callers must store the new pair.
 */
export async function refreshKbSourceTokens(
  provider: TKbSourceProvider,
  refreshToken: string,
  fetchImpl: KbSourceFetch = fetch
): Promise<KbSourceTokens> {
  if (provider === 'notion') {
    const token = await requestNotionToken({ grant_type: 'refresh_token', refresh_token: refreshToken }, fetchImpl);

    return { accessToken: token.access_token, refreshToken: token.refresh_token ?? refreshToken, expiresAt: null };
  }

  const token = await requestAtlassianToken({ grant_type: 'refresh_token', refresh_token: refreshToken }, fetchImpl);

  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? refreshToken,
    expiresAt: expiresAtFrom(token.expires_in)
  };
}
