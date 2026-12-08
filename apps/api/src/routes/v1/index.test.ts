import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { PUBLIC_API_FAILED_AUTH_MAX_REQUESTS } from '@api/constants/rate-limiter';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  isAllowed: vi.fn(),
  releaseFailure: vi.fn(),
  reserveFailure: vi.fn(),
  touchLastUsed: vi.fn()
}));

vi.mock('@hono/node-server/conninfo', () => ({
  getConnInfo: () => ({ remote: { address: '127.0.0.1' } })
}));

vi.mock('@api/middlewares/rate-limiter', () => ({
  createAuthenticationFailureRateLimiter:
    (options: { keyGenerator: (context: Context) => string }) => async (context: Context, next: Next) => {
      const key = options.keyGenerator(context);
      const reservation = await mocks.reserveFailure(key);

      if (!reservation.allowed) {
        return context.json({ error: 'Too Many Requests' }, 429);
      }

      await next();

      if (context.get('automationKey')) {
        await mocks.releaseFailure(key, reservation.reservationId);
      }
    },
  createRateLimiter:
    (options: { keyGenerator: (context: Context) => string; skip?: (context: Context) => boolean }) =>
    async (context: Context, next: Next) => {
      if (options.skip?.(context)) return next();

      const key = options.keyGenerator(context);
      const result = await mocks.isAllowed(key);

      if (!result.allowed) {
        return context.json({ error: 'Too Many Requests' }, 429);
      }

      await next();
    }
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticate,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: mocks.touchLastUsed
}));

vi.mock('@api/routes/v1/audience', () => ({
  v1AudienceRouter: new Hono().get('/', (c) => c.json({ success: true }))
}));

vi.mock('@api/routes/v1/courses', async () => {
  const { v1CourseEnrollmentsRouter } = await import('@api/routes/v1/courses/enrollments');
  return {
    v1CoursesRouter: new Hono()
      .get('/', (c) => c.json({ success: true }))
      .route('/:courseId/enrollments', v1CourseEnrollmentsRouter)
  };
});

vi.mock('@api/routes/v1/enrolled', () => ({
  v1EnrolledRouter: new Hono().get('/', (c) => c.json({ success: true }))
}));

vi.mock('@api/routes/v1/learning-paths', () => ({
  v1LearningPathsRouter: new Hono().get('/', (c) => c.json({ success: true }))
}));

import { generateSpecs } from 'hono-openapi';
import {
  enrichPublicApiOpenApiSpec,
  OAUTH_API_SCOPES,
  PUBLIC_API_BEARER_SCHEME,
  PUBLIC_API_OAUTH_SCHEME
} from '@cio/utils/openapi/public-api';
import { v1Router } from './index';

const CLIENT_IP = '203.0.113.10';
const FAILED_AUTH_KEY = `public_api_failed_auth:${CLIENT_IP}`;

function requestWithToken(token?: string) {
  const headers = new Headers({ 'cf-connecting-ip': CLIENT_IP });

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return v1Router.request('/courses', { headers });
}

