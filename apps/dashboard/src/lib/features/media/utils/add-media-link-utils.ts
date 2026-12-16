import { extractUniqueLinks, normalizeHttpUrl, toCanonicalVimeoUrl, toCanonicalYoutubeUrl } from '@cio/utils';

import type { AddMediaLinkProvider } from './types';

function toHttpLink(link: string): string | null {
  const normalizedLink = normalizeHttpUrl(link);
  if (!normalizedLink) return null;

  try {
    const parsedUrl = new URL(normalizedLink);
    return parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:' ? normalizedLink : null;
  } catch {
    return null;
  }
}

const LINK_PARSERS: Record<AddMediaLinkProvider, (link: string) => string | null> = {
  youtube: (link) => toCanonicalYoutubeUrl(link),
  vimeo: (link) => toCanonicalVimeoUrl(link),
  embed: toHttpLink
};

/**
 * The valid, de-duplicated links in what the user typed for a provider, one per line or comma.
 * YouTube and Vimeo links come back in their canonical form; any other link is normalized.
 */
export function parseMediaLinks(rawInput: string, provider: AddMediaLinkProvider): string[] {
  const commaSeparatedInput = rawInput.replace(/\r?\n/g, ',');

  return extractUniqueLinks(commaSeparatedInput, LINK_PARSERS[provider]);
}
