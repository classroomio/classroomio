import { env } from '$env/dynamic/public';
import { canOAuthScopesChangeData } from '@cio/utils/constants/oauth-scopes';
import { ZAPIER_LISTING_URL, ZAPIER_TEMPLATE_IDS } from '@cio/utils/constants/zapier';

import type { ZapierAccess, ZapierConnection, ZapierSignUp, ZapierTrigger } from './types';

export const ZAPIER_URLS = {
  listing: ZAPIER_LISTING_URL,
  editor: 'https://zapier.com/app/editor',
  myZaps: 'https://zapier.com/app/zaps',
  connections: 'https://zapier.com/app/assets/connections'
} as const;

export const ZAPIER_LOGO_URL = '/images/zapier-apps/zapier.svg';

const PUBLISHED_TEMPLATE_IDS = Object.values(ZAPIER_TEMPLATE_IDS);

/** Every published ClassroomIO Zap template, as the Workflow Element's `template-ids` and `template-limit` take them. */
export const ZAPIER_EMBED_TEMPLATES = {
  ids: PUBLISHED_TEMPLATE_IDS.join(','),
  limit: PUBLISHED_TEMPLATE_IDS.length
} as const;

/**
 * Client ID of the Workflow Element from the Zapier Developer Platform. Empty when the embed is not configured, in which
 * case the Zaps page links to the public listing instead.
 */
export function getZapierEmbedClientId(): string {
  return env.PUBLIC_ZAPIER_EMBED_CLIENT_ID?.trim() ?? '';
}

/**
 * The admin's email and name for the Workflow Element's quick account creation. The full name splits at its first
 * space. Zapier skips its own sign-up page only when all three are set, so a one-word name leaves `lastName` empty and
 * the admin signs up on Zapier instead.
 */
export function getZapierSignUp(profile: { fullname: string | null; email: string | null }): ZapierSignUp {
  const [firstName = '', ...otherNames] = (profile.fullname ?? '').trim().split(/\s+/);
  const email = profile.email?.trim() ?? '';

  return { email, firstName, lastName: otherNames.join(' ') };
}

/**
 * Triggers with failed deliveries to Zapier in the redelivery window, across every connection. The server counts
 * FAILED and GAVE_UP deliveries from the last 24 hours, so a later success does not hide earlier missed events.
 */
export function getZapierFailingTriggers(connections: readonly ZapierConnection[]): ZapierTrigger[] {
  return connections.flatMap((connection) => connection.triggers.filter((trigger) => trigger.failedDeliveryCount > 0));
}

export function getZapierAccess(scopes: string[]): ZapierAccess {
  return canOAuthScopesChangeData(scopes) ? 'read_write' : 'read_only';
}

/**
 * Black or white text for a logo's fallback monogram, chosen from the background color's relative luminance so a
 * light background stays readable.
 */
export function getZapierMonogramTextColor(color: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!match) return '#ffffff';

  const value = Number.parseInt(match[1], 16);
  const channels = [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff].map((channel) => {
    const normalized = channel / 255;

    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];

  return luminance > 0.5 ? '#111827' : '#ffffff';
}

/**
 * A short, readable date such as "Nov 9, 2026", in the dashboard locale when one is given.
 */
export function formatZapierDate(value: string | null, localeCode?: string): string | null {
  if (!value) return null;

  return new Intl.DateTimeFormat(localeCode, { dateStyle: 'medium' }).format(new Date(value));
}