describe('public API rate limiting', () => {
  beforeEach(() => {
    const defaultResetTime = Date.now() + 60_000;

    mocks.authenticate.mockReset();
    mocks.isAllowed.mockReset();
    mocks.releaseFailure.mockReset();
    mocks.reserveFailure.mockReset();
    mocks.touchLastUsed.mockReset();
    mocks.reserveFailure.mockResolvedValue({
      allowed: true,
      remaining: 1000,
      reservationId: 'failure-reservation',
      resetTime: defaultResetTime
    });
    mocks.isAllowed.mockResolvedValue({
      allowed: true,
      remaining: 999,
      reservationId: 'per-key-reservation',
      resetTime: defaultResetTime
    });
  });

  it('reserves failed-authentication capacity for a missing token and blocks it when exhausted', async () => {
    const unauthorizedResponse = await requestWithToken();

    expect(unauthorizedResponse.status).toBe(401);
    expect(mocks.reserveFailure).toHaveBeenCalledWith(FAILED_AUTH_KEY);
    expect(mocks.releaseFailure).not.toHaveBeenCalled();
    expect(mocks.authenticate).not.toHaveBeenCalled();

    const exhaustedLimitResetTime = Date.now() + 60_000;
    mocks.reserveFailure.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      reservationId: 'exhausted-reservation',
      resetTime: exhaustedLimitResetTime
    });

    const limitedResponse = await requestWithToken();

    expect(limitedResponse.status).toBe(429);
    expect(mocks.authenticate).not.toHaveBeenCalled();
    expect(mocks.releaseFailure).not.toHaveBeenCalled();
  });

  it('keeps reservations for invalid tokens and blocks another authentication lookup when exhausted', async () => {
    mocks.authenticate.mockRejectedValue(new Error('Invalid organization API key'));

    const unauthorizedResponse = await requestWithToken('cio_invalid-key');

    expect(unauthorizedResponse.status).toBe(401);
    expect(mocks.authenticate).toHaveBeenCalledOnce();
    expect(mocks.releaseFailure).not.toHaveBeenCalled();

    const exhaustedLimitResetTime = Date.now() + 60_000;
    mocks.reserveFailure.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      reservationId: 'exhausted-reservation',
      resetTime: exhaustedLimitResetTime
    });

    const limitedResponse = await requestWithToken('cio_invalid-key');

    expect(limitedResponse.status).toBe(429);
    expect(mocks.reserveFailure).toHaveBeenCalledTimes(2);
    expect(mocks.reserveFailure).toHaveBeenNthCalledWith(1, FAILED_AUTH_KEY);
    expect(mocks.reserveFailure).toHaveBeenNthCalledWith(2, FAILED_AUTH_KEY);
    expect(mocks.authenticate).toHaveBeenCalledOnce();
    expect(mocks.releaseFailure).not.toHaveBeenCalled();
  });

  it('does not consume the failed-authentication budget for an authenticated out-of-scope key', async () => {
    mocks.authenticate.mockResolvedValue({
      id: 'out-of-scope-key-id',
      organizationId: 'org-id',
      createdByProfileId: 'profile-id',
      scopes: []
    });

    const forbiddenResponse = await requestWithToken('cio_out-of-scope-key');

    expect(forbiddenResponse.status).toBe(403);
    expect(mocks.authenticate).toHaveBeenCalledOnce();
    expect(mocks.touchLastUsed).toHaveBeenCalledOnce();
    expect(mocks.reserveFailure).toHaveBeenCalledWith(FAILED_AUTH_KEY);
    expect(mocks.releaseFailure).toHaveBeenCalledWith(FAILED_AUTH_KEY, 'failure-reservation');
  });

  it('retains the per-key limiter for valid tokens', async () => {
    mocks.authenticate.mockResolvedValue({
      id: 'key-id',
      organizationId: 'org-id',
      createdByProfileId: 'profile-id',
      scopes: ['public_api:*']
    });
    const perKeyResetTime = Date.now() + 60_000;
    mocks.isAllowed.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      reservationId: 'per-key-reservation',
      resetTime: perKeyResetTime
    });

    const response = await requestWithToken('cio_valid-key');

    expect(response.status).toBe(429);
    expect(mocks.reserveFailure).toHaveBeenCalledWith(FAILED_AUTH_KEY);
    expect(mocks.releaseFailure).toHaveBeenCalledWith(FAILED_AUTH_KEY, 'failure-reservation');
    expect(mocks.isAllowed).toHaveBeenCalledOnce();
    expect(mocks.isAllowed).toHaveBeenCalledWith('automation_key:key-id');
    expect(mocks.authenticate).toHaveBeenCalledWith('cio_valid-key');
  });

  it('atomically bounds concurrent invalid-token authentication attempts', async () => {
    let reservedFailures = 0;
    const concurrentResetTime = Date.now() + 60_000;
    mocks.authenticate.mockRejectedValue(new Error('Invalid organization API key'));
    mocks.reserveFailure.mockImplementation(async () => {
      const allowed = reservedFailures < PUBLIC_API_FAILED_AUTH_MAX_REQUESTS;
      reservedFailures += 1;
      const remaining = Math.max(0, PUBLIC_API_FAILED_AUTH_MAX_REQUESTS - reservedFailures);
      const reservationId = `failure-reservation-${reservedFailures}`;

      return {
        allowed,
        remaining,
        reservationId,
        resetTime: concurrentResetTime
      };
    });

    const requests = Array.from({ length: PUBLIC_API_FAILED_AUTH_MAX_REQUESTS + 1 }, () =>
      requestWithToken('cio_invalid-key')
    );
    const responses = await Promise.all(requests);
    const responseStatuses = responses.map((response) => response.status);

    expect(responseStatuses.filter((status) => status === 401)).toHaveLength(PUBLIC_API_FAILED_AUTH_MAX_REQUESTS);
    expect(responseStatuses.filter((status) => status === 429)).toHaveLength(1);
    expect(mocks.authenticate).toHaveBeenCalledTimes(PUBLIC_API_FAILED_AUTH_MAX_REQUESTS);
    expect(mocks.releaseFailure).not.toHaveBeenCalled();
  });
});

