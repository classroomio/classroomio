export interface SitemapEntry {
  path: string;
  lastModified: string | null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toW3cDatetime(value: string): string | null {
  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function buildSitemapXml(origin: string, entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const lastModifiedDate = entry.lastModified ? toW3cDatetime(entry.lastModified) : null;
      const lastModified = lastModifiedDate ? `<lastmod>${lastModifiedDate}</lastmod>` : '';

      return `<url><loc>${escapeXml(origin + (entry.path === '/' ? '/' : entry.path))}</loc>${lastModified}</url>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}

export function buildRobotsTxt(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /lms',
    'Disallow: /login',
    'Disallow: /_site-preview/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    ''
  ].join('\n');
}
