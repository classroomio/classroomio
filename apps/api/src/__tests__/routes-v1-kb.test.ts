import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/middlewares/rate-limiter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/middlewares/rate-limiter')>()),
  createRateLimiter: () => async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/utils/kb-ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/utils/kb-ai')>()),
  isKbAiEnabled: () => true
}));

vi.mock('@api/services/v1/kb', () => ({
  askPublicApiKbService: vi.fn(),
  createPublicApiKbPageService: vi.fn(),
  createPublicApiKbSpaceService: vi.fn(),
  deletePublicApiKbPageService: vi.fn(),
  citePublicApiKbPageInLessonService: vi.fn(),
  confirmPublicApiKbPageLessonsService: vi.fn(),
  createPublicApiLessonFromKbPageService: vi.fn(),
  listPublicApiKbPageLessonsService: vi.fn(),
  listPublicApiLessonKbCitationsService: vi.fn(),
  markPublicApiLessonKbCitationReviewedService: vi.fn(),
  removePublicApiLessonKbCitationService: vi.fn(),
  updatePublicApiLessonKbCitationService: vi.fn(),
  detachPublicApiKbPageService: vi.fn(),
  disconnectPublicApiKbSourceService: vi.fn(),
  getPublicApiKbSourceService: vi.fn(),
  listPublicApiKbSourcesService: vi.fn(),
  syncPublicApiKbSourceService: vi.fn(),
  getPublicApiKbPageService: vi.fn(),
  getPublicApiKbSiteSettingsService: vi.fn(),
  getPublicApiKbSpaceService: vi.fn(),
  listPublicApiKbPagesService: vi.fn(),
  listPublicApiKbSpacesService: vi.fn(),
  publishPublicApiKbPageService: vi.fn(),
  removePublicApiKbPageVerificationService: vi.fn(),
  reorderPublicApiKbSpacesService: vi.fn(),
  restorePublicApiKbPageService: vi.fn(),
  searchPublicApiKbPagesService: vi.fn(),
  unpublishPublicApiKbPageService: vi.fn(),
  updatePublicApiKbPageOwnerService: vi.fn(),
  updatePublicApiKbPageService: vi.fn(),
  updatePublicApiKbSiteSettingsService: vi.fn(),
  updatePublicApiKbSpaceService: vi.fn(),
  verifyPublicApiKbPageService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(),
  completeMcpAutomationUsage: vi.fn(),
  releaseMcpAutomationUsage: vi.fn()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope))
}));

import type { TOrganizationApiKey } from '@cio/db/types';
import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import * as kbServices from '@api/services/v1/kb';
import {
  completeMcpAutomationUsage,
  releaseMcpAutomationUsage,
  reserveMcpAutomationUsage
} from '@api/services/organization/automation-usage';
import { getPublicApiRouteScope, publicApiScopesMiddleware } from '@api/middlewares/public-api-scopes';
import { resolveMcpToolNameForRequest, v1AutomationUsageMiddleware } from '@api/middlewares/v1-automation-usage';
import { MCP_TOOL_SCOPES } from '@api/services/mcp/tool-scopes';
import { v1KbRouter } from '@api/routes/v1/kb';
import { v1CourseLessonKbCitationsRouter } from '@api/routes/v1/courses/lesson-kb-citations';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const SPACE_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const SOURCE_ID = '44444444-4444-4444-8444-444444444444';

function buildApp(scopes: string[], type: 'api' | 'mcp' = 'api') {
  const apiKey = { id: 'api-key', organizationId: 'org-1', type, scopes } as unknown as TOrganizationApiKey;
  const v1 = new Hono()
    .use('*', async (c, next) => {
      c.set('orgId', 'org-1');
      c.set('actorId', 'actor-1');
      c.set('automationKey', apiKey);
      await next();
    })
    .use('*', publicApiScopesMiddleware)
    .use('*', v1AutomationUsageMiddleware)
    .route('/kb', v1KbRouter)
    .route('/courses/:courseId/lessons/:lessonId/kb-citations', v1CourseLessonKbCitationsRouter);

  return new Hono().route('/public-api/v1', v1);
}

