import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  complete: vi.fn(),
  release: vi.fn(),
  pages: {
    listPublicApiSitePagesService: vi.fn(),
    getPublicApiSitePageService: vi.fn(),
    createPublicApiSitePageService: vi.fn(),
    updatePublicApiSitePageService: vi.fn()
  },
  chrome: { getPublicApiSiteChromeService: vi.fn(), setPublicApiSiteChromeService: vi.fn() },
  checks: { getPublicApiSiteChecksService: vi.fn() },
  blocks: {
    insertPublicApiSiteBlocksService: vi.fn(),
    updatePublicApiSiteBlockService: vi.fn(),
    removePublicApiSiteBlockService: vi.fn()
  },
  theme: { setPublicApiSiteThemeService: vi.fn() }
}));

vi.mock('@hono/node-server/conninfo', () => ({
  getConnInfo: () => ({ remote: { address: '127.0.0.1' } })
}));

vi.mock('@api/middlewares/rate-limiter', () => ({
  createAuthenticationFailureRateLimiter: () => async (_c: Context, next: Next) => next(),
  createRateLimiter: () => async (_c: Context, next: Next) => next()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticate,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn().mockResolvedValue('reservation-id'),
  completeMcpAutomationUsage: mocks.complete,
  releaseMcpAutomationUsage: mocks.release
}));

vi.mock('@api/services/v1/site/pages', () => mocks.pages);
vi.mock('@api/services/v1/site/blocks', () => mocks.blocks);
vi.mock('@api/services/v1/site/theme', () => mocks.theme);
vi.mock('@api/services/v1/site/chrome', () => mocks.chrome);
vi.mock('@api/services/v1/site/checks', () => mocks.checks);

import { AppError, ErrorCodes } from '@api/utils/errors';
import { v1Router } from '@api/routes/v1';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const BLOCK_ID = 'hero-1';
const COURSE_ID = '22222222-2222-4222-8222-222222222222';
const SITE_SCOPES = ['site:read', 'site:write'];

const saved = { pageId: PAGE_ID, draftVersion: 4, updatedAt: '2026-11-19T10:00:00Z' };
const headingBlock = { type: 'heading', props: { title: 'Welcome' } };

const app = new Hono().route('/public-api/v1', v1Router);

