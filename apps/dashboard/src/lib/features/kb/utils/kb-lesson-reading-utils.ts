import type { LessonKbCitation } from './types';
import { parseKbPageUrl } from './kb-section-link-utils';

export type KbReadingLayout = 'wide' | 'margin' | 'inline';

export type KbHeadingAnchor = { key: string; label: string };

export type KbRequiredReading = {
  total: number;
  read: number;
  unread: LessonKbCitation[];
};

export const KB_READING_WIDE_MIN_PX = 1040;
export const KB_READING_MARGIN_MIN_PX = 700;
export const KB_HEADING_SELECTOR = 'h1, h2, h3, h4';

export function kbReadingLayoutForWidth(widthPx: number): KbReadingLayout {
  if (widthPx >= KB_READING_WIDE_MIN_PX) return 'wide';

  return widthPx >= KB_READING_MARGIN_MIN_PX ? 'margin' : 'inline';
}

export function slugifyKbHeading(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export const KB_READING_MOUNT_ATTRIBUTE = 'data-kb-reading-mount';

function kbHeadingText(heading: Element) {
  const copy = heading.cloneNode(true) as Element;
  copy.querySelectorAll(`[${KB_READING_MOUNT_ATTRIBUTE}]`).forEach((mounted) => mounted.remove());

  return copy.textContent?.trim() ?? '';
}

/** The key a citation anchors to: the heading's id, its saved table-of-contents id, or its text as a slug. */
export function kbHeadingAnchorKey(heading: Element) {
  return heading.id || heading.getAttribute('data-toc-id') || slugifyKbHeading(kbHeadingText(heading));
}

/** The rendered headings of the lesson blocks inside `root`, keyed by anchor key, first heading wins. */
export function readKbHeadingElements(root: HTMLElement | null) {
  const headings = new Map<string, HTMLElement>();
  if (!root) return headings;

  const selector = KB_HEADING_SELECTOR.split(', ')
    .map((tag) => `[data-block-id] ${tag}`)
    .join(', ');
  for (const heading of root.querySelectorAll<HTMLElement>(selector)) {
    const key = kbHeadingAnchorKey(heading);
    if (key && !headings.has(key)) headings.set(key, heading);
  }

  return headings;
}

/** The headings of lesson HTML that a cited page can be anchored to, in document order, without repeats. */
export function listKbHeadingAnchors(htmlParts: string[]): KbHeadingAnchor[] {
  const parser = new DOMParser();
  const anchors = new Map<string, KbHeadingAnchor>();

  for (const html of htmlParts) {
    const headings = parser.parseFromString(html, 'text/html').querySelectorAll(KB_HEADING_SELECTOR);

    for (const heading of headings) {
      const key = kbHeadingAnchorKey(heading);
      const label = heading.textContent?.trim() ?? '';
      if (key && label && !anchors.has(key)) anchors.set(key, { key, label });
    }
  }

  return [...anchors.values()];
}

export function isKbCitationRead(citation: Pick<LessonKbCitation, 'read'>) {
  return Boolean(citation.read?.completedAt);
}

/** Required pages learners can open, and which of them the viewer has not read to the end. */
export function getKbRequiredReading(citations: LessonKbCitation[]): KbRequiredReading {
  const required = citations.filter((citation) => citation.isRequired && citation.isVisibleToLearners);
  const unread = required.filter((citation) => !isKbCitationRead(citation));

  return { total: required.length, read: required.length - unread.length, unread };
}

/** The page to read after `currentId`: the next unread one in order, wrapping around, or null when all are read. */
export function nextUnreadKbCitation(citations: LessonKbCitation[], currentId: string | null) {
  const start = currentId ? citations.findIndex((citation) => citation.id === currentId) + 1 : 0;
  const ordered = [...citations.slice(start), ...citations.slice(0, start)];

  return ordered.find((citation) => citation.id !== currentId && !isKbCitationRead(citation)) ?? null;
}

/**
 * Citations in reading order: pages about the whole lesson (or whose heading is gone) first in the teacher's order,
 * then pages anchored to a heading in the order the headings appear.
 */
export function orderKbCitationsByHeadings(citations: LessonKbCitation[], headingKeys: string[]) {
  const headingIndex = new Map(headingKeys.map((key, index) => [key, index]));
  const position = (citation: LessonKbCitation) =>
    citation.anchorBlockId && headingIndex.has(citation.anchorBlockId) ? headingIndex.get(citation.anchorBlockId)! : -1;

  return citations
    .map((citation, index) => ({ citation, index }))
    .sort((a, b) => position(a.citation) - position(b.citation) || a.index - b.index)
    .map(({ citation }) => citation);
}

const PUBLIC_KB_PAGE_LINK_PATTERN = /<a href="\/kb\/([^"#]+)(#[^"]*)?"/g;

/**
 * Points the help-center page links of a page shown in the lesson at the organization's public site, in a new tab,
 * keeping the section a link points at.
 */
export function toAbsoluteKbPageLinks(html: string, toPublicUrl: (slug: string) => string) {
  return html.replace(
    PUBLIC_KB_PAGE_LINK_PATTERN,
    (_match, slug: string, fragment: string | undefined) =>
      `<a target="_blank" rel="noopener" href="${toPublicUrl(decodeURIComponent(slug))}${fragment ?? ''}"`
  );
}

/**
 * The cited page and section a link in a lesson or in the reader points at, when it links to a page the lesson cites
 * (by its dashboard or help center URL on one of `origins`); null for any other link.
 */
export function findKbCitationLink(
  href: string,
  citations: Pick<LessonKbCitation, 'id' | 'kbPageId' | 'kbPageSlug' | 'kbPageTitle'>[],
  origins: string[]
): { citationId: string; kbPageId: string; section: string | null } | null {
  const pages = citations.map((citation) => ({
    id: citation.kbPageId,
    slug: citation.kbPageSlug,
    title: citation.kbPageTitle
  }));
  const parsed = parseKbPageUrl(href, { origins, pages });
  const citation = parsed ? citations.find((item) => item.kbPageId === parsed.page.id) : undefined;
  if (!parsed || !citation) return null;

  return { citationId: citation.id, kbPageId: citation.kbPageId, section: parsed.fragment };
}

/** The cited page a plain left click on a link points at, or null for modified clicks and other links. */
export function findKbCitationLinkClick(
  event: MouseEvent,
  citations: Pick<LessonKbCitation, 'id' | 'kbPageId' | 'kbPageSlug' | 'kbPageTitle'>[],
  origins: string[]
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return null;
  }

  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;

  return link ? findKbCitationLink(link.href, citations, origins) : null;
}
