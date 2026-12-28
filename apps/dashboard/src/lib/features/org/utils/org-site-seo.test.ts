import { describe, expect, it } from 'vitest';
import { buildOrgSiteRobotsTxt, buildSitemapXml, listKbSitemapEntries } from './org-site-seo';

const spaces = [
  { id: 'space-public', visibility: 'anyone' },
  { id: 'space-members', visibility: 'members' },
  { id: 'space-team', visibility: 'team' }
];

const pages = [
  { slug: 'getting-started', spaceId: 'space-public', updatedAt: '2026-12-01 09:00:00+00' },
  { slug: 'billing', spaceId: 'space-public', updatedAt: '2026-12-20 10:00:00+00' },
  { slug: 'member-handbook', spaceId: 'space-members', updatedAt: '2026-12-25 10:00:00+00' },
  { slug: 'team-runbook', spaceId: 'space-team', updatedAt: '2026-12-26 10:00:00+00' },
  { slug: 'orphan', spaceId: null, updatedAt: '2026-12-27 10:00:00+00' }
];

const origin = 'https://halden.classroomio.com';

describe('listKbSitemapEntries', () => {
  it('lists the help home and every page in a public space, with lastmod from the last edit', () => {
    const entries = listKbSitemapEntries({
      origin,
      basePath: '/help',
      searchIndexing: true,
      readerScope: 'anonymous',
      pages,
      spaces
    });

    expect(entries).toEqual([
      { loc: 'https://halden.classroomio.com/help', lastmod: '2026-12-20T10:00:00.000Z' },
      { loc: 'https://halden.classroomio.com/help/getting-started', lastmod: '2026-12-01T09:00:00.000Z' },
      { loc: 'https://halden.classroomio.com/help/billing', lastmod: '2026-12-20T10:00:00.000Z' }
    ]);
  });

  it('never lists members-only, team or spaceless pages', () => {
    const locs = listKbSitemapEntries({
      origin,
      basePath: '/help',
      searchIndexing: true,
      readerScope: 'anonymous',
      pages,
      spaces
    }).map((entry) => entry.loc);

    expect(locs.some((loc) => /member-handbook|team-runbook|orphan/.test(loc))).toBe(false);
  });

  it('lists nothing when indexing is off or the site was loaded for a signed-in reader', () => {
    const shared = { origin, basePath: '/help', pages, spaces };

    expect(listKbSitemapEntries({ ...shared, searchIndexing: false, readerScope: 'anonymous' })).toEqual([]);
    expect(listKbSitemapEntries({ ...shared, searchIndexing: true, readerScope: 'member' })).toEqual([]);
  });

  it('follows the address the academy chose', () => {
    const [home] = listKbSitemapEntries({
      origin: 'https://docs.halden.com',
      basePath: '/support',
      searchIndexing: true,
      readerScope: 'anonymous',
      pages: [],
      spaces
    });

    expect(home).toEqual({ loc: 'https://docs.halden.com/support', lastmod: null });
  });
});

describe('buildSitemapXml', () => {
  it('writes a sitemaps.org urlset and escapes URLs', () => {
    const xml = buildSitemapXml([
      { loc: 'https://halden.classroomio.com/', lastmod: null },
      { loc: 'https://halden.classroomio.com/help/a?b=1&c=2', lastmod: '2026-12-20T10:00:00.000Z' }
    ]);

    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<url><loc>https://halden.classroomio.com/</loc></url>');
    expect(xml).toContain(
      '<url><loc>https://halden.classroomio.com/help/a?b=1&amp;c=2</loc><lastmod>2026-12-20T10:00:00.000Z</lastmod></url>'
    );
  });
});

describe('buildOrgSiteRobotsTxt', () => {
  it('opens the site, closes the app and result URLs, and points at the sitemap', () => {
    const robots = buildOrgSiteRobotsTxt({ origin, kbSitePath: 'help', kbSearchIndexing: true });
    const lines = robots.split('\n');

    expect(lines[0]).toBe('User-agent: *');
    expect(lines).toContain('Allow: /');
    for (const rule of ['/org/', '/lms/', '/login$', '/signup?', '/course/*/enroll', '/*?q=', '/*&ask=']) {
      expect(lines).toContain(`Disallow: ${rule}`);
    }
    expect(robots.trim().endsWith('Sitemap: https://halden.classroomio.com/sitemap.xml')).toBe(true);
    expect(lines.some((line) => line.startsWith('Disallow: /help'))).toBe(false);
  });

  it('disallows the help site when the academy turned indexing off', () => {
    const lines = buildOrgSiteRobotsTxt({ origin, kbSitePath: 'support', kbSearchIndexing: false }).split('\n');

    expect(lines).toEqual(
      expect.arrayContaining(['Disallow: /support$', 'Disallow: /support/', 'Disallow: /support?'])
    );
  });
});