const send = (app: ReturnType<typeof buildApp>, method: string, path: string, body?: unknown) =>
  app.request(`/public-api/v1/kb${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

const READ_ROUTES: Array<[string, string]> = [
  ['GET', '/spaces'],
  ['GET', `/spaces/${SPACE_ID}`],
  ['GET', '/pages'],
  ['GET', `/pages/${PAGE_ID}`],
  ['GET', '/search?q=refund'],
  ['GET', '/site-settings'],
  ['GET', '/sources'],
  ['GET', `/sources/${SOURCE_ID}`],
  ['GET', `/pages/${PAGE_ID}/lessons`]
];

const WRITE_ROUTES: Array<[string, string, unknown]> = [
  ['POST', '/spaces', { name: 'Support' }],
  ['PATCH', `/spaces/${SPACE_ID}`, { name: 'Support' }],
  ['PUT', '/spaces/order', { spaceIds: [SPACE_ID] }],
  ['POST', '/pages', { title: 'Refunds' }],
  ['PATCH', `/pages/${PAGE_ID}`, { title: 'Refunds' }],
  ['DELETE', `/pages/${PAGE_ID}`, undefined],
  ['POST', `/pages/${PAGE_ID}/restore`, undefined],
  ['POST', `/pages/${PAGE_ID}/publish`, undefined],
  ['POST', `/pages/${PAGE_ID}/unpublish`, undefined],
  ['PUT', `/pages/${PAGE_ID}/verification`, { duration: '90d' }],
  ['DELETE', `/pages/${PAGE_ID}/verification`, undefined],
  ['PUT', `/pages/${PAGE_ID}/owner`, { ownerId: OWNER_ID }],
  ['PATCH', '/site-settings', { layout: 'docs' }],
  ['DELETE', `/pages/${PAGE_ID}/source`, undefined],
  ['POST', `/sources/${SOURCE_ID}/sync`, undefined],
  ['DELETE', `/sources/${SOURCE_ID}`, undefined],
  ['POST', `/pages/${PAGE_ID}/lessons/confirm`, undefined]
];

describe('v1 Knowledge Base routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(reserveMcpAutomationUsage).mockResolvedValue('usage-1');
    vi.mocked(completeMcpAutomationUsage).mockResolvedValue(undefined);
    vi.mocked(releaseMcpAutomationUsage).mockResolvedValue(undefined);
    for (const service of Object.values(kbServices)) {
      vi.mocked(service as () => Promise<unknown>).mockResolvedValue({ id: PAGE_ID });
    }
    vi.mocked(kbServices.listPublicApiKbPagesService).mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
    } as never);
  });

  describe('scopes', () => {
    it('maps every kb route to kb:read for reads and kb:write for writes', () => {
      for (const [method, path] of READ_ROUTES) {
        expect(getPublicApiRouteScope(method, `/public-api/v1/kb${path.split('?')[0]}`)).toBe('kb:read');
      }
      for (const [method, path] of WRITE_ROUTES) {
        expect(getPublicApiRouteScope(method, `/public-api/v1/kb${path}`)).toBe('kb:write');
      }
    });

    it.each(READ_ROUTES)('lets kb:read reach %s %s', async (method, path) => {
      const response = await send(buildApp(['kb:read']), method, path);

      expect(response.status).toBe(200);
    });

    it.each(WRITE_ROUTES)('refuses %s %s to a kb:read key without calling the service', async (method, path, body) => {
      const response = await send(buildApp(['kb:read']), method, path, body);

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ requiredScope: 'kb:write' });
      for (const service of Object.values(kbServices)) {
        expect(service).not.toHaveBeenCalled();
      }
    });

    it.each(WRITE_ROUTES)('lets kb:write reach %s %s', async (method, path, body) => {
      const response = await send(buildApp(['kb:write']), method, path, body);

      expect([200, 201]).toContain(response.status);
    });

    it('refuses keys holding only other scopes, such as course or organization access', async () => {
      const app = buildApp(['course:read', 'course:write', 'organization:read', 'organization:write']);

      expect((await send(app, 'GET', '/pages')).status).toBe(403);
      expect((await send(app, 'PATCH', '/site-settings', { layout: 'docs' })).status).toBe(403);
      expect(kbServices.listPublicApiKbPagesService).not.toHaveBeenCalled();
    });

    it('opens every kb route to a public_api:* key', async () => {
      expect((await send(buildApp(['public_api:*']), 'GET', '/pages')).status).toBe(200);
      expect((await send(buildApp(['public_api:*']), 'POST', '/spaces', { name: 'Support' })).status).toBe(201);
    });

    it('gives every kb MCP tool exactly the scope its route checks', () => {
      for (const [method, path] of READ_ROUTES) {
        const tool = resolveMcpToolNameForRequest(method, `/public-api/v1/kb${path.split('?')[0]}`);
        expect(tool, `${method} ${path}`).toBeDefined();
        expect([...MCP_TOOL_SCOPES.get(tool!)!]).toEqual(['kb:read']);
      }
      for (const [method, path] of WRITE_ROUTES) {
        const tool = resolveMcpToolNameForRequest(method, `/public-api/v1/kb${path}`);
        expect(tool, `${method} ${path}`).toBeDefined();
        expect([...MCP_TOOL_SCOPES.get(tool!)!]).toEqual(['kb:write']);
      }
    });
  });

  describe('requests', () => {
    const app = () => buildApp(['kb:read', 'kb:write']);

    it('passes the org, the key creator and parsed filters to the list', async () => {
      const response = await send(app(), 'GET', `/pages?spaceId=${SPACE_ID}&status=draft&needsReview=true&limit=5`);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ success: true, data: [], pagination: { total: 0 } });
      expect(kbServices.listPublicApiKbPagesService).toHaveBeenCalledWith('org-1', 'actor-1', {
        page: 1,
        limit: 5,
        spaceId: SPACE_ID,
        status: 'draft',
        needsReview: true
      });
    });

    it('takes no organization or owner id from the body', async () => {
      await send(app(), 'POST', '/pages', { title: 'Refunds', organizationId: 'other-org', ownerId: OWNER_ID });

      expect(kbServices.createPublicApiKbPageService).toHaveBeenCalledWith('org-1', 'actor-1', { title: 'Refunds' });
    });

    it.each([
      ['GET', '/pages?status=archived', undefined],
      ['GET', '/pages?limit=101', undefined],
      ['GET', '/pages/not-a-uuid', undefined],
      ['GET', '/search', undefined],
      ['GET', '/search?q=a&limit=51', undefined],
      ['POST', '/pages', { title: '' }],
      ['POST', '/pages', { title: 'A', spaceId: SPACE_ID, parentId: PAGE_ID }],
      ['PATCH', `/pages/${PAGE_ID}`, {}],
      ['PATCH', `/pages/${PAGE_ID}`, { spaceId: SPACE_ID, parentId: PAGE_ID }],
      ['PUT', `/pages/${PAGE_ID}/verification`, { duration: '7d' }],
      ['PUT', `/pages/${PAGE_ID}/owner`, { ownerId: 'someone' }],
      ['POST', '/spaces', { name: 'A', visibility: 'everyone' }],
      ['PATCH', `/spaces/${SPACE_ID}`, {}],
      ['PATCH', '/site-settings', {}],
      ['PATCH', '/site-settings', { accent: 'red' }],
      ['PATCH', '/site-settings', { home: { supportUrl: 'javascript:alert(1)' } }]
    ])('returns 400 for %s %s with a bad request', async (method, path, body) => {
      expect((await send(app(), method, path, body)).status).toBe(400);
    });

    it('maps service errors to their status and code', async () => {
      vi.mocked(kbServices.updatePublicApiKbPageService).mockRejectedValue(
        new AppError('This page holds blocks other than text', ErrorCodes.KB_PAGE_HAS_RICH_BLOCKS, 409, 'content')
      );

      const response = await send(app(), 'PATCH', `/pages/${PAGE_ID}`, { content: '<p>x</p>' });

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ success: false, code: ErrorCodes.KB_PAGE_HAS_RICH_BLOCKS });
    });

    it('meters an MCP key call under the matching tool', async () => {
      await send(buildApp(['kb:read'], 'mcp'), 'GET', '/search?q=refund');

      expect(reserveMcpAutomationUsage).toHaveBeenCalledWith(expect.anything(), 'read', 'pending GET');
      expect(JSON.stringify(vi.mocked(completeMcpAutomationUsage).mock.calls[0])).toContain('search_knowledge');
    });

    it.each([
      ['GET', '/sources', 'list_kb_sources'],
      ['GET', `/sources/${SOURCE_ID}`, 'get_kb_source'],
      ['POST', `/sources/${SOURCE_ID}/sync`, 'sync_kb_source'],
      ['DELETE', `/sources/${SOURCE_ID}`, 'disconnect_kb_source'],
      ['DELETE', `/pages/${PAGE_ID}/source`, 'detach_kb_page']
    ])('meters MCP %s %s as %s', async (method, path, toolName) => {
      await send(buildApp(['kb:read', 'kb:write'], 'mcp'), method, path);

      expect(JSON.stringify(vi.mocked(completeMcpAutomationUsage).mock.calls[0])).toContain(toolName);
    });
  });

  describe('citations across course and kb scopes', () => {
    const COURSE_ID = '55555555-5555-4555-8555-555555555555';
    const LESSON_ID = '66666666-6666-4666-8666-666666666666';
    const CITATION_ID = '77777777-7777-4777-8777-777777777777';
    const lessonPath = `/public-api/v1/courses/${COURSE_ID}/lessons/${LESSON_ID}/kb-citations`;
    const sendLesson = (scopes: string[], method: string, path: string, body?: unknown) =>
      buildApp(scopes).request(`${lessonPath}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    const lessonBody = { courseId: COURSE_ID, title: 'Lockout' };

    it('needs course:write as well as kb:write to create a lesson from a page', async () => {
      const kbOnly = await send(buildApp(['kb:write']), 'POST', `/pages/${PAGE_ID}/lessons`, lessonBody);
      const both = await send(buildApp(['kb:write', 'course:write']), 'POST', `/pages/${PAGE_ID}/lessons`, lessonBody);
      const courseOnly = await send(buildApp(['course:write']), 'POST', `/pages/${PAGE_ID}/lessons`, lessonBody);

      expect(kbOnly.status).toBe(403);
      expect(await kbOnly.json()).toMatchObject({ requiredScope: 'course:write' });
      expect(courseOnly.status).toBe(403);
      expect(both.status).toBe(201);
      expect(kbServices.createPublicApiLessonFromKbPageService).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['GET', '', undefined, ['course:read', 'kb:read'], 200],
      ['POST', '', { pageId: PAGE_ID }, ['course:write', 'kb:read'], 201],
      ['PATCH', `/${CITATION_ID}`, { isRequired: true }, ['course:write', 'kb:read'], 200],
      ['DELETE', `/${CITATION_ID}`, undefined, ['course:write', 'kb:read'], 200],
      ['POST', `/${CITATION_ID}/reviewed`, undefined, ['course:write', 'kb:read'], 200]
    ])('needs the course scope and kb:read for %s kb-citations%s', async (method, path, body, scopes, status) => {
      expect((await sendLesson(scopes, method, path, body)).status).toBe(status);
      expect((await sendLesson([scopes[0]], method, path, body)).status).toBe(403);
      expect((await sendLesson(['kb:read', 'kb:write'], method, path, body)).status).toBe(403);
      expect((await sendLesson(['public_api:*'], method, path, body)).status).toBe(status);
    });

    it('refuses a citation update with no fields, before calling the service', async () => {
      const response = await sendLesson(['course:write', 'kb:read'], 'PATCH', `/${CITATION_ID}`, {});

      expect(response.status).toBe(400);
      expect(kbServices.updatePublicApiLessonKbCitationService).not.toHaveBeenCalled();
    });

    it('lists the scopes of each citation MCP tool and meters it', async () => {
      expect([...MCP_TOOL_SCOPES.get('create_lesson_from_kb_page')!].sort()).toEqual(['course:write', 'kb:write']);
      expect([...MCP_TOOL_SCOPES.get('cite_kb_page_in_lesson')!].sort()).toEqual(['course:write', 'kb:read']);
      expect([...MCP_TOOL_SCOPES.get('update_lesson_kb_citation')!].sort()).toEqual(['course:write', 'kb:read']);
      expect([...MCP_TOOL_SCOPES.get('list_kb_page_lessons')!]).toEqual(['kb:read']);
      expect(resolveMcpToolNameForRequest('PATCH', `${lessonPath}/${CITATION_ID}`)).toBe('update_lesson_kb_citation');
      expect(resolveMcpToolNameForRequest('DELETE', `${lessonPath}/${CITATION_ID}`)).toBe('uncite_kb_page_in_lesson');
      expect(resolveMcpToolNameForRequest('POST', `${lessonPath}/${CITATION_ID}/reviewed`)).toBe(
        'mark_lesson_kb_citation_reviewed'
      );
    });
  });

  describe('ask', () => {
    it('lets a kb:read key ask, passing the org, the key creator and the question', async () => {
      const response = await send(buildApp(['kb:read']), 'POST', '/ask', { question: 'How do refunds work?' });

      expect(response.status).toBe(200);
      expect(getPublicApiRouteScope('POST', '/public-api/v1/kb/ask')).toBe('kb:read');
      expect(kbServices.askPublicApiKbService).toHaveBeenCalledWith('org-1', 'actor-1', {
        question: 'How do refunds work?'
      });
    });

    it('refuses keys without kb:read and questions that are too short or too long', async () => {
      expect((await send(buildApp(['course:read']), 'POST', '/ask', { question: 'Refunds?' })).status).toBe(403);
      expect((await send(buildApp(['kb:read']), 'POST', '/ask', { question: 'x' })).status).toBe(400);
      expect((await send(buildApp(['kb:read']), 'POST', '/ask', { question: 'x'.repeat(301) })).status).toBe(400);
      expect(kbServices.askPublicApiKbService).not.toHaveBeenCalled();
    });

    it('meters an MCP ask as the write-billed tool ask_knowledge, since it calls a paid model', async () => {
      await send(buildApp(['kb:read'], 'mcp'), 'POST', '/ask', { question: 'How do refunds work?' });

      expect([...MCP_TOOL_SCOPES.get('ask_knowledge')!]).toEqual(['kb:read']);
      expect(reserveMcpAutomationUsage).toHaveBeenCalledWith(expect.anything(), 'write', 'pending POST');
      expect(JSON.stringify(vi.mocked(completeMcpAutomationUsage).mock.calls[0])).toContain('ask_knowledge');
    });
  });
});
