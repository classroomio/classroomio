import {
  findKbHeadingAnchor,
  readKbHeadingFragment,
  type TKbHeadingAnchor
} from '@cio/utils/functions/kb-heading-anchors';

const KB_PAGE_LINK_PATTERN = /<a\b([^>]*\bdata-kb-page-link="([^"]+)"[^>]*)>([\s\S]*?)<\/a>/g;

function readLinkAttribute(attrs: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs);

  return match?.[1] || null;
}

/** The pages that links in `htmlParts` point to a section of, so their headings can be loaded once. */
export function listKbSectionLinkTargets(htmlParts: string[]): string[] {
  const targets = new Set<string>();

  for (const html of htmlParts) {
    for (const [, attrs, kbPageId] of html.matchAll(KB_PAGE_LINK_PATTERN)) {
      const href = readLinkAttribute(attrs, 'href') ?? '';
      if (readLinkAttribute(attrs, 'data-kb-heading') || readKbHeadingFragment(href)) targets.add(kbPageId);
    }
  }

  return [...targets];
}

function sectionFragment(attrs: string, headings: TKbHeadingAnchor[] | undefined): string {
  const headingId = readLinkAttribute(attrs, 'data-kb-heading');
  const href = readLinkAttribute(attrs, 'href') ?? '';
  const storedAnchor = readKbHeadingFragment(href);
  if (!headingId && !storedAnchor) return '';

  const heading = headings ? findKbHeadingAnchor(headings, { id: headingId, anchor: storedAnchor }) : null;

  return heading ? `#${encodeURIComponent(heading.anchor)}` : '';
}

/**
 * Points inline page links at the target's public help-center URL. A link to a section points at the heading's
 * current anchor, found by its stable id so a renamed heading still resolves, and at the top of the page when the
 * heading is gone. A link to a page that is not public keeps only its text, so readers never follow a dashboard URL
 * or learn a private page id.
 */
export function resolvePublicKbPageLinks(
  html: string,
  publicSlugsById: Map<string, string>,
  headingsByPageId: Map<string, TKbHeadingAnchor[]> = new Map()
): string {
  return html.replace(KB_PAGE_LINK_PATTERN, (_match, attrs: string, kbPageId: string, label: string) => {
    const slug = publicSlugsById.get(kbPageId);

    if (!slug) {
      return label;
    }

    const fragment = sectionFragment(attrs, headingsByPageId.get(kbPageId));

    return `<a href="/kb/${encodeURIComponent(slug)}${fragment}" class="kb-page-link">${label}</a>`;
  });
}
