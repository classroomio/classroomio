import type { Rung } from './types';

const DOCUMENTATION_SOURCE_KINDS: ReadonlySet<string> = new Set(['help-center', 'docs', 'academy']);

/**
 * The rung a source's pages sit on, from its kind: help centres, docs and academies are documentation; the product site
 * and a community, whose posts are written by users rather than the organisation, are rung 2. A PDF or a video's page
 * is rung 3 wherever it was found (`isMediaPageUrl`).
 */
export function rungOfSourceKind(kind: string): Rung {
  return DOCUMENTATION_SOURCE_KINDS.has(kind) ? 1 : 2;
}

/** The rung of one page read from a source of `kind`: its media rung when it is a PDF or a video, else its source's. */
export function rungOfPage(url: string, kind: string): Rung {
  return isMediaPageUrl(url) ? 3 : rungOfSourceKind(kind);
}

export function rungOf(page: { rung?: Rung }): Rung {
  return page.rung ?? 1;
}

/** Whether a page's URL is a PDF or a video's watch page, whose text is rung 3 wherever the source that found it sits. */
export function isMediaPageUrl(url: string): boolean {
  if (/\.pdf(?:$|[?#])/i.test(url)) return true;

  try {
    return /(?:^|\.)(?:youtube\.com|youtu\.be|vimeo\.com)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}