const request = (method: string, path: string, body?: unknown) =>
  app.request(`/public-api/v1${path}`, {
    method,
    headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

const useKey = (type: 'mcp' | 'api', scopes: string[]) =>
  mocks.authenticate.mockResolvedValue({
    id: 'key-id',
    organizationId: 'org-id',
    createdByProfileId: 'actor-id',
    type,
    scopes
  });

const ROUTES = [
  ['GET', '/site/pages', undefined, 'list_site_pages', 0, 'read'],
  ['POST', '/site/pages', { title: 'About', slug: 'about' }, 'create_site_page', 1, 'write'],
  ['GET', `/site/pages/${PAGE_ID}`, undefined, 'get_site_page', 0, 'read'],
  ['POST', `/site/pages/${PAGE_ID}/blocks`, { blocks: [headingBlock] }, 'insert_site_blocks', 1, 'write'],
  ['PATCH', `/site/pages/${PAGE_ID}/blocks/${BLOCK_ID}`, { props: { title: 'New' } }, 'update_site_block', 1, 'write'],
  ['DELETE', `/site/pages/${PAGE_ID}/blocks/${BLOCK_ID}`, undefined, 'remove_site_block', 1, 'write'],
  ['PUT', '/site/theme', { preset: 'minimal' }, 'set_site_theme', 1, 'write'],
  ['PATCH', `/site/pages/${PAGE_ID}`, { title: 'About us' }, 'update_site_page', 1, 'write'],
  ['GET', '/site/chrome', undefined, 'get_site_chrome', 0, 'read'],
  ['PUT', '/site/chrome', { header: { sticky: false } }, 'set_site_chrome', 1, 'write'],
  ['GET', '/site/checks', undefined, 'get_site_checks', 0, 'read']
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.complete.mockResolvedValue(undefined);
  mocks.release.mockResolvedValue(undefined);
  mocks.pages.listPublicApiSitePagesService.mockResolvedValue({
    theme: { preset: 'minimal', overrides: {} },
    pages: []
  });
  mocks.pages.getPublicApiSitePageService.mockResolvedValue({ id: PAGE_ID });
  mocks.pages.createPublicApiSitePageService.mockResolvedValue({ id: PAGE_ID });
  mocks.blocks.insertPublicApiSiteBlocksService.mockResolvedValue({ ...saved, blockIds: ['b1'] });
  mocks.blocks.updatePublicApiSiteBlockService.mockResolvedValue(saved);
  mocks.blocks.removePublicApiSiteBlockService.mockResolvedValue(saved);
  mocks.theme.setPublicApiSiteThemeService.mockResolvedValue({ theme: { preset: 'minimal', overrides: {} } });
  mocks.pages.updatePublicApiSitePageService.mockResolvedValue({ id: PAGE_ID });
  mocks.chrome.getPublicApiSiteChromeService.mockResolvedValue({ chrome: {} });
  mocks.chrome.setPublicApiSiteChromeService.mockResolvedValue({ chrome: {} });
  mocks.checks.getPublicApiSiteChecksService.mockResolvedValue({ errors: [], warnings: [] });
  useKey('mcp', SITE_SCOPES);
});

describe('public API site routes', () => {
  it.each(ROUTES)('%s %s meters %s as %i credits', async (method, path, body, toolName, credits) => {
    const response = await request(method, path, body);

    expect(response.status).toBe(method === 'POST' && path === '/site/pages' ? 201 : 200);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', toolName, credits);
  });

  it('passes the organization, the key creator and the parsed body to the services', async () => {
    await request('POST', `/site/pages/${PAGE_ID}/blocks`, {
      blocks: [{ type: 'course-grid', props: {}, courseIds: [COURSE_ID] }],
      position: { kind: 'section', index: 0 }
    });
    await request('PATCH', `/site/pages/${PAGE_ID}/blocks/${BLOCK_ID}`, { props: { title: null } });
    await request('DELETE', `/site/pages/${PAGE_ID}/blocks/${BLOCK_ID}`);

    expect(mocks.blocks.insertPublicApiSiteBlocksService).toHaveBeenCalledWith('org-id', 'actor-id', PAGE_ID, {
      blocks: [{ type: 'course-grid', props: {}, courseIds: [COURSE_ID] }],
      position: { kind: 'section', index: 0 }
    });
    expect(mocks.blocks.updatePublicApiSiteBlockService).toHaveBeenCalledWith('org-id', 'actor-id', PAGE_ID, BLOCK_ID, {
      props: { title: null }
    });
    expect(mocks.blocks.removePublicApiSiteBlockService).toHaveBeenCalledWith('org-id', 'actor-id', PAGE_ID, BLOCK_ID);
  });

  it('defaults the position to a new section at the end', async () => {
    await request('POST', `/site/pages/${PAGE_ID}/blocks`, { blocks: [headingBlock] });

    expect(mocks.blocks.insertPublicApiSiteBlocksService.mock.calls[0]![3]).toMatchObject({
      position: { kind: 'section' }
    });
  });

  it('returns pages, the chrome and the checks uncached', async () => {
    for (const path of [`/site/pages/${PAGE_ID}`, '/site/chrome', '/site/checks']) {
      expect((await request('GET', path)).headers.get('Cache-Control'), path).toBe('private, no-store');
    }
  });

  it('passes the page settings and the parsed chrome to the services', async () => {
    await request('PATCH', `/site/pages/${PAGE_ID}`, { slug: 'about-us', createRedirect: true, kind: 'HOME' });
    await request('PUT', '/site/chrome', { header: { sticky: false } });

    expect(mocks.pages.updatePublicApiSitePageService).toHaveBeenCalledWith('org-id', 'actor-id', PAGE_ID, {
      slug: 'about-us',
      createRedirect: true
    });
    expect(mocks.chrome.setPublicApiSiteChromeService.mock.calls[0]![2]).toMatchObject({
      header: { sticky: false, items: [] },
      footer: { columns: [] }
    });
  });

  it('exposes no publish route', async () => {
    for (const path of ['/site/publish', `/site/pages/${PAGE_ID}/publish`]) {
      expect((await request('POST', path)).status).toBe(404);
    }
  });
});

describe('public API site scopes', () => {
  it('lets site:read read but not write', async () => {
    useKey('mcp', ['site:read']);

    for (const [method, path, body, , , kind] of ROUTES) {
      const response = await request(method, path, body);

      expect(response.status, `${method} ${path}`).toBe(kind === 'read' ? 200 : 403);
    }
  });

  it('lets site:write alone write but not read, since each scope opens only its own routes', async () => {
    useKey('mcp', ['site:write']);

    for (const [method, path, body, , , kind] of ROUTES) {
      const response = await request(method, path, body);

      expect(response.status, `${method} ${path}`).toBe(
        kind === 'write' ? (method === 'POST' && path === '/site/pages' ? 201 : 200) : 403
      );
    }
  });

  it('keeps every site route out of reach of keys with other scopes', async () => {
    useKey('mcp', ['organization:read', 'organization:write', 'course:read', 'course:write', 'media:write']);

    for (const [method, path, body] of ROUTES) {
      expect((await request(method, path, body)).status, `${method} ${path}`).toBe(403);
    }

    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('opens every site route to a public_api:* key without metering it', async () => {
    useKey('api', ['public_api:*']);

    for (const [method, path, body] of ROUTES) {
      expect((await request(method, path, body)).status, `${method} ${path}`).toBeLessThan(300);
    }

    expect(mocks.complete).not.toHaveBeenCalled();
  });
});

describe('public API site validation and errors', () => {
  it.each([
    ['an unknown block type', { blocks: [{ type: 'script', props: {} }] }],
    ['no blocks', { blocks: [] }],
    ['more than 20 blocks', { blocks: Array.from({ length: 21 }, () => headingBlock) }],
    ['an unknown position kind', { blocks: [headingBlock], position: { kind: 'footer' } }],
    ['a negative index', { blocks: [headingBlock], position: { kind: 'section', index: -1 } }],
    ['a non-uuid course id', { blocks: [{ type: 'course-grid', courseIds: ['not-a-uuid'] }] }]
  ])('refuses an insert with %s', async (_label, body) => {
    expect((await request('POST', `/site/pages/${PAGE_ID}/blocks`, body)).status).toBe(400);
    expect(mocks.blocks.insertPublicApiSiteBlocksService).not.toHaveBeenCalled();
  });

  it('refuses an empty block update and a malformed page id', async () => {
    expect((await request('PATCH', `/site/pages/${PAGE_ID}/blocks/${BLOCK_ID}`, {})).status).toBe(400);
    expect((await request('GET', '/site/pages/not-a-uuid')).status).toBe(400);
    expect(mocks.blocks.updatePublicApiSiteBlockService).not.toHaveBeenCalled();
  });

  it('drops fields the public API does not accept when creating a page', async () => {
    await request('POST', '/site/pages', {
      title: 'About',
      slug: 'about',
      access: 'learners',
      source: { kind: 'duplicate', pageId: PAGE_ID }
    });

    expect(mocks.pages.createPublicApiSitePageService.mock.calls[0]![2]).toEqual({ title: 'About', slug: 'about' });
  });

  it.each([{ slug: 'about' }, { title: 'About', slug: 'About Us' }, { title: 'About', slug: '' }])(
    'refuses a page create with %o',
    async (body) => {
      expect((await request('POST', '/site/pages', body)).status).toBe(400);
      expect(mocks.pages.createPublicApiSitePageService).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['no setting', {}],
    ['only createRedirect', { createRedirect: true }],
    ['an invalid slug', { slug: 'About Us' }],
    ['an unknown access', { access: 'members' }],
    ['a canonical URL that is not https', { seo: { canonicalUrl: 'http://example.com' } }]
  ])('refuses a page update with %s', async (_label, body) => {
    expect((await request('PATCH', `/site/pages/${PAGE_ID}`, body)).status).toBe(400);
    expect(mocks.pages.updatePublicApiSitePageService).not.toHaveBeenCalled();
  });

  it('refuses chrome that fails the schema', async () => {
    expect((await request('PUT', '/site/chrome', { header: { items: 'nav' } })).status).toBe(400);
    expect(
      (await request('PUT', '/site/chrome', { floatingContact: { enabled: true, channel: 'phone' } })).status
    ).toBe(400);
    expect(mocks.chrome.setPublicApiSiteChromeService).not.toHaveBeenCalled();
  });

  it('refuses a theme with an unknown preset or override', async () => {
    expect((await request('PUT', '/site/theme', { preset: 'neon' })).status).toBe(400);
    expect(
      (await request('PUT', '/site/theme', { preset: 'custom', overrides: { '--landing-evil': 'x' } })).status
    ).toBe(400);
  });

  it('answers an upgrade-required plan error with 403 and its code', async () => {
    mocks.pages.createPublicApiSitePageService.mockRejectedValue(
      new AppError('Custom pages require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403)
    );

    const response = await request('POST', '/site/pages', { title: 'About', slug: 'about' });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ success: false, code: ErrorCodes.UPGRADE_REQUIRED });
    expect(mocks.release).toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('answers a non-admin key creator with 403', async () => {
    mocks.pages.listPublicApiSitePagesService.mockRejectedValue(
      new AppError('Automation actor must be an organization admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403)
    );

    expect((await request('GET', '/site/pages')).status).toBe(403);
  });

  it('reports the field of an invalid block', async () => {
    mocks.blocks.insertPublicApiSiteBlocksService.mockRejectedValue(
      new AppError('blocks.0.props.buttons.0.link.value: Invalid', ErrorCodes.SITE_DOCUMENT_INVALID, 422, 'blocks.0')
    );

    const response = await request('POST', `/site/pages/${PAGE_ID}/blocks`, { blocks: [headingBlock] });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: ErrorCodes.SITE_DOCUMENT_INVALID, field: 'blocks.0' });
  });
});
