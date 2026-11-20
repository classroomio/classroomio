import { describe, expect, it } from 'vitest';

import { shouldFallBackToDashboard, shouldTrySites } from './sites-routing';

const base = {
  host: 'acme.myclassroomio.com',
  adminHost: 'app.classroomio.com',
  sitesUpstreamHost: 'cio-sites.onrender.com',
  method: 'GET',
  pathname: '/about',
  cookieHeader: null
};

describe('shouldTrySites', () => {
  it('routes a non-reserved path on an org host to sites', () => {
    expect(shouldTrySites(base)).toBe(true);
  });

  it('never routes the admin host', () => {
    expect(shouldTrySites({ ...base, host: 'app.classroomio.com' })).toBe(false);
  });

  it('is off until the sites upstream is configured', () => {
    expect(shouldTrySites({ ...base, sitesUpstreamHost: undefined })).toBe(false);
    expect(shouldTrySites({ ...base, sitesUpstreamHost: '' })).toBe(false);
  });

  it('only retries safe methods', () => {
    expect(shouldTrySites({ ...base, method: 'POST' })).toBe(false);
    expect(shouldTrySites({ ...base, method: 'HEAD' })).toBe(true);
  });

  it('keeps platform routes on the dashboard', () => {
    for (const pathname of [
      '/login',
      '/course/intro/enroll',
      '/course/intro/lesson/welcome',
      '/courses/nested',
      '/_app/immutable/a.js'
    ]) {
      expect(shouldTrySites({ ...base, pathname })).toBe(false);
    }
  });

  it('tries sites first for the catalogue and course pages, with or without a session', () => {
    for (const pathname of ['/courses', '/course/intro']) {
      expect(shouldTrySites({ ...base, pathname })).toBe(true);
      expect(shouldTrySites({ ...base, pathname, cookieHeader: 'classroomio.session_token=abc' })).toBe(true);
      expect(shouldTrySites({ ...base, pathname, method: 'POST' })).toBe(false);
    }
  });

  it('routes sites-only prefixes, sitemap and robots on every org host', () => {
    for (const pathname of ['/_site/app.js', '/_site-preview/p1', '/_site-embed/b1', '/sitemap.xml', '/robots.txt']) {
      expect(shouldTrySites({ ...base, pathname, cookieHeader: 'classroomio.session_token=abc' })).toBe(true);
    }
  });

  it('leaves the home page to the dashboard for signed-in visitors', () => {
    expect(shouldTrySites({ ...base, pathname: '/' })).toBe(true);
    expect(shouldTrySites({ ...base, pathname: '/', cookieHeader: 'classroomio.session_token=abc' })).toBe(false);
    expect(shouldTrySites({ ...base, pathname: '/', cookieHeader: 'classroomio_locale=fr' })).toBe(true);
  });
});

describe('shouldFallBackToDashboard', () => {
  const fallback = () => new Response('', { status: 404, headers: { 'x-cio-site-fallback': '1' } });

  it('falls back on a flagged 404', () => {
    expect(shouldFallBackToDashboard('/about', fallback())).toBe(true);
  });

  it('keeps a plain 404 from the site itself', () => {
    expect(shouldFallBackToDashboard('/about', new Response('', { status: 404 }))).toBe(false);
  });

  it('keeps successful responses', () => {
    expect(shouldFallBackToDashboard('/about', new Response('ok'))).toBe(false);
  });

  it('falls back for the catalogue and course pages of an org without a published site', () => {
    expect(shouldFallBackToDashboard('/courses', fallback())).toBe(true);
    expect(shouldFallBackToDashboard('/course/intro', fallback())).toBe(true);
    expect(shouldFallBackToDashboard('/course/intro', new Response('', { status: 404 }))).toBe(false);
  });

  it('never falls back for sites-only prefixes', () => {
    expect(shouldFallBackToDashboard('/_site/app.js', fallback())).toBe(false);
  });
});
