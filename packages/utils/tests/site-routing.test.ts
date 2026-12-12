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
    expect(isSitesPath('/about')).toBe(true);
    expect(isSitesPath('/bootcamps/business-analysis-bootcamp')).toBe(true);
  });

  it('sends the per-org sitemap and robots files to apps/sites', () => {
    expect(isSitesPath('/sitemap.xml')).toBe(true);
    expect(isSitesPath('/robots.txt')).toBe(true);
    expect(isSitesPath('/sitemap.xml/extra')).toBe(false);
  });

  it('keeps every reserved first segment on the dashboard', () => {
    for (const slug of SITE_RESERVED_SLUGS.filter(
      (entry) => !['sitemap.xml', 'robots.txt', '_site', 'courses'].includes(entry)
    )) {
      expect(isSitesPath('/' + slug)).toBe(false);
      if (slug !== 'course') expect(isSitesPath('/' + slug + '/nested')).toBe(false);
    }
  });

  it('does not treat a path that merely contains api as a platform path', () => {
    expect(isSitesPath('/blog-posts/api-testing-guide')).toBe(true);
    expect(isSitesPath('/apis')).toBe(true);
    expect(isSitesPath('/api/auth/get-session')).toBe(false);
  });

  it('keeps the dashboard app assets and technical prefixes off apps/sites', () => {
    expect(isSitesPath('/_app/immutable/chunk.js')).toBe(false);
    expect(isSitesPath('/proxy/api/auth/get-session')).toBe(false);
    expect(isSitesPath('/hls/asset/master.m3u8')).toBe(false);
    expect(isSitesPath('/lms')).toBe(false);
  });

  it('routes the catalogue and one course to apps/sites', () => {
    expect(isSitesPath('/courses')).toBe(true);
    expect(isSitesPath('/courses/')).toBe(true);
    expect(isSitesPath('/course/intro')).toBe(true);
    expect(isSitesPath('/Course/intro/')).toBe(true);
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
      expect(isSitesPath(pathname)).toBe(false);
    }
  });

  it('routes the site-only prefixes to apps/sites', () => {
    expect(isSitesPath('/_site/immutable/entry.js')).toBe(true);
    expect(isSitesPath('/_site-preview/abc')).toBe(true);
    expect(isSitesPath('/_site-embed/p/b')).toBe(true);
    expect(isSitesOnlyPath('/_site-previewx')).toBe(false);
  });

  it('sends the home page to apps/sites', () => {
    expect(isSitesPath('/')).toBe(true);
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
