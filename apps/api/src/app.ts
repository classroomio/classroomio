import 'dotenv/config';

import * as Sentry from '@sentry/node';
import { consumeHandoffPayload, storeHandoffPayload } from '@api/utils/redis/oauth-handoff';
import { studentLockGate } from '@api/middlewares/student-lock';
import {
  isHlsPathTokenPath,
  isMcpPath,
  isPublicCorsPath,
  isPublicOAuthPath,
  isUserContentPath,
  mcpCors,
  publicApiCors,
  sessionCors
} from '@api/middlewares/cors';
import { randomBytes } from 'crypto';

import { API_SERVER_URL } from '@api/constants';
import {
  resolveOAuthBrowserOrigin,
  restoreAuthorizeNavigationMode,
  rewriteAuthRequestUrl,
  rewriteOAuthProxyCallbackLocation,
  shouldRewriteOAuthProxyCallbackLocation
} from '@api/utils/oauth-proxy-redirect';
import { Hono } from '@api/utils/hono';
import { setInternalDispatch } from '@api/utils/internal-dispatch';
import { handleAppError } from '@api/utils/app-error-handler';
import { ErrorCodes } from '@api/utils/errors';
import { accountRouter } from '@api/routes/account';
import { activityRouter } from '@api/routes/activity';
import { agentRouter } from '@api/routes/agent';
import { auth, setInviteEnrollmentHandler } from '@cio/db/auth';
import { enrollOrganizationInviteUserCore } from '@cio/core/services/organization/invite-enrollment';
import { assertStudentCapacityOrThrow } from '@api/services/organization/student-limit';
import {
  emitComplianceEnrollmentEvents,
  ensureComplianceEnrollmentRecordsForProfiles
} from '@api/services/course/compliance';

setInviteEnrollmentHandler({
  enroll: (tx, params) =>
    enrollOrganizationInviteUserCore(tx, {
      ...params,
      assertCapacity: assertStudentCapacityOrThrow,
      ensureCompliance: ensureComplianceEnrollmentRecordsForProfiles
    }),
  assertStudentCapacity: assertStudentCapacityOrThrow,
  announceComplianceRecords: emitComplianceEnrollmentEvents
});
import { communityRouter } from '@api/routes/community';
import { courseRouter } from '@api/routes/course';
import { dashRouter } from '@api/routes/dash';
import { marketingRouter } from '@api/routes/marketing';
import { orgComplianceRouter } from '@api/routes/compliance';
import { domainRouter } from '@api/routes/domain/domain';
import { internalRouter } from '@api/routes/internal';
import { inviteRouter } from '@api/routes/invite';
import { jobsRouter } from '@api/routes/jobs';
import { licenseRouter } from '@api/routes/license';
import { logger } from 'hono/logger';
// ROUTES
import { isDedicatedHtmlContentHost } from '@cio/core/utils/html-content';
import { hlsRouter } from '@api/routes/hls';
import { userContentRouter } from '@api/routes/usercontent';
import { mailRouter } from '@api/routes/mail';
import { mediaRouter } from '@api/routes/media';
import { transcriptsRouter } from '@api/routes/transcripts';
import { mountQueueDashboard } from '@api/routes/admin/queues';
import { onboardingRouter } from '@api/routes/onboarding';
import { mcpRouter } from '@api/routes/mcp';
import {
  buildAuthorizationServerMetadata,
  isAuthServerDiscoveryPath,
  oauthRouter,
  wellKnownRouter
} from '@api/routes/oauth';
import { organizationRouter } from '@api/routes/organization';
import { organizationSsoRouter } from '@api/routes/organization/sso';
import { organizationTokenAuthRouter } from '@api/routes/organization/token-auth';
import { prettyJSON } from 'hono/pretty-json';
import { cohortRouter } from '@api/routes/cohort';
import { learningPathRouter } from '@api/routes/learning-path';
import { analyticsRouter } from '@api/routes/analytics';
import { publicCourseRouter, orgSiteOgRouter, verifyRouter } from '@api/routes/org-site';
import { publicWidgetsRouter } from '@api/routes/widgets';
import { reportRouter } from '@api/routes/report';
import rateLimiter, { signOutRateLimiter } from '@api/middlewares/rate-limiter';
import { orgLoginActivity } from '@api/middlewares/org-login-activity';
import { activityContentHostGate, isContentHostRequest } from '@api/middlewares/activity-content-host';
import { apiSecureHeadersMiddleware } from '@api/middlewares/secure-headers';
import { signupGuard } from '@api/middlewares/signup-guard';
import { ssoDiscoveryRouter } from '@api/routes/sso/discovery';
import { upgradeRequiredEvent } from '@api/middlewares/upgrade-required-event';
import { automationChangeLogMiddleware } from '@api/middlewares/automation-change-log';
import { unsplashRouter } from '@api/routes/unsplash/unsplash';
import { v1Router } from '@api/routes/v1';
import { pluginsRouter } from '@api/routes/plugins';
import type { HonoBase } from 'hono/hono-base';
import type { ExtractSchema, MergeSchemaPath, Schema } from 'hono/types';
import type { AuthSession } from '@api/types/auth';
import { setInviteBindingHandler } from '@cio/db/auth';
import { bindProfileInOrg, runBindingSideEffects } from '@api/services/organization/invite-binding';

