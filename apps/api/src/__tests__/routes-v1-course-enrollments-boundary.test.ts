import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authenticateKey: vi.fn(),
  authenticateOAuth: vi.fn(),
  enroll: vi.fn()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticateKey,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn()
}));
vi.mock('@api/services/oauth/oauth', () => ({
  authenticateOAuthAccessTokenService: mocks.authenticateOAuth
}));
vi.mock('@api/services/v1/courses/enrollments', () => ({
  enrollCourseStudentService: mocks.enroll
}));

import { Hono } from '@api/utils/hono';
import { automationKeyOrOAuthMiddleware } from '@api/middlewares/automation-key-or-oauth';
import { publicApiScopesMiddleware } from '@api/middlewares/public-api-scopes';
import { v1CourseEnrollmentsRouter } from '@api/routes/v1/courses/enrollments';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '22222222-2222-4222-8222-222222222222';
const KEY_CREATOR_ID = '33333333-3333-4333-8333-333333333333';
const ENROLLMENTS_PATH = `/public-api/v1/courses/${COURSE_ID}/enrollments`;

const serverKey = {
  id: 'key-1',
  type: 'api',
  organizationId: ORG_ID,
  createdByProfileId: KEY_CREATOR_ID,
  scopes: ['public_api:*']
};

// Same guard order as the real v1 router: credential, then route scope.
function buildApp() {
  const v1 = new Hono()
    .use('*', automationKeyOrOAuthMiddleware)
    .use('*', publicApiScopesMiddleware)
    .route('/courses/:courseId/enrollments', v1CourseEnrollmentsRouter);

  return new Hono().route('/public-api/v1', v1);
}

function activateRequest(headers: Record<string, string>) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({
      email: 'student@example.com',
      sendEmail: false,
      activate: true,
      organizationId: 'org-other'
    })
  };
}

describe('POST /public-api/v1/courses/:courseId/enrollments caller boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['an org member', 'better-auth.session_token=member-session'],
    ['an org admin', 'better-auth.session_token=admin-session'],
    ['a user of another organization', 'better-auth.session_token=outsider-session']
  ])('rejects a session cookie from %s with 401 and enrolls no one', async (_caller, cookie) => {
    const response = await buildApp().request(ENROLLMENTS_PATH, activateRequest({ cookie }));

    expect(response.status).toBe(401);
    expect(mocks.enroll).not.toHaveBeenCalled();
  });

  it('accepts a server API key and takes the organization and actor from the key, not the body', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.enroll.mockResolvedValue({
      status: 'activated',
      memberId: 'member-1',
      inviteId: null,
      inviteLink: null,
      email: 'student@example.com'
    });

    const response = await buildApp().request(
      ENROLLMENTS_PATH,
      activateRequest({ Authorization: 'Bearer cio_api_abc', cookie: 'better-auth.session_token=admin-session' })
    );

    expect(response.status).toBe(200);
    expect(mocks.enroll).toHaveBeenCalledWith(
      ORG_ID,
      KEY_CREATOR_ID,
      { courseId: COURSE_ID },
      expect.objectContaining({ email: 'student@example.com', activate: true }),
      expect.anything(),
      'public_api'
    );
  });
});
