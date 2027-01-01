import { describe, expect, it } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

import { getPublicApiRouteScope, publicApiScopesMiddleware } from './public-api-scopes';

const COHORT_SCOPES = ['cohort:read', 'cohort:write'];
const MEDIA_SCOPES = ['media:write'];

function buildApp(scopes: string[], oauthConsentId: string | null = null) {
  const v1Router = new Hono()
    .use('*', async (c: Context, next: Next) => {
      c.set('automationKey', {
        id: 'key-id',
        organizationId: 'org-id',
        type: 'mcp',
        scopes,
        oauthConsentId
      } as never);
      await next();
    })
    .use('*', publicApiScopesMiddleware)
    .get('/cohorts', (c) => c.json({ success: true }))
    .post('/cohorts/:cohortId/invite', (c) => c.json({ success: true }, 201))
    .get('/learning-paths', (c) => c.json({ success: true }))
    .post('/learning-paths', (c) => c.json({ success: true }, 201))
    .patch('/learning-paths/:pathId', (c) => c.json({ success: true }))
    .get('/learning-paths/:pathId/members', (c) => c.json({ success: true }))
    .post('/learning-paths/:pathId/members', (c) => c.json({ success: true }, 201))
    .get('/learning-paths/:pathId/analytics', (c) => c.json({ success: true }))
    .get('/courses', (c) => c.json({ success: true }))
    .post('/courses', (c) => c.json({ success: true }, 201))
    .put('/courses/:courseId', (c) => c.json({ success: true }))
    .delete('/courses/:courseId', (c) => c.json({ success: true }))
    .get('/audience', (c) => c.json({ success: true }))
    .get('/analytics/academy', (c) => c.json({ success: true }))
    .post('/analytics/academy', (c) => c.json({ success: true }))
    .get('/analytics/academy/catalog', (c) => c.json({ success: true }))
    .post('/analytics/academy/query', (c) => c.json({ success: true }))
    .get('/analytics/academy/students', (c) => c.json({ success: true }))
    .get('/analytics/marketing', (c) => c.json({ success: true }))
    .get('/analytics/marketing/courses/:courseId', (c) => c.json({ success: true }))
    .get('/analytics/compliance', (c) => c.json({ success: true }))
    .get('/analytics/compliance/students', (c) => c.json({ success: true }))
    .get('/organization/overview', (c) => c.json({ success: true }))
    .get('/organization', (c) => c.json({ success: true }))
    .get('/audience/:profileId/analytics', (c) => c.json({ success: true }))
    .get('/audience/:memberId', (c) => c.json({ success: true }))
    .get('/cohorts/:cohortId/analytics', (c) => c.json({ success: true }))
    .get('/cohorts/:cohortId/analytics/students', (c) => c.json({ success: true }))
    .get('/courses/:courseId/analytics', (c) => c.json({ success: true }))
    .get('/courses/:courseId/analytics/students', (c) => c.json({ success: true }))
    .get('/courses/:courseId/students', (c) => c.json({ success: true }))
    .put('/courses/:courseId/members/:memberId/lessons/:lessonId/completion', (c) => c.json({ success: true }))
    .post('/courses/:courseId/members/:memberId/exercises/:exerciseId/submissions', (c) =>
      c.json({ success: true }, 201)
    )
    .put('/courses/:courseId/members/:memberId', (c) => c.json({ success: true }))
    .post('/courses/:courseId/enrollments', (c) => c.json({ success: true }, 201))
    .get('/courses/:courseId', (c) => c.json({ success: true }))
    .get('/courses', (c) => c.json({ success: true }))
    .post('/courses', (c) => c.json({ success: true }, 201))
    .post('/assets', (c) => c.json({ success: true }, 201))
    .post('/assets/images', (c) => c.json({ success: true }, 201))
    .get('/assets', (c) => c.json({ success: true }))
    .get('/assets/:assetId/thumbnails', (c) => c.json({ success: true }))
    .post('/assets/:assetId/thumbnails/regenerate', (c) => c.json({ success: true }, 201))
    .put('/assets/:assetId/thumbnail', (c) => c.json({ success: true }))
    .get('/tags', (c) => c.json({ success: true }))
    .post('/tags', (c) => c.json({ success: true }, 201))
    .get('/enrolled', (c) => c.json({ success: true }))
    .post('/enrolled', (c) => c.json({ success: true }, 201))
    .put('/tags/groups/:groupId', (c) => c.json({ success: true }))
    .put('/courses/:courseId/members/:memberId', (c) => c.json({ success: true }))
    .get('/data/schema', (c) => c.json({ success: true }))
    .post('/data/query', (c) => c.json({ success: true }))
    .post('/data/export', (c) => c.json({ success: true }));

  return new Hono().route('/public-api/v1', v1Router);
}