setInviteBindingHandler(async (tx, params) => {
  const result = await bindProfileInOrg(tx, params);
  const sideEffectInput = {
    orgId: params.orgId,
    profileId: params.profileId,
    email: params.email,
    trigger: params.trigger
  };

  return {
    member: result.member,
    createdMember: result.createdMember,
    sideEffects: [() => runBindingSideEffects(result, sideEffectInput)]
  };
});

const ACTIVITY_TOKEN_PATH_REGEX = /\/activity\/(?:player|scorm\/runtime|content)\/[A-Za-z0-9_.-]+/g;

function redactTokenInLog(message: string): string {
  return message.replace(ACTIVITY_TOKEN_PATH_REGEX, (match) => {
    const segments = match.split('/');
    segments[segments.length - 1] = '[REDACTED]';
    return segments.join('/');
  });
}

// Create Hono app with chaining for RPC support
const baseApp = new Hono()
  // Middleware
  .use('*', async (c, next) => {
    if (isDedicatedHtmlContentHost(c.req.header('host')) && !isUserContentPath(c.req.path)) return c.notFound();

    await next();
  })
  .use(
    '*',
    logger((message, ...rest) => console.log(redactTokenInLog(message), ...rest))
  )
  .use('*', prettyJSON())
  .use('*', activityContentHostGate)
  .use('*', (c, next) =>
    isUserContentPath(c.req.path) || isContentHostRequest(c) ? next() : apiSecureHeadersMiddleware(c, next)
  )
  .use('*', async (c, next) => {
    if (isContentHostRequest(c)) return next();

    if (isPublicOAuthPath(c.req.path)) return publicApiCors(c, next);

    if (isMcpPath(c.req.path)) return mcpCors(c, next);

    if (isHlsPathTokenPath(c.req.path)) return publicApiCors(c, next);

    if (isPublicCorsPath(c.req.path)) return next();

    return sessionCors(c, next);
  })
  .use('*', async (c, next) => {
    if (isContentHostRequest(c)) {
      c.set('user', null);
      c.set('session', null);
      c.set('orgRoles', {});

      return next();
    }
    if (isPublicCorsPath(c.req.path)) {
      c.set('user', null);
      c.set('session', null);
      c.set('orgRoles', {});

      return next();
    }

    let session: Awaited<ReturnType<typeof auth.api.getSession>> | null = null;

    try {
      session = await auth.api.getSession({ headers: c.req.raw.headers });
    } catch (error) {
      console.error('auth.api.getSession error:', error);
    }

    if (!session) {
      c.set('user', null);
      c.set('session', null);
      c.set('orgRoles', {});
      await next();

      return;
    }

    c.set('user', session.user);
    c.set('session', session.session);
    c.set('orgRoles', (session as { orgRoles?: Record<string, number> }).orgRoles ?? {});

    Sentry.setUser({
      id: session.user.id,
      ...(session.user.email && { email: session.user.email }),
      ...(session.user.name && { username: session.user.name })
    });

    await next();
  })
  .use('*', rateLimiter)
  .use('*', orgLoginActivity)
  .use('*', studentLockGate)
  .use('*', upgradeRequiredEvent)
  .use('*', automationChangeLogMiddleware)

  // Routes
  .get('/', (c) =>
    c.json({
      message: `"Welcome to Classroomio.com API - docs are at ${API_SERVER_URL}/docs"`
    })
  )
  .use('/api/auth/sign-up/*', signupGuard)
  .use('/api/auth/sign-out', signOutRateLimiter)
  .on(['POST', 'GET'], '/api/auth/*', async (c) => {
    if (c.req.method === 'GET' && isAuthServerDiscoveryPath(c.req.path)) {
      return c.json(buildAuthorizationServerMetadata());
    }

    // Behind the Cloudflare Worker proxy the raw Request URL points at the
    // upstream `.onrender.com` host. Better Auth (and the oauth-proxy plugin)
    // need the original tenant/admin host to construct correct OAuth callback
    // URLs and to decide whether to engage the proxy flow. Rebuild from
    // X-Forwarded-Host / X-Forwarded-Proto when present.
    let request = c.req.raw;
    const fwdHost = c.req.header('x-forwarded-host');
    const fwdProto = c.req.header('x-forwarded-proto');
    const browserOrigin = resolveOAuthBrowserOrigin({
      forwardedHost: fwdHost,
      forwardedProto: fwdProto
    });

    if (fwdHost) {
      request = rewriteAuthRequestUrl(request, {
        forwardedHost: fwdHost,
        forwardedProto: fwdProto
      });
    }

    // Inbound: if the browser is hitting `/oauth-proxy-callback?token=…`
    // (our short handoff token), swap the token back to the original
    // encrypted `cookies=…` payload before handing the request to Better
    // Auth — the oauth-proxy plugin expects the cookies query param.
    {
      const inUrl = new URL(request.url);
      if (inUrl.pathname.endsWith('/oauth-proxy-callback')) {
        const token = inUrl.searchParams.get('token');
        if (token && !inUrl.searchParams.has('cookies')) {
          const cookies = await consumeHandoffPayload(token);
          if (cookies) {
            inUrl.searchParams.set('cookies', cookies);
            inUrl.searchParams.delete('token');
            request = new Request(inUrl, request);
          }
        }
      }
    }

    // Check if the social auth provider is configured before forwarding
    // to Better Auth, which returns a confusing generic 500 otherwise.
    if (c.req.method === 'POST' && c.req.path === '/api/auth/sign-in/social') {
      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return c.json(
          {
            success: false,
            error: "This auth provider isn't enabled.",
            code: ErrorCodes.SOCIAL_AUTH_NOT_ENABLED
          },
          400
        );
      }
    }

    const response = await auth.handler(restoreAuthorizeNavigationMode(request));

    // Outbound: if the OAuth callback redirected to
    // `/oauth-proxy-callback?cookies=…<huge>`, stash the cookies payload
    // in Redis under a short token and rewrite the Location header so the
    // browser only carries the token across hosts. The companion swap on
    // the inbound side restores the cookies before Better Auth's plugin
    // tries to decrypt them. Without this, the encrypted cookies blob
    // pushes the Location header past Render's response size ceiling and
    // the redirect silently never reaches the browser.
    if (response.status >= 300 && response.status < 400) {
      let location = response.headers.get('location');

      if (location?.includes('/oauth-proxy-callback') && location.includes('cookies=')) {
        try {
          const outUrl = new URL(location);
          const cookies = outUrl.searchParams.get('cookies');
          if (cookies && cookies.length > 500) {
            const token = randomBytes(16).toString('hex');
            await storeHandoffPayload(token, cookies);
            outUrl.searchParams.delete('cookies');
            outUrl.searchParams.set('token', token);
            location = outUrl.toString();
          }
        } catch (error) {
          console.error('[auth-handler] failed to swap cookies → token, falling back to inline cookies:', error);
        }
      }

      if (location && browserOrigin && shouldRewriteOAuthProxyCallbackLocation(location, browserOrigin)) {
        location = rewriteOAuthProxyCallbackLocation(location, browserOrigin);
      }

      if (location && location !== response.headers.get('location')) {
        const headers = new Headers(response.headers);
        headers.set('location', location);
        return new Response(response.body, { status: response.status, headers });
      }
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') ?? '';
      console.log(
        '[auth-handler]',
        c.req.method,
        c.req.path,
        '→',
        response.status,
        `location.length=${location.length}`
      );
    }

    return response;
  })
  .get('/session', async (c) => {
    const session = c.get('session');
    const user = c.get('user');

    if (!user) return c.body(null, 401);

    return c.json({
      session,
      user
    });
  });

