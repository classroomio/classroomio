import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({ authenticate: vi.fn() }));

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

vi.mock('@api/services/v1/organization/landing-page', () => ({
  setPublicApiFeaturedCoursesService: vi.fn(),
  setPublicApiFeaturedLearningPathsService: vi.fn(),
  setPublicApiLandingHelpSiteLinkService: vi.fn(),
  setPublicApiLandingHeroVideoService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(),
  completeMcpAutomationUsage: vi.fn(),
  releaseMcpAutomationUsage: vi.fn()
}));

import {
  setPublicApiFeaturedCoursesService,
  setPublicApiFeaturedLearningPathsService,
  setPublicApiLandingHelpSiteLinkService,
  setPublicApiLandingHeroVideoService
} from '@api/services/v1/organization/landing-page';
import {
  completeMcpAutomationUsage,
  releaseMcpAutomationUsage,
  reserveMcpAutomationUsage
} from '@api/services/organization/automation-usage';
import { v1Router } from '@api/routes/v1';

const PATH = '/organization/landing-page/featured-courses';
const LEARNING_PATHS_PATH = '/organization/landing-page/featured-learning-paths';
const HERO_VIDEO_PATH = '/organization/landing-page/hero-video';
const HELP_SITE_LINK_PATH = '/organization/landing-page/help-site-link';
const ASSET_ID = '55555555-5555-4555-8555-555555555555';
const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_COURSE_ID = '22222222-2222-4222-8222-222222222222';
const LEARNING_PATH_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_LEARNING_PATH_ID = '44444444-4444-4444-8444-444444444444';

const app = new Hono().route('/public-api/v1', v1Router);

