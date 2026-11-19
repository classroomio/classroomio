import { describe, expect, it } from 'vitest';

import { SITE_RESERVED_SLUGS } from '../src/constants/site';
import {
  getSiteCoursePathKind,
  hasPlatformSessionCookie,
  isSitesOnlyPath,
  isSitesPath
} from '../src/functions/site-routing';

describe('isSitesPath', () => {
  it('routes custom pages and nested slugs to apps/sites', () => {
    expect(isSitesPath('/about', false)).toBe(true);
    expect(isSitesPath('/bootcamps/business-analysis-bootcamp', true)).toBe(true);
  });

  it('sends the per-org sitemap and robots files to apps/sites', () => {
    expect(isSitesPath('/sitemap.xml', true)).toBe(true);
    expect(isSitesPath('/robots.txt', true)).toBe(true);
    expect(isSitesPath('/sitemap.xml/extra', true)).toBe(false);
  });

  it('keeps every reserved first segment on the dashboard', () => {
    for (const slug of SITE_RESERVED_SLUGS.filter(
      (entry) => !['sitemap.xml', 'robots.txt', '_site', 'courses'].includes(entry)
    )) {
      expect(isSitesPath('/' + slug, false)).toBe(false);
      if (slug !== 'course') expect(isSitesPath('/' + slug + '/nested', false)).toBe(false);
    }
  });

  it('does not treat a path that merely contains api as a platform path', () => {
    expect(isSitesPath('/blog-posts/api-testing-guide', false)).toBe(true);
    expect(isSitesPath('/apis', false)).toBe(true);
    expect(isSitesPath('/api/auth/get-session', false)).toBe(false);
  });

  it('keeps the dashboard app assets and technical prefixes off apps/sites', () => {
    expect(isSitesPath('/_app/immutable/chunk.js', false)).toBe(false);
    expect(isSitesPath('/proxy/api/auth/get-session', false)).toBe(false);
    expect(isSitesPath('/hls/asset/master.m3u8', false)).toBe(false);
    expect(isSitesPath('/lms', false)).toBe(false);
  });

  it('routes the catalogue and one course to apps/sites for visitors with or without a session', () => {
    for (const hasSession of [false, true]) {
      expect(isSitesPath('/courses', hasSession)).toBe(true);
      expect(isSitesPath('/courses/', hasSession)).toBe(true);
      expect(isSitesPath('/course/intro', hasSession)).toBe(true);
      expect(isSitesPath('/Course/intro/', hasSession)).toBe(true);
    }
  });

  it('keeps everything deeper under /course and /courses on the dashboard', () => {
    for (const pathname of [
      '/course',
      '/courses/nested',
      '/course/intro/enroll',
      '/course/intro/lesson/welcome',
      '/course/intro/lesson/welcome.md',
      '/course/_app'
    ]) {
      expect(isSitesPath(pathname, false)).toBe(false);
    }
  });

  it('routes the site-only prefixes to apps/sites', () => {
    expect(isSitesPath('/_site/immutable/entry.js', true)).toBe(true);
    expect(isSitesPath('/_site-preview/abc', true)).toBe(true);
    expect(isSitesPath('/_site-embed/p/b', true)).toBe(true);
    expect(isSitesOnlyPath('/_site-previewx')).toBe(false);
  });

  it('sends the home page to apps/sites only without a session cookie', () => {
    expect(isSitesPath('/', false)).toBe(true);
    expect(isSitesPath('/', true)).toBe(false);
  });
});

describe('getSiteCoursePathKind', () => {
  it('names the catalogue and course paths and nothing else', () => {
    expect(getSiteCoursePathKind('/courses')).toBe('catalog');
    expect(getSiteCoursePathKind('/course/intro')).toBe('course');
    expect(getSiteCoursePathKind('/course')).toBeNull();
    expect(getSiteCoursePathKind('/course/intro/enroll')).toBeNull();
    expect(getSiteCoursePathKind('/about')).toBeNull();
  });
});

describe('hasPlatformSessionCookie', () => {
  it('detects platform cookies and ignores the locale preference', () => {
    expect(hasPlatformSessionCookie(null)).toBe(false);
    expect(hasPlatformSessionCookie('a=1; classroomio_locale=en')).toBe(false);
    expect(hasPlatformSessionCookie('a=1; classroomio.session_token=x')).toBe(true);
    expect(hasPlatformSessionCookie('__Secure-classroomio.session_token=x; classroomio_locale=en')).toBe(true);
  });
});