type MountedRoutes<Path extends string, Router extends HonoBase<any, any, any>> =
  Router extends HonoBase<any, infer Routes, any>
    ? Routes extends Schema
      ? MergeSchemaPath<Routes, Path>
      : never
    : never;

type AppSchema =
  | ExtractSchema<typeof baseApp>
  | MountedRoutes<'/onboarding', typeof onboardingRouter>
  | MountedRoutes<'/account', typeof accountRouter>
  | MountedRoutes<'/course', typeof courseRouter>
  | MountedRoutes<'/domain', typeof domainRouter>
  | MountedRoutes<'/hls', typeof hlsRouter>
  | MountedRoutes<'/transcripts', typeof transcriptsRouter>
  | MountedRoutes<'/mail', typeof mailRouter>
  | MountedRoutes<'/media', typeof mediaRouter>
  | MountedRoutes<'/jobs', typeof jobsRouter>
  | MountedRoutes<'/license', typeof licenseRouter>
  | MountedRoutes<'/organization', typeof organizationRouter>
  | MountedRoutes<'/organization/sso', typeof organizationSsoRouter>
  | MountedRoutes<'/organization/token-auth', typeof organizationTokenAuthRouter>
  | MountedRoutes<'/sso', typeof ssoDiscoveryRouter>
  | MountedRoutes<'/dash', typeof dashRouter>
  | MountedRoutes<'/marketing', typeof marketingRouter>
  | MountedRoutes<'/compliance', typeof orgComplianceRouter>
  | MountedRoutes<'/community', typeof communityRouter>
  | MountedRoutes<'/invite', typeof inviteRouter>
  | MountedRoutes<'/org-site/course', typeof publicCourseRouter>
  | MountedRoutes<'/org-site/og', typeof orgSiteOgRouter>
  | MountedRoutes<'/cohort', typeof cohortRouter>
  | MountedRoutes<'/analytics', typeof analyticsRouter>
  | MountedRoutes<'/unsplash', typeof unsplashRouter>
  | MountedRoutes<'/widgets', typeof publicWidgetsRouter>
  | MountedRoutes<'/report', typeof reportRouter>
  | MountedRoutes<'/internal', typeof internalRouter>
  | MountedRoutes<'/agent', typeof agentRouter>
  | MountedRoutes<'/plugins', typeof pluginsRouter>
  | MountedRoutes<'/oauth', typeof oauthRouter>;