const DATA_ROUTES = [
  ['GET', '/public-api/v1/data/schema'],
  ['POST', '/public-api/v1/data/query'],
  ['POST', '/public-api/v1/data/export']
] as const;

describe('data query scopes', () => {
  it('refuses public_api:* alone on every data route, naming data:read', async () => {
    const app = buildApp(['public_api:*']);

    for (const [method, path] of DATA_ROUTES) {
      const response = await app.request(path, { method });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ success: false, requiredScope: 'data:read' });
    }
  });

  it('lets data:read reach every data route and nothing else', async () => {
    const app = buildApp(['data:read']);

    for (const [method, path] of DATA_ROUTES) {
      expect((await app.request(path, { method })).status).toBe(200);
    }
    expect((await app.request('/public-api/v1/courses')).status).toBe(403);
    expect((await app.request('/public-api/v1/audience')).status).toBe(403);
  });

  it('lets public_api:* with data:read reach the data routes', async () => {
    const app = buildApp(['public_api:*', 'data:read']);

    for (const [method, path] of DATA_ROUTES) {
      expect((await app.request(path, { method })).status).toBe(200);
    }
  });

  it('does not open the data routes to data:read:pii without data:read, and says data:read is also needed', async () => {
    const app = buildApp(['data:read:pii']);
    const response = await app.request('/public-api/v1/data/query', { method: 'POST' });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      requiredScope: 'data:read',
      error: expect.stringContaining('also need the data:read scope')
    });
  });

  it('maps no scope to a data write method', () => {
    expect(getPublicApiRouteScope('DELETE', '/public-api/v1/data/query')).toBeNull();
    expect(getPublicApiRouteScope('PUT', '/public-api/v1/data/schema')).toBeNull();
  });
});

