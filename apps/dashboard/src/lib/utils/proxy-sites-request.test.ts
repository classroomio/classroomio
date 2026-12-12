import { afterEach, describe, expect, it, vi } from 'vitest';

import { proxyRequestToSites, shouldForwardToSites } from './proxy-sites-request';

const originalSitesOrigin = process.env.SITES_ORIGIN;
const originalSelfHosted = process.env.PUBLIC_IS_SELFHOSTED;

afterEach(() => {
  vi.unstubAllGlobals();

  if (originalSelfHosted === undefined) delete process.env.PUBLIC_IS_SELFHOSTED;
  else process.env.PUBLIC_IS_SELFHOSTED = originalSelfHosted;

  if (originalSitesOrigin === undefined) delete process.env.SITES_ORIGIN;
  else process.env.SITES_ORIGIN = originalSitesOrigin;
});

function pageRequest(path: string, init: RequestInit = {}, origin = 'https://learn.acme.com') {
  const request = new Request(`${origin}${path}`, init);

  return { request, url: new URL(request.url) };
}

describe('shouldForwardToSites', () => {
  it('is off without SITES_ORIGIN', () => {
    delete process.env.SITES_ORIGIN;
    const { request, url } = pageRequest('/about');

    expect(shouldForwardToSites(request, url)).toBe(false);
  });

  it('forwards non-reserved GET paths and keeps platform paths and other methods local', () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';

    const about = pageRequest('/about');
    const login = pageRequest('/login');
    const post = pageRequest('/about', { method: 'POST' });

    expect(shouldForwardToSites(about.request, about.url)).toBe(true);
    expect(shouldForwardToSites(login.request, login.url)).toBe(false);
    expect(shouldForwardToSites(post.request, post.url)).toBe(false);
  });

  it('forwards the catalogue and one course page for any visitor and keeps deeper course paths local', () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';

    for (const pathname of ['/courses', '/course/intro']) {
      const anonymous = pageRequest(pathname);
      const signedIn = pageRequest(pathname, { headers: { cookie: 'classroomio.session_token=abc' } });

      expect(shouldForwardToSites(anonymous.request, anonymous.url)).toBe(true);
      expect(shouldForwardToSites(signedIn.request, signedIn.url)).toBe(true);
    }

    for (const pathname of ['/course', '/course/intro/enroll', '/course/intro/lesson/welcome']) {
      const nested = pageRequest(pathname);

      expect(shouldForwardToSites(nested.request, nested.url)).toBe(false);
    }
  });

  it('leaves worker-fronted tenant hosts to the tenant router', () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';
    delete process.env.PUBLIC_IS_SELFHOSTED;

    const tenant = pageRequest('/about', {}, 'https://acme.myclassroomio.com');

    expect(shouldForwardToSites(tenant.request, tenant.url)).toBe(false);
  });

  it('routes local development and self-hosted installs', () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';

    const local = pageRequest('/about', {}, 'http://localhost:5173');
    expect(shouldForwardToSites(local.request, local.url)).toBe(true);

    process.env.PUBLIC_IS_SELFHOSTED = 'true';
    const selfHosted = pageRequest('/about', {}, 'https://learn.example.org');
    expect(shouldForwardToSites(selfHosted.request, selfHosted.url)).toBe(true);
  });

  it('forwards the home page for signed-in and anonymous visitors alike', () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';

    const anonymous = pageRequest('/');
    const signedIn = pageRequest('/', { headers: { cookie: 'classroomio.session_token=abc' } });

    expect(shouldForwardToSites(anonymous.request, anonymous.url)).toBe(true);
    expect(shouldForwardToSites(signedIn.request, signedIn.url)).toBe(true);
  });
});

describe('proxyRequestToSites', () => {
  it('forwards the original host and returns the sites response', async () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('<p>hi</p>', { headers: { link: '</a.js>; rel=preload' } }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await proxyRequestToSites(pageRequest('/about?x=1').request);

    const [upstreamUrl, init] = fetchMock.mock.calls[0];
    expect(String(upstreamUrl)).toBe('http://sites.internal/about?x=1');
    expect(new Headers(init.headers).get('x-forwarded-host')).toBe('learn.acme.com');
    expect(await response?.text()).toBe('<p>hi</p>');
    expect(response?.headers.has('link')).toBe(false);
  });

  it('resolves to null on the no-site fallback 404', async () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('', { status: 404, headers: { 'x-cio-site-fallback': '1' } }))
    );

    expect(await proxyRequestToSites(pageRequest('/about').request)).toBeNull();
  });

  it('resolves to null when the sites service is unreachable', async () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    expect(await proxyRequestToSites(pageRequest('/about').request)).toBeNull();
  });

  it('keeps a 404 from the site itself', async () => {
    process.env.SITES_ORIGIN = 'http://sites.internal';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('missing', { status: 404 })));

    const response = await proxyRequestToSites(pageRequest('/about').request);

    expect(response?.status).toBe(404);
  });
});