export const app: HonoBase<AuthSession, AppSchema> = baseApp
  .route('/onboarding', onboardingRouter)
  .route('/account', accountRouter)
  .route('/activity', activityRouter)
  .route('/course', courseRouter)
  .route('/domain', domainRouter)
  .route('/hls', hlsRouter)
  .route('/usercontent', userContentRouter)
  .route('/transcripts', transcriptsRouter)
  .route('/mail', mailRouter)
  .route('/media', mediaRouter)
  .route('/jobs', jobsRouter)
  .route('/license', licenseRouter)
  .route('/organization', organizationRouter)
  .route('/organization/sso', organizationSsoRouter)
  .route('/organization/token-auth', organizationTokenAuthRouter)
  .route('/sso', ssoDiscoveryRouter)
  .route('/dash', dashRouter)
  .route('/marketing', marketingRouter)
  .route('/compliance', orgComplianceRouter)
  .route('/community', communityRouter)
  .route('/invite', inviteRouter)
  .route('/org-site/course', publicCourseRouter)
  .route('/org-site/og', orgSiteOgRouter)
  .route('/org-site/verify', verifyRouter)
  .route('/cohort', cohortRouter)
  .route('/learning-path', learningPathRouter)
  .route('/analytics', analyticsRouter)
  .route('/unsplash', unsplashRouter)
  .route('/widgets', publicWidgetsRouter)
  .route('/report', reportRouter)
  .route('/internal', internalRouter)
  .route('/agent', agentRouter)
  .route('/plugins', pluginsRouter)
  .route('/oauth', oauthRouter)

  // Error handling
  .onError(handleAppError);

// The public API is called over plain HTTP, never through the typed client. Mounted after the
// typed RPC chain so its routes stay out of the client type, which tsc can no longer serialize
// once they are included (TS7056).
app.route('/public-api/v1', v1Router);
app.route('/mcp', mcpRouter);
app.route('/.well-known', wellKnownRouter);

setInternalDispatch((request, env) => app.fetch(request, env));

// Dev-only BullMQ dashboard at /admin/queues. Mounted after the typed RPC
// chain so it doesn't pollute the client type.
mountQueueDashboard(app);