describe('publicApiScopesMiddleware', () => {
  it('lets a key with the MCP default cohort scopes reach cohort reads and writes', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/cohorts')).status).toBe(200);
    expect((await app.request('/public-api/v1/cohorts/c1/invite', { method: 'POST' })).status).toBe(201);
  });

  it('keeps cohort-scoped keys out of course update/delete and every other public API route', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/courses/c1', { method: 'PUT' })).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'DELETE' })).status).toBe(403);
    expect((await app.request('/public-api/v1/audience')).status).toBe(403);
  });

  it('needs cohort:write for cohort writes', async () => {
    const app = buildApp(['cohort:read']);

    expect((await app.request('/public-api/v1/cohorts')).status).toBe(200);
    expect((await app.request('/public-api/v1/cohorts/c1/invite', { method: 'POST' })).status).toBe(403);
  });

  it('lets learning_path:read reach learning path reads and learning_path:write the writes', async () => {
    const readApp = buildApp(['learning_path:read']);
    const writeApp = buildApp(['learning_path:write']);

    expect((await readApp.request('/public-api/v1/learning-paths')).status).toBe(200);
    expect((await readApp.request('/public-api/v1/learning-paths/p1/members')).status).toBe(200);
    expect((await readApp.request('/public-api/v1/learning-paths', { method: 'POST' })).status).toBe(403);
    expect((await writeApp.request('/public-api/v1/learning-paths/p1', { method: 'PATCH' })).status).toBe(200);
    expect((await writeApp.request('/public-api/v1/learning-paths/p1/members', { method: 'POST' })).status).toBe(201);
    expect((await readApp.request('/public-api/v1/learning-paths/p1/members', { method: 'POST' })).status).toBe(403);
    expect((await writeApp.request('/public-api/v1/courses')).status).toBe(403);
  });

  it('puts learning path analytics behind analytics:read, not learning_path:read', async () => {
    const pathReadApp = buildApp(['learning_path:read']);
    const analyticsApp = buildApp(['analytics:read']);

    expect((await pathReadApp.request('/public-api/v1/learning-paths/p1/analytics')).status).toBe(403);
    expect((await analyticsApp.request('/public-api/v1/learning-paths/p1/analytics')).status).toBe(200);
    expect((await analyticsApp.request('/public-api/v1/learning-paths/p1/members')).status).toBe(403);
  });

  it('lets analytics:read reach only analytics GETs', async () => {
    const app = buildApp(['analytics:read']);
    const reads = [
      '/public-api/v1/analytics/academy',
      '/public-api/v1/analytics/academy/catalog',
      '/public-api/v1/analytics/academy/students',
      '/public-api/v1/analytics/marketing',
      '/public-api/v1/analytics/marketing/courses/c1',
      '/public-api/v1/analytics/compliance',
      '/public-api/v1/analytics/compliance/students',
      '/public-api/v1/courses/c1/analytics',
      '/public-api/v1/courses/c1/analytics/students',
      '/public-api/v1/cohorts/c1/analytics',
      '/public-api/v1/cohorts/c1/analytics/students',
      '/public-api/v1/learning-paths/p1/analytics',
      '/public-api/v1/organization/overview',
      '/public-api/v1/audience/p1/analytics'
    ];

    for (const path of reads) {
      expect((await app.request(path)).status, path).toBe(200);
    }

    expect((await app.request('/public-api/v1/courses/c1/students')).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1')).status).toBe(403);
    expect((await app.request('/public-api/v1/cohorts')).status).toBe(403);
    expect((await app.request('/public-api/v1/organization')).status).toBe(403);
    expect((await app.request('/public-api/v1/audience/7')).status).toBe(403);
  });

  it('maps the cohort analytics, organization overview and audience analytics to analytics:read, not their family scope', async () => {
    const cohortKey = buildApp(COHORT_SCOPES);
    const organizationKey = buildApp(['organization:read']);
    const audienceKey = buildApp(['audience:read']);

    expect((await cohortKey.request('/public-api/v1/cohorts/c1/analytics')).status).toBe(403);
    expect((await cohortKey.request('/public-api/v1/cohorts/c1/analytics/students')).status).toBe(403);
    expect((await organizationKey.request('/public-api/v1/organization/overview')).status).toBe(403);
    expect((await organizationKey.request('/public-api/v1/organization')).status).toBe(200);
    expect((await audienceKey.request('/public-api/v1/audience/p1/analytics')).status).toBe(403);
    expect((await audienceKey.request('/public-api/v1/audience/7')).status).toBe(200);
  });

  it('maps the academy query POST to analytics:read, before the generic analytics rule', async () => {
    const app = buildApp(['analytics:read']);

    expect((await app.request('/public-api/v1/analytics/academy/query', { method: 'POST' })).status).toBe(200);
  });

  it('keeps the academy query POST out of keys without analytics:read', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/analytics/academy/query', { method: 'POST' })).status).toBe(403);
  });

  it('still refuses every analytics POST that is not the academy query', async () => {
    const app = buildApp(['analytics:read']);

    expect((await app.request('/public-api/v1/analytics/academy', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/analytics/academy/catalog', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/analytics/academy/students', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/analytics/marketing', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/analytics/compliance', { method: 'POST' })).status).toBe(403);
  });

  it('keeps cohort-scoped keys out of analytics', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/analytics/academy')).status).toBe(403);
    expect((await app.request('/public-api/v1/analytics/marketing')).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1/analytics')).status).toBe(403);
  });

  it('still lets a public_api:* key (API and Zapier keys) reach every route', async () => {
    const app = buildApp(['public_api:*']);

    expect((await app.request('/public-api/v1/courses/c1', { method: 'PUT' })).status).toBe(200);
    expect((await app.request('/public-api/v1/cohorts/c1/invite', { method: 'POST' })).status).toBe(201);
    expect(
      (await app.request('/public-api/v1/courses/c1/members/m1/lessons/l1/completion', { method: 'PUT' })).status
    ).toBe(200);
  });

  const LESSON_COMPLETION = '/public-api/v1/courses/c1/members/m1/lessons/l1/completion';
  const EXERCISE_SUBMISSIONS = '/public-api/v1/courses/c1/members/m1/exercises/e1/submissions';

  it('lets course:student:write reach only the student routes', async () => {
    const app = buildApp(['course:student:write']);

    expect((await app.request(LESSON_COMPLETION, { method: 'PUT' })).status).toBe(200);
    expect((await app.request(EXERCISE_SUBMISSIONS, { method: 'POST' })).status).toBe(201);
    expect((await app.request('/public-api/v1/courses/c1/members/m1', { method: 'PUT' })).status).toBe(403);
  });

  it.each([['course:member:write'], ['course:submission:write']])(
    'keeps a %s key out of the student routes',
    async (scope) => {
      const app = buildApp([scope]);

      expect((await app.request(LESSON_COMPLETION, { method: 'PUT' })).status).toBe(403);
      expect((await app.request(EXERCISE_SUBMISSIONS, { method: 'POST' })).status).toBe(403);
    }
  );

  it('still lets course:member:write update a member', async () => {
    const app = buildApp(['course:member:write']);

    expect((await app.request('/public-api/v1/courses/c1/members/m1', { method: 'PUT' })).status).toBe(200);
  });

  it('lets course:member:write enroll a student through the enrollments route', async () => {
    const app = buildApp(['course:member:write']);

    expect((await app.request('/public-api/v1/courses/c1/enrollments', { method: 'POST' })).status).toBe(201);
  });

  it('keeps course:read keys out of the enrollments route', async () => {
    const app = buildApp(['course:read']);

    expect((await app.request('/public-api/v1/courses/c1/enrollments', { method: 'POST' })).status).toBe(403);
  });

  it('lets a media:write key create an asset upload', async () => {
    const app = buildApp(MEDIA_SCOPES);

    expect((await app.request('/public-api/v1/assets', { method: 'POST' })).status).toBe(201);
  });

  it('refuses asset reads, because no read route or scope exists on that family yet', async () => {
    const app = buildApp(MEDIA_SCOPES);

    expect((await app.request('/public-api/v1/assets')).status).toBe(403);
  });

  it('keeps a media:write key out of every other public API route', async () => {
    const app = buildApp(MEDIA_SCOPES);

    expect((await app.request('/public-api/v1/cohorts')).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'PUT' })).status).toBe(403);
    expect((await app.request('/public-api/v1/audience')).status).toBe(403);
  });

  it('does not let a cohort-scoped key create an asset upload', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/assets', { method: 'POST' })).status).toBe(403);
  });

  it('lets a media:write key create an image upload', async () => {
    const app = buildApp(MEDIA_SCOPES);

    expect((await app.request('/public-api/v1/assets/images', { method: 'POST' })).status).toBe(201);
  });

  it('does not let a key without media:write create an image upload', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/assets/images', { method: 'POST' })).status).toBe(403);
  });

  it('lets a media:write key read, regenerate and set video thumbnails', async () => {
    const app = buildApp(MEDIA_SCOPES);

    expect((await app.request('/public-api/v1/assets/a1/thumbnails')).status).toBe(200);
    expect((await app.request('/public-api/v1/assets/a1/thumbnails/regenerate', { method: 'POST' })).status).toBe(201);
    expect((await app.request('/public-api/v1/assets/a1/thumbnail', { method: 'PUT' })).status).toBe(200);
  });

  it('keeps a key without media:write out of the video thumbnail routes', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/assets/a1/thumbnails')).status).toBe(403);
    expect((await app.request('/public-api/v1/assets/a1/thumbnails/regenerate', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/assets/a1/thumbnail', { method: 'PUT' })).status).toBe(403);
  });

  it('lets course:read list courses but not create one', async () => {
    const app = buildApp(['course:read']);

    expect((await app.request('/public-api/v1/courses')).status).toBe(200);
    expect((await app.request('/public-api/v1/courses', { method: 'POST' })).status).toBe(403);
  });

  it('keeps a key without course:read out of the course list', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/courses')).status).toBe(403);
  });

  it("lets course:read read the key creator's own enrolled feed, with no write on that path", async () => {
    const app = buildApp(['course:read']);

    expect((await app.request('/public-api/v1/enrolled')).status).toBe(200);
    expect((await app.request('/public-api/v1/enrolled', { method: 'POST' })).status).toBe(403);
    expect(getPublicApiRouteScope('GET', '/public-api/v1/enrolled')).toBe('course:read');
    expect(getPublicApiRouteScope('POST', '/public-api/v1/enrolled')).toBeNull();
  });

  it('keeps a key without course:read out of the enrolled feed', async () => {
    const app = buildApp(COHORT_SCOPES);

    expect((await app.request('/public-api/v1/enrolled')).status).toBe(403);
  });

  it('lets course:read list tags but not write them', async () => {
    const app = buildApp(['course:read']);

    expect((await app.request('/public-api/v1/tags')).status).toBe(200);
    expect((await app.request('/public-api/v1/tags', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'PUT' })).status).toBe(403);
  });

  it('lets course:tag:write write tags and reach course update, but not course read, delete or members', async () => {
    const app = buildApp(['course:tag:write']);

    expect((await app.request('/public-api/v1/tags', { method: 'POST' })).status).toBe(201);
    expect((await app.request('/public-api/v1/tags/groups/g1', { method: 'PUT' })).status).toBe(200);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'PUT' })).status).toBe(200);
    expect((await app.request('/public-api/v1/courses/c1')).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'DELETE' })).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1/members/m1', { method: 'PUT' })).status).toBe(403);
  });

  it('lets a public_api:* key create an asset upload', async () => {
    const app = buildApp(['public_api:*']);

    expect((await app.request('/public-api/v1/assets', { method: 'POST' })).status).toBe(201);
  });

  it('lets course:read reach GET /courses and GET /courses/:courseId without opening writes or student lists', async () => {
    const app = buildApp(['course:read']);

    expect((await app.request('/public-api/v1/courses')).status).toBe(200);
    expect((await app.request('/public-api/v1/courses/c1')).status).toBe(200);
    expect((await app.request('/public-api/v1/courses', { method: 'POST' })).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'PUT' })).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1', { method: 'DELETE' })).status).toBe(403);
    expect((await app.request('/public-api/v1/courses/c1/students')).status).toBe(403);
  });

  it('tells an OAuth connection which permission it was not granted', async () => {
    const app = buildApp(['cohort:read', 'webhook:subscription:write'], 'consent-1');
    const response = await app.request('/public-api/v1/cohorts/c1/invite', { method: 'POST' });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: 'This connection was not granted the cohort:write permission',
      code: 'INSUFFICIENT_SCOPE',
      requiredScope: 'cohort:write'
    });
  });

  it('keeps the automation key error code when a key lacks a scope', async () => {
    const response = await buildApp(['cohort:read']).request('/public-api/v1/cohorts/c1/invite', { method: 'POST' });

    await expect(response.json()).resolves.toMatchObject({ code: 'FORBIDDEN', requiredScope: 'cohort:write' });
  });
});