const requestAs = (type: 'mcp' | 'api', scopes: string[], payload: unknown, path = PATH) => {
  mocks.authenticate.mockResolvedValue({
    id: `${type}-key`,
    organizationId: 'org-1',
    createdByProfileId: 'actor-1',
    type,
    scopes
  });

  return app.request(`/public-api/v1${path}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
    headers: { Authorization: 'Bearer cio_key', 'content-type': 'application/json' }
  });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reserveMcpAutomationUsage).mockResolvedValue('usage-1');
  vi.mocked(completeMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(releaseMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(setPublicApiFeaturedCoursesService).mockImplementation(async (_orgId, _actorId, payload) => payload);
  vi.mocked(setPublicApiFeaturedLearningPathsService).mockImplementation(async (_orgId, _actorId, payload) => payload);
  vi.mocked(setPublicApiLandingHeroVideoService).mockResolvedValue({ video: null });
  vi.mocked(setPublicApiLandingHelpSiteLinkService).mockImplementation(async (_orgId, _actorId, payload) => ({
    helpSiteLink: payload
  }));
});

describe('PUT /public-api/v1/organization/landing-page/featured-courses', () => {
  it('sets featured courses in order as the key creator', async () => {
    const payload = { courseIds: [OTHER_COURSE_ID, COURSE_ID] };
    const response = await requestAs('api', ['public_api:*'], payload);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: payload });
    expect(setPublicApiFeaturedCoursesService).toHaveBeenCalledWith('org-1', 'actor-1', payload);
  });

  it('accepts an empty list to clear the featured courses', async () => {
    const response = await requestAs('api', ['public_api:*'], { courseIds: [] });

    expect(response.status).toBe(200);
  });

  it.each([
    [
      'more than four ids',
      { courseIds: Array.from({ length: 5 }, (_, i) => `0000000${i}-0000-4000-8000-000000000000`) }
    ],
    ['duplicate ids', { courseIds: [COURSE_ID, COURSE_ID] }],
    ['a non-uuid id', { courseIds: ['nope'] }],
    ['a missing list', {}]
  ])('returns 400 for %s', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], payload);

    expect(response.status).toBe(400);
    expect(setPublicApiFeaturedCoursesService).not.toHaveBeenCalled();
  });
});

describe('MCP keys on the featured courses route', () => {
  it('meters set_featured_courses at 1 credit with organization:write', async () => {
    const response = await requestAs('mcp', ['organization:read', 'organization:write'], { courseIds: [COURSE_ID] });

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'set_featured_courses', 1);
  });

  it.each([
    ['organization:read', ['organization:read']],
    ['course:write', ['course:read', 'course:write']]
  ])('refuses a key with only %s before the handler runs', async (_label, scopes) => {
    const response = await requestAs('mcp', scopes, { courseIds: [COURSE_ID] });

    expect(response.status).toBe(403);
    expect(setPublicApiFeaturedCoursesService).not.toHaveBeenCalled();
  });
});

describe('PUT /public-api/v1/organization/landing-page/featured-learning-paths', () => {
  it('sets featured learning paths in order as the key creator', async () => {
    const payload = { learningPathIds: [OTHER_LEARNING_PATH_ID, LEARNING_PATH_ID] };
    const response = await requestAs('api', ['public_api:*'], payload, LEARNING_PATHS_PATH);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: payload });
    expect(setPublicApiFeaturedLearningPathsService).toHaveBeenCalledWith('org-1', 'actor-1', payload);
  });

  it('accepts an empty list to clear the featured learning paths', async () => {
    const response = await requestAs('api', ['public_api:*'], { learningPathIds: [] }, LEARNING_PATHS_PATH);

    expect(response.status).toBe(200);
  });

  it.each([
    [
      'more than four ids',
      { learningPathIds: Array.from({ length: 5 }, (_, i) => `0000000${i}-0000-4000-8000-000000000000`) }
    ],
    ['duplicate ids', { learningPathIds: [LEARNING_PATH_ID, LEARNING_PATH_ID] }],
    ['a non-uuid id', { learningPathIds: ['nope'] }],
    ['a missing list', {}]
  ])('returns 400 for %s', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], payload, LEARNING_PATHS_PATH);

    expect(response.status).toBe(400);
    expect(setPublicApiFeaturedLearningPathsService).not.toHaveBeenCalled();
  });

  it('meters set_featured_learning_paths at 1 credit for an MCP key with organization:write', async () => {
    const response = await requestAs(
      'mcp',
      ['organization:read', 'organization:write'],
      { learningPathIds: [LEARNING_PATH_ID] },
      LEARNING_PATHS_PATH
    );

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'set_featured_learning_paths', 1);
  });

  it.each([
    ['organization:read', ['organization:read']],
    ['learning_path:write', ['learning_path:read', 'learning_path:write']]
  ])('refuses a key with only %s before the handler runs', async (_label, scopes) => {
    const response = await requestAs('mcp', scopes, { learningPathIds: [LEARNING_PATH_ID] }, LEARNING_PATHS_PATH);

    expect(response.status).toBe(403);
    expect(setPublicApiFeaturedLearningPathsService).not.toHaveBeenCalled();
  });
});

describe('PUT /public-api/v1/organization/landing-page/hero-video', () => {
  it.each([
    ['a video link', { video: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } }],
    ['a library video', { video: { assetId: ASSET_ID } }],
    ['null to remove it', { video: null }]
  ])('passes %s to the service as the key creator', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], payload, HERO_VIDEO_PATH);

    expect(response.status).toBe(200);
    expect(setPublicApiLandingHeroVideoService).toHaveBeenCalledWith('org-1', 'actor-1', payload);
  });

  it.each([
    ['a javascript: link', { video: { url: 'javascript:alert(1)' } }],
    ['a non-uuid asset id', { video: { assetId: 'nope' } }],
    ['both a link and an asset id', { video: { url: 'https://example.com/a.mp4', assetId: ASSET_ID } }],
    ['a stored video shape', { video: { type: 'upload', link: '/hls/x/master.m3u8', assetId: ASSET_ID } }],
    ['a missing video', {}]
  ])('returns 400 for %s', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], payload, HERO_VIDEO_PATH);

    expect(response.status).toBe(400);
    expect(setPublicApiLandingHeroVideoService).not.toHaveBeenCalled();
  });

  it('meters set_landing_page_hero_video at 1 credit for an MCP key with organization:write', async () => {
    const response = await requestAs(
      'mcp',
      ['organization:read', 'organization:write'],
      { video: { assetId: ASSET_ID } },
      HERO_VIDEO_PATH
    );

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'set_landing_page_hero_video', 1);
  });

  it.each([
    ['organization:read', ['organization:read']],
    ['course:write', ['course:read', 'course:write']]
  ])('refuses a key with only %s before the handler runs', async (_label, scopes) => {
    const response = await requestAs('mcp', scopes, { video: null }, HERO_VIDEO_PATH);

    expect(response.status).toBe(403);
    expect(setPublicApiLandingHeroVideoService).not.toHaveBeenCalled();
  });
});

describe('PUT /public-api/v1/organization/landing-page/help-site-link', () => {
  it.each([
    ['hides the link', { enabled: false, label: '' }],
    ['renames the link', { enabled: true, label: 'Support' }]
  ])('%s as the key creator', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], payload, HELP_SITE_LINK_PATH);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { helpSiteLink: payload } });
    expect(setPublicApiLandingHelpSiteLinkService).toHaveBeenCalledWith('org-1', 'actor-1', payload);
  });

  it.each([
    ['a missing enabled flag', { label: 'Support' }],
    ['a missing label', { enabled: true }],
    ['a label over 60 characters', { enabled: true, label: 'x'.repeat(61) }]
  ])('returns 400 for %s', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], payload, HELP_SITE_LINK_PATH);

    expect(response.status).toBe(400);
    expect(setPublicApiLandingHelpSiteLinkService).not.toHaveBeenCalled();
  });

  it('meters set_landing_page_help_site_link at 1 credit for an MCP key with organization:write', async () => {
    const response = await requestAs(
      'mcp',
      ['organization:read', 'organization:write'],
      { enabled: true, label: '' },
      HELP_SITE_LINK_PATH
    );

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'set_landing_page_help_site_link', 1);
  });

  it.each([
    ['organization:read', ['organization:read']],
    ['course:write', ['course:read', 'course:write']]
  ])('refuses a key with only %s before the handler runs', async (_label, scopes) => {
    const response = await requestAs('mcp', scopes, { enabled: false, label: '' }, HELP_SITE_LINK_PATH);

    expect(response.status).toBe(403);
    expect(setPublicApiLandingHelpSiteLinkService).not.toHaveBeenCalled();
  });
});
