import { describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { ZAPIER_OAUTH_SCOPES } from '@cio/utils/constants/zapier';
import { Hono } from '@api/utils/hono';

import { publicApiScopesMiddleware } from './public-api-scopes';

vi.mock('@api/services/oauth/clients', () => ({
  getConnectedAppKind: (clientId: string) => (clientId === 'zapier-client' ? 'zapier' : 'app')
}));

function buildApp(oauthClientId: string | undefined, scopes: string[] = [...ZAPIER_OAUTH_SCOPES]) {
  const v1Router = new Hono()
    .use('*', async (c: Context, next: Next) => {
      c.set('automationKey', {
        id: 'grant-key',
        organizationId: 'org-1',
        type: 'api',
        scopes,
        oauthConsentId: 'consent-1'
      } as never);
      c.set('oauthClientId', oauthClientId);
      await next();
    })
    .use('*', publicApiScopesMiddleware)
    .get('/me', (c) => c.json({ success: true }))
    .post('/courses/:courseId/lessons', (c) => c.json({ success: true }, 201))
    .post('/courses/:courseId/lessons/:lessonId/blocks', (c) => c.json({ success: true }, 201))
    .delete('/courses/:courseId/lessons/:lessonId', (c) => c.json({ success: true }))
    .delete('/courses/:courseId/lessons/:lessonId/blocks/placements/:placementId', (c) => c.json({ success: true }))
    .post('/courses/:courseId/publish', (c) => c.json({ success: true }))
    .post('/courses/:courseId/clone', (c) => c.json({ success: true }, 201))
    .delete('/courses/:courseId/content', (c) => c.json({ success: true }))
    .patch('/courses/:courseId/settings', (c) => c.json({ success: true }))
    .post('/assets', (c) => c.json({ success: true }, 201))
    .post('/assets/import', (c) => c.json({ success: true }, 202))
    .post('/assets/images', (c) => c.json({ success: true }, 201));

  return new Hono().route('/public-api/v1', v1Router);
}

const COURSE = '00000000-0000-4000-8000-000000000001';
const LESSON = '00000000-0000-4000-8000-000000000002';

describe('publicApiScopesMiddleware for Zapier connections', () => {
  it.each([
    ['GET', '/public-api/v1/me'],
    ['POST', `/public-api/v1/courses/${COURSE}/lessons`],
    ['POST', `/public-api/v1/courses/${COURSE}/lessons/${LESSON}/blocks`],
    ['POST', '/public-api/v1/assets'],
    ['POST', '/public-api/v1/assets/import']
  ])('allows %s %s, which the Zapier app calls', async (method, path) => {
    const response = await buildApp('zapier-client').request(path, { method });

    expect(response.status).toBeLessThan(300);
  });

  it.each([
    ['POST', `/public-api/v1/courses/${COURSE}/publish`],
    ['POST', `/public-api/v1/courses/${COURSE}/clone`],
    ['DELETE', `/public-api/v1/courses/${COURSE}/content`],
    ['PATCH', `/public-api/v1/courses/${COURSE}/settings`],
    ['DELETE', `/public-api/v1/courses/${COURSE}/lessons/${LESSON}`],
    ['DELETE', `/public-api/v1/courses/${COURSE}/lessons/${LESSON}/blocks/placements/${LESSON}`],
    ['POST', '/public-api/v1/assets/images']
  ])('refuses %s %s even though the Zapier scopes cover it', async (method, path) => {
    const response = await buildApp('zapier-client').request(path, { method });
    const body = (await response.json()) as { code: string; error: string };

    expect(response.status).toBe(403);
    expect(body.code).toBe('FORBIDDEN');
    expect(body.error).toContain('ClassroomIO Zapier app');
  });

  it('leaves other OAuth clients to their scopes alone', async () => {
    const response = await buildApp('other-client').request(`/public-api/v1/courses/${COURSE}/publish`, {
      method: 'POST'
    });

    expect(response.status).toBe(200);
  });

  it('still requires the scope on an allowed route', async () => {
    const readOnlyScopes = ZAPIER_OAUTH_SCOPES.filter((scope) => !scope.endsWith(':write'));
    const response = await buildApp('zapier-client', readOnlyScopes).request(
      `/public-api/v1/courses/${COURSE}/lessons`,
      {
        method: 'POST'
      }
    );
    const body = (await response.json()) as { code: string; requiredScope: string };

    expect(response.status).toBe(403);
    expect(body).toMatchObject({ code: 'INSUFFICIENT_SCOPE', requiredScope: 'course:write' });
  });
});
