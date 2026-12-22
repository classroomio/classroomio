const KB_PAGE_LINK_PATTERN = /<a\b[^>]*\bdata-kb-page-link="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;

/**
 * Points inline page links at the target's public help-center URL. A link to a page that is not public
 * keeps only its text, so readers never follow a dashboard URL or learn a private page id.
 */
export function resolvePublicKbPageLinks(html: string, publicSlugsById: Map<string, string>): string {
  return html.replace(KB_PAGE_LINK_PATTERN, (_match, kbPageId: string, label: string) => {
    const slug = publicSlugsById.get(kbPageId);

    if (!slug) {
      return label;
    }

    return `<a href="/kb/${encodeURIComponent(slug)}" class="kb-page-link">${label}</a>`;
  });
}