describe('v1 OpenAPI specification', () => {
  it('documents automation and enrollment routes with their tags, summaries and OAuth2 security scheme', async () => {
    const app = new Hono().route('/public-api/v1', v1Router);
    const spec = enrichPublicApiOpenApiSpec((await generateSpecs(app)) as never) as {
      paths: Record<string, Record<string, { summary?: string; tags?: string[]; security?: unknown[] }>>;
      tags: Array<{ name: string; description?: string }>;
      components: {
        securitySchemes: Record<string, { type: string; flows?: { authorizationCode: Record<string, unknown> } }>;
      };
      security: unknown[];
    };

    const me = spec.paths['/public-api/v1/me'];
    const subscriptions = spec.paths['/public-api/v1/webhooks/subscriptions'];
    const subscriptionItem = spec.paths['/public-api/v1/webhooks/subscriptions/{subscriptionId}'];
    const samples = spec.paths['/public-api/v1/webhooks/samples'];
    const enrollments = spec.paths['/public-api/v1/courses/{courseId}/enrollments'];

    expect(me.get).toMatchObject({
      summary: 'Get the current connection',
      tags: ['Connection']
    });

    expect(subscriptions.post).toMatchObject({
      summary: 'Create a webhook subscription',
      tags: ['Webhook Subscriptions']
    });

    expect(subscriptionItem.delete).toMatchObject({
      summary: 'Delete a webhook subscription',
      tags: ['Webhook Subscriptions']
    });

    expect(samples.get).toMatchObject({
      summary: 'List sample events',
      tags: ['Webhook Subscriptions']
    });

    expect(enrollments.post).toMatchObject({
      summary: 'Enroll a student by email',
      tags: ['Course Members']
    });

    const tagNames = spec.tags.map((tag) => tag.name);
    expect(tagNames).toContain('Connection');
    expect(tagNames).toContain('Webhook Subscriptions');

    const oauthScheme = spec.components.securitySchemes[PUBLIC_API_OAUTH_SCHEME];
    expect(oauthScheme).toMatchObject({
      type: 'oauth2',
      flows: {
        authorizationCode: {
          authorizationUrl: 'https://app.classroomio.com/api/auth/oauth2/authorize',
          tokenUrl: 'https://app.classroomio.com/api/auth/oauth2/token'
        }
      }
    });

    const flow = oauthScheme.flows?.authorizationCode;
    const scopes = flow?.scopes as Record<string, string>;
    for (const scope of OAUTH_API_SCOPES) {
      expect(typeof scopes[scope]).toBe('string');
    }
    expect(scopes['public_api:*']).toBeUndefined();

    expect(spec.security).toEqual([{ [PUBLIC_API_BEARER_SCHEME]: [] }, { [PUBLIC_API_OAUTH_SCHEME]: [] }]);
    expect(me.get.security).toEqual([{ [PUBLIC_API_BEARER_SCHEME]: [] }, { [PUBLIC_API_OAUTH_SCHEME]: [] }]);
    expect(subscriptions.post.security).toEqual([
      { [PUBLIC_API_BEARER_SCHEME]: [] },
      { [PUBLIC_API_OAUTH_SCHEME]: [] }
    ]);
  });
});
