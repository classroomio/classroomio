import {
  dedupe,
  extractIframeSrcOrUrl,
  normalizeHttpUrl,
  splitLinks,
  toCanonicalVimeoUrl,
  toCanonicalYoutubeUrl
} from '@cio/utils';

import type { AddMediaLinkProvider } from './types';

const IFRAME_SNIPPET = /(<iframe[^>]*>(?:[\s\S]*?<\/iframe>)?)/i;

function toRawLinks(rawInput: string): string[] {
  return rawInput
    .split(IFRAME_SNIPPET)
    .flatMap((part) =>
      IFRAME_SNIPPET.test(part) ? extractIframeSrcOrUrl(part) : splitLinks(part.replace(/\r?\n/g, ','))
    );
}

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
  const parsedLinks = toRawLinks(rawInput).map(LINK_PARSERS[provider]);

  return dedupe(parsedLinks.filter((link): link is string => Boolean(link)));
}
