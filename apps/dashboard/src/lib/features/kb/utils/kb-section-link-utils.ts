import type { Editor } from '@tiptap/core';
import type { KbPageLinkTarget } from '@cio/ui/custom/editor';
import {
  findKbHeadingAnchor,
  readKbHeadingFragment,
  type TKbHeadingAnchor
} from '@cio/utils/functions/kb-heading-anchors';

/** A heading pick started from the editor's `/` menu: the page to link to and where the link goes. */
export type KbPageSectionPickRequest = { editor: Editor; target: KbPageLinkTarget; position: number };

/** A page a pasted URL can point at. */
export type KbLinkablePage = { id: string; slug: string | null; title: string };

/** A link to one section of a page: the heading's text, the page URL with the heading's anchor, and its stable id. */
export function toKbSectionLinkTarget(page: KbPageLinkTarget, heading: TKbHeadingAnchor): KbPageLinkTarget {
  const pageHref = page.href.split('#')[0];

  return {
    id: page.id,
    title: heading.title,
    href: `${pageHref}#${encodeURIComponent(heading.anchor)}`,
    headingId: heading.id
  };
}

/**
 * The page a URL points at, with its fragment: a dashboard URL (`/org/<org>/kb/<page id>`) or a help center URL
 * (`/kb/<slug>`, or `/<site path>/<slug>` when the help center's `sitePath` is known) on one of `origins`.
 * Returns null for any other URL, such as a course page whose slug matches a page.
 */
export function parseKbPageUrl(
  rawUrl: string,
  options: { origins: string[]; pages: KbLinkablePage[]; sitePath?: string | null }
): { page: KbLinkablePage; fragment: string | null } | null {
  let url: URL;
  try {
    url = new URL(rawUrl, options.origins[0]);
  } catch {
    return null;
  }

  if (!options.origins.includes(url.origin)) return null;

  const segments = url.pathname.split('/').filter(Boolean).map(safeDecode);
  const last = segments.at(-1);
  if (!last) return null;

  const isKbPath = segments.at(-2) === 'kb';
  const byId = isKbPath ? options.pages.find((page) => page.id === last) : undefined;
  const isSitePath = Boolean(options.sitePath) && segments.length === 2 && segments[0] === options.sitePath;
  const isHelpPath = isKbPath || isSitePath;
  const bySlug = isHelpPath ? options.pages.find((page) => page.slug === last) : undefined;
  const page = byId ?? bySlug;
  if (!page) return null;

  return { page, fragment: readKbHeadingFragment(url.href) };
}

/** The link a pasted page URL becomes: a link to the section its fragment names, or to the page when it names none. */
export function resolveKbSectionLink(
  page: KbPageLinkTarget,
  headings: TKbHeadingAnchor[],
  fragment: string | null
): KbPageLinkTarget {
  const heading = fragment ? findKbHeadingAnchor(headings, { id: fragment, anchor: fragment }) : null;

  return heading ? toKbSectionLinkTarget(page, heading) : page;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
