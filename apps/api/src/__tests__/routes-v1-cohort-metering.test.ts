import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  complete: vi.fn(),
  ok: () => vi.fn().mockResolvedValue({ items: [], pagination: {} })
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
  releaseMcpAutomationUsage: vi.fn()
}));

vi.mock('@api/services/v1/cohorts/cohort', () => ({
  listCohortsService: mocks.ok(),
  listPublicApiEnrolledCohortsService: mocks.ok(),
  createPublicApiCohortService: mocks.ok(),
  getPublicApiCohortService: mocks.ok(),
  updatePublicApiCohortService: mocks.ok(),
  deletePublicApiCohortService: mocks.ok()
}));
vi.mock('@api/services/v1/cohorts/members', () => ({
  listPublicApiCohortMembersService: mocks.ok(),
  addPublicApiCohortMembersService: mocks.ok(),
  updatePublicApiCohortMemberService: mocks.ok(),
  removePublicApiCohortMemberService: mocks.ok()
}));
vi.mock('@api/services/v1/cohorts/courses', () => ({
  listPublicApiCohortCoursesService: mocks.ok(),
  addPublicApiCohortCourseService: mocks.ok(),
  removePublicApiCohortCourseService: mocks.ok()
}));
vi.mock('@api/services/v1/cohorts/newsfeed', () => ({
  listPublicApiCohortNewsfeedService: mocks.ok(),
  createPublicApiCohortNewsfeedService: mocks.ok(),
  updatePublicApiCohortNewsfeedService: mocks.ok(),
  setPublicApiCohortNewsfeedReactionService: mocks.ok(),
  deletePublicApiCohortNewsfeedService: mocks.ok(),
  listPublicApiCohortNewsfeedCommentsService: mocks.ok(),
  createPublicApiCohortNewsfeedCommentService: mocks.ok(),
  deletePublicApiCohortNewsfeedCommentService: mocks.ok()
}));
vi.mock('@api/services/v1/cohorts/goals', () => ({
  listPublicApiCohortGoalsService: mocks.ok(),
  createPublicApiCohortGoalService: mocks.ok(),
  getPublicApiCohortGoalService: mocks.ok(),
  updatePublicApiCohortGoalService: mocks.ok(),
  archivePublicApiCohortGoalService: mocks.ok(),
  deletePublicApiCohortGoalService: mocks.ok(),
  evaluatePublicApiCohortGoalService: mocks.ok(),
  evaluateAllPublicApiCohortGoalsService: mocks.ok(),
  remindPublicApiOverdueCohortGoalsService: mocks.ok(),
  getPublicApiOrgGoalsOverviewService: mocks.ok(),
  listPublicApiMyCohortGoalsService: mocks.ok()
}));
vi.mock('@api/services/v1/cohorts/invites', () => ({
  invitePublicApiCohortStudentsService: mocks.ok(),
  revokePublicApiCohortInviteService: mocks.ok(),
  assignPublicApiCohortStudentsService: mocks.ok(),
  getPublicApiCohortInviteLinkService: mocks.ok(),
  createPublicApiCohortInviteLinkService: mocks.ok(),
  setPublicApiCohortInviteLinkRevokedService: mocks.ok()
}));
vi.mock('@api/services/v1/marketing', () => ({
  getPublicApiMarketingAnalyticsService: mocks.ok(),
  getPublicApiCourseMarketingService: mocks.ok()
}));
vi.mock('@api/services/v1/compliance', () => ({
  getPublicApiComplianceAnalyticsService: mocks.ok(),
  listPublicApiComplianceStudentsService: mocks.ok()
}));
vi.mock('@api/services/v1/organization/overview', () => ({
  getPublicApiOrganizationOverviewService: mocks.ok()
}));
vi.mock('@api/services/v1/audience/analytics', () => ({
  getPublicApiStudentAnalyticsService: mocks.ok()
}));
vi.mock('@api/services/v1/analytics', () => ({
  getPublicApiAnalyticsCatalogService: mocks.ok(),
  queryPublicApiAnalyticsService: mocks.ok(),
  getPublicApiAnalyticsSnapshotService: mocks.ok(),
  listPublicApiAnalyticsStudentsService: mocks.ok()
}));

import { v1Router } from '@api/routes/v1';
import { ORG_ANALYTICS_PAGE, ORG_ANALYTICS_TOOLS } from '@cio/utils/constants/analytics-pages';

const C = '11111111-1111-4111-8111-111111111111';
const X = '22222222-2222-4222-8222-222222222222';
const G = '33333333-3333-4333-8333-333333333333';

const goalBody = { type: 'complete_all', title: 'Goal', courseIds: [X] };

