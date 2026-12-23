import {
  extractIframeSrcOrUrl,
  extractUniqueLinks,
  normalizeHttpUrl,
  toCanonicalVimeoUrl,
  toCanonicalYoutubeUrl
} from '@cio/utils';

import type { AddMediaLinkProvider } from './types';

const IFRAME_SNIPPET = /<iframe[^>]*>(?:[\s\S]*?<\/iframe>)?/gi;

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
 * An iframe embed snippet counts as one link, even when it spans several lines.
 * YouTube and Vimeo links come back in their canonical form; any other link is normalized.
 */
export function parseMediaLinks(rawInput: string, provider: AddMediaLinkProvider): string[] {
  const rawInputWithIframeLinks = rawInput.replace(
    IFRAME_SNIPPET,
    (snippet) => `\n${extractIframeSrcOrUrl(snippet)}\n`
  );
  const commaSeparatedInput = rawInputWithIframeLinks.replace(/\r?\n/g, ',');

  return extractUniqueLinks(commaSeparatedInput, LINK_PARSERS[provider]);
}
