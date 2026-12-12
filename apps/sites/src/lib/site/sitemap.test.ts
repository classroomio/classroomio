import { describe, expect, it } from 'vitest';

import { buildRobotsTxt, buildSitemapXml } from './sitemap';

describe('buildSitemapXml', () => {
  it('writes absolute URLs and a W3C lastmod from a Postgres timestamp', () => {
    const xml = buildSitemapXml('https://acme.example.com', [
      { path: '/', lastModified: '2026-11-19 10:10:00.127+01' },
      { path: '/about', lastModified: null }
    ]);

    expect(xml).toContain('<loc>https://acme.example.com/</loc><lastmod>2026-11-19T09:10:00.127Z</lastmod>');
    expect(xml).toContain('<loc>https://acme.example.com/about</loc></url>');
  });

  it('drops a lastmod it cannot parse', () => {
    expect(buildSitemapXml('https://a.test', [{ path: '/x', lastModified: 'garbage' }])).toContain(
      '<loc>https://a.test/x</loc></url>'
    );
  });

  it('escapes XML in paths', () => {
    expect(buildSitemapXml('https://a.test', [{ path: '/a&b', lastModified: null }])).toContain('/a&amp;b');
  });
});

describe('buildRobotsTxt', () => {
  it('points at the host sitemap and blocks platform paths', () => {
    const robots = buildRobotsTxt('https://a.test');

    expect(robots).toContain('Sitemap: https://a.test/sitemap.xml');
    expect(robots).toContain('Disallow: /login');
  });
});