describe('certificate request scope', () => {
  it('reads certificate requests with the certificate read scope', () => {
    expect(getPublicApiRouteScope('GET', '/public-api/v1/courses/course-1/certificate-requests')).toBe(
      'course:certificate:read'
    );
  });
});

describe('certificate verification scope', () => {
  it('opens verify-by-code to the certificate read scope', () => {
    expect(getPublicApiRouteScope('GET', '/public-api/v1/certificates/verify/7KQM-4XH2')).toBe(
      'course:certificate:read'
    );
  });

  it('maps no scope for a write to the verify path, so only public_api:* reaches it', () => {
    expect(getPublicApiRouteScope('POST', '/public-api/v1/certificates/verify/7KQM-4XH2')).toBeNull();
  });
});

describe('webhook delivery log scopes', () => {
  it('reads deliveries with the organization read scope and redelivers with the organization write scope', () => {
    expect(getPublicApiRouteScope('GET', '/public-api/v1/webhooks/deliveries')).toBe('organization:read');
    expect(getPublicApiRouteScope('GET', '/public-api/v1/webhooks/deliveries/whd_1')).toBe('organization:read');
    expect(getPublicApiRouteScope('POST', '/public-api/v1/webhooks/deliveries/whd_1/redeliver')).toBe(
      'organization:write'
    );
  });

  it('keeps the subscription-only scopes of a connected app out of the delivery log', () => {
    expect(getPublicApiRouteScope('GET', '/public-api/v1/webhooks/samples')).toBe('webhook:subscription:read');
  });
});