// [method, path, body, expected tool]
const CASES: [string, string, unknown, string][] = [
  ['GET', '/cohorts', undefined, 'list_org_cohorts'],
  ['POST', '/cohorts', { name: 'Cohort' }, 'create_cohort'],
  ['GET', '/cohorts/enrolled', undefined, 'list_my_enrolled_cohorts'],
  ['GET', '/cohorts/my/goals', undefined, 'list_my_cohort_goals'],
  ['GET', '/cohorts/goals/overview', undefined, 'get_org_goals_overview'],
  ['GET', `/cohorts/${C}`, undefined, 'get_cohort'],
  ['PUT', `/cohorts/${C}`, { name: 'Renamed' }, 'update_cohort'],
  ['DELETE', `/cohorts/${C}`, undefined, 'delete_cohort'],
  ['POST', `/cohorts/${C}/invite`, { recipientCsv: 'email\na@test.dev' }, 'invite_students_to_cohort'],
  ['POST', `/cohorts/${C}/invite/revoke`, { email: 'pending@test.dev' }, 'revoke_cohort_invite'],
  ['POST', `/cohorts/${C}/invite/assign`, { profileIds: [X] }, 'assign_students_to_cohort'],
  ['GET', `/cohorts/${C}/invite-link`, undefined, 'get_cohort_invite_link'],
  ['POST', `/cohorts/${C}/invite-link`, undefined, 'create_cohort_invite_link'],
  ['PATCH', `/cohorts/${C}/invite-link`, { isRevoked: true }, 'set_cohort_invite_link_revoked'],
  ['GET', `/cohorts/${C}/members`, undefined, 'list_cohort_members'],
  ['POST', `/cohorts/${C}/members`, { members: [{ email: 'a@test.dev', roleId: 3 }] }, 'add_cohort_members'],
  ['PUT', `/cohorts/${C}/members/${X}`, { roleId: 2 }, 'update_cohort_member'],
  ['DELETE', `/cohorts/${C}/members/${X}`, undefined, 'delete_cohort_member'],
  ['GET', `/cohorts/${C}/courses`, undefined, 'list_cohort_courses'],
  ['POST', `/cohorts/${C}/courses`, { courseId: X }, 'add_cohort_course'],
  ['DELETE', `/cohorts/${C}/courses/${X}`, undefined, 'remove_cohort_course'],
  ['GET', `/cohorts/${C}/newsfeed`, undefined, 'list_cohort_newsfeed'],
  ['POST', `/cohorts/${C}/newsfeed`, { content: 'Hi' }, 'create_cohort_newsfeed_post'],
  ['PUT', `/cohorts/${C}/newsfeed/${X}`, { content: 'Edited' }, 'update_cohort_newsfeed_post'],
  ['DELETE', `/cohorts/${C}/newsfeed/${X}`, undefined, 'delete_cohort_newsfeed_post'],
  ['PUT', `/cohorts/${C}/newsfeed/${X}/react`, { reaction: 'clap' }, 'update_cohort_newsfeed_reaction'],
  ['GET', `/cohorts/${C}/newsfeed/${X}/comments`, undefined, 'list_cohort_newsfeed_comments'],
  ['POST', `/cohorts/${C}/newsfeed/${X}/comment`, { content: 'Nice' }, 'create_cohort_newsfeed_comment'],
  ['DELETE', `/cohorts/${C}/newsfeed/${X}/comment/42`, undefined, 'delete_cohort_newsfeed_comment'],
  ['GET', `/cohorts/${C}/goals`, undefined, 'list_cohort_goals'],
  ['POST', `/cohorts/${C}/goals`, goalBody, 'create_cohort_goal'],
  ['POST', `/cohorts/${C}/goals/evaluate-all`, undefined, 'evaluate_all_cohort_goals'],
  ['GET', `/cohorts/${C}/goals/${G}`, undefined, 'get_cohort_goal'],
  ['PUT', `/cohorts/${C}/goals/${G}`, { title: 'Renamed' }, 'update_cohort_goal'],
  ['DELETE', `/cohorts/${C}/goals/${G}`, undefined, 'delete_cohort_goal'],
  ['POST', `/cohorts/${C}/goals/${G}/archive`, undefined, 'archive_cohort_goal'],
  ['POST', `/cohorts/${C}/goals/${G}/evaluate`, undefined, 'evaluate_cohort_goal'],
  ['POST', `/cohorts/${C}/goals/remind-overdue`, {}, 'remind_overdue_cohort_goals']
];

const PAGE = ORG_ANALYTICS_PAGE.slug;

const ANALYTICS_CASES: [string, string][] = [
  [`/analytics/${PAGE}`, ORG_ANALYTICS_TOOLS.snapshot],
  [`/analytics/${PAGE}/students`, ORG_ANALYTICS_TOOLS.students],
  [`/analytics/${PAGE}/catalog`, ORG_ANALYTICS_TOOLS.catalog],
  [`/courses/${C}/analytics`, 'get_course_analytics'],
  [`/courses/${C}/analytics/students`, 'list_course_analytics_students'],
  [`/cohorts/${C}/analytics`, 'get_cohort_analytics'],
  [`/cohorts/${C}/analytics/students`, 'list_cohort_analytics_students'],
  ['/analytics/marketing', 'get_marketing_analytics'],
  ['/analytics/marketing?include=traffic,topCourses&days=7', 'get_marketing_analytics'],
  [`/analytics/marketing/courses/${C}`, 'get_course_marketing_analytics'],
  ['/analytics/compliance', 'get_compliance_analytics'],
  ['/analytics/compliance/students', 'list_compliance_students'],
  ['/organization/overview', 'get_org_overview'],
  ['/organization/overview?include=summary,loginActivity&days=7', 'get_org_overview'],
  [`/audience/${X}/analytics`, 'get_student_analytics']
];

const ANALYTICS_QUERY_CASES: [string, string, unknown, string, number][] = [
  [
    'POST',
    `/analytics/${PAGE}/query`,
    { scope: { type: 'org', id: X }, spec: { source: 'student', measures: [{ metric: 'rows', agg: 'value' }] } },
    ORG_ANALYTICS_TOOLS.query,
    0
  ]
];

const app = new Hono().route('/public-api/v1', v1Router);

describe('default MCP key through the real v1 cohort routers (scopes and metering)', () => {
  beforeEach(() => {
    mocks.complete.mockReset().mockResolvedValue(undefined);
    mocks.authenticate.mockResolvedValue({
      id: 'key-id',
      organizationId: 'org-id',
      createdByProfileId: 'actor-id',
      type: 'mcp',
      // The MCP default: cohort scopes only, no public_api:*.
      scopes: ['cohort:read', 'cohort:write']
    });
  });

  it.each(CASES)('%s %s is metered as %s', async (method, path, body, toolName) => {
    const response = await app.request(`/public-api/v1${path}`, {
      method,
      headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    expect(response.status).toBeLessThan(300);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', toolName, expect.any(Number));
  });

  it.each([
    ['GET', `/cohorts/${C}/analytics`],
    ['GET', `/cohorts/${C}/analytics/students`],
    ['GET', '/organization/overview'],
    ['GET', `/audience/${X}/analytics`]
  ])(
    'keeps the analytics:read scope on %s %s even though the cohort, organization and audience families are broader',
    async (method, path) => {
      const response = await app.request(`/public-api/v1${path}`, {
        method,
        headers: { Authorization: 'Bearer cio_mcp_test' }
      });

      expect(response.status).toBe(403);
      expect(mocks.complete).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['PUT', `/courses/${C}`],
    ['DELETE', `/courses/${C}`],
    ['GET', '/audience']
  ])('keeps a default MCP key out of %s %s (403 before any handler runs)', async (method, path) => {
    const response = await app.request(`/public-api/v1${path}`, {
      method,
      headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' },
      body: method === 'PUT' ? JSON.stringify({ title: 'Renamed' }) : undefined
    });

    expect(response.status).toBe(403);
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});

describe('default MCP key through the real v1 analytics routers (scopes and metering)', () => {
  beforeEach(() => {
    mocks.complete.mockReset().mockResolvedValue(undefined);
    mocks.authenticate.mockResolvedValue({
      id: 'key-id',
      organizationId: 'org-id',
      createdByProfileId: 'actor-id',
      type: 'mcp',
      scopes: ['cohort:read', 'cohort:write', 'analytics:read']
    });
  });

  it.each(ANALYTICS_CASES)('GET %s is metered as %s', async (path, toolName) => {
    const response = await app.request(`/public-api/v1${path}`, {
      headers: { Authorization: 'Bearer cio_mcp_test' }
    });

    expect(response.status).toBe(200);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', toolName, 0);
  });

  it.each(ANALYTICS_QUERY_CASES)(
    '%s %s is metered as %s with %s credits',
    async (method, path, body, toolName, credits) => {
      const response = await app.request(`/public-api/v1${path}`, {
        method,
        headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      });

      expect(response.status).toBe(200);
      expect(mocks.complete).toHaveBeenCalledWith('reservation-id', toolName, credits);
    }
  );

  it.each([`/courses/${C}`, `/courses/${C}/students`])('keeps analytics:read out of GET %s', async (path) => {
    const response = await app.request(`/public-api/v1${path}`, {
      headers: { Authorization: 'Bearer cio_mcp_test' }
    });

    expect(response.status).toBe(403);
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});
