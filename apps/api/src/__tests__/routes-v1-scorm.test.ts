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

vi.mock('@api/routes/v1/audience', () => ({ v1AudienceRouter: new Hono().get('/', (c) => c.json({ success: true })) }));
vi.mock('@api/routes/v1/courses/course', () => ({
  v1CourseRouter: new Hono().get('/', (c) => c.json({ success: true }))
}));

vi.mock('@api/services/v1/courses/activities', () => ({
  createPublicApiCourseActivityService: vi.fn(),
  getPublicApiCourseActivityService: vi.fn(),
  updatePublicApiCourseActivityService: vi.fn(),
  updatePublicApiCourseActivitySettingsService: vi.fn(),
  attachPublicApiCourseActivityPackageService: vi.fn(),
  detachPublicApiCourseActivityPackageService: vi.fn(),
  deletePublicApiCourseActivityService: vi.fn(),
  listPublicApiCourseActivityResultsService: vi.fn(),
  exportPublicApiCourseActivityResultsService: vi.fn(),
  getPublicApiCourseActivityLearnerResultService: vi.fn(),
  resetPublicApiCourseActivityLearnerService: vi.fn(),
  convertPublicApiCourseToStandardService: vi.fn()
}));
vi.mock('@api/services/v1/scorm/packages', () => ({
  listPublicApiScormPackagesService: vi.fn(),
  getPublicApiScormPackageService: vi.fn(),
  getPublicApiScormPackageDownloadService: vi.fn(),
  createPublicApiScormPackageService: vi.fn(),
  createPublicApiScormPackageVersionService: vi.fn(),
  processPublicApiScormPackageVersionService: vi.fn(),
  makePublicApiScormPackageVersionCurrentService: vi.fn(),
  createPublicApiCoursesFromScormPackagesService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(),
  completeMcpAutomationUsage: vi.fn(),
  releaseMcpAutomationUsage: vi.fn()
}));

import * as activities from '@api/services/v1/courses/activities';
import * as packages from '@api/services/v1/scorm/packages';
import { AppError } from '@api/utils/errors';
import {
  completeMcpAutomationUsage,
  releaseMcpAutomationUsage,
  reserveMcpAutomationUsage
} from '@api/services/organization/automation-usage';
import { v1Router } from '@api/routes/v1';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const ACTIVITY_ID = '22222222-2222-4222-8222-222222222222';
const PROFILE_ID = '33333333-3333-4333-8333-333333333333';
const ASSET_ID = '44444444-4444-4444-8444-444444444444';
const VERSION_ID = '55555555-5555-4555-8555-555555555555';
const COURSE_SCOPES = ['course:read', 'course:write', 'course:member:read', 'course:member:write'];
const PAGINATION = { page: 1, limit: 20, total: 0, totalPages: 0 };

const app = new Hono().route('/public-api/v1', v1Router);

const requestAs = (type: 'mcp' | 'api', scopes: string[], path: string, init: RequestInit = {}) => {
  mocks.authenticate.mockResolvedValue({
    id: `${type}-key`,
    organizationId: 'org-1',
    createdByProfileId: 'actor-1',
    type,
    scopes
  });

  return app.request(`/public-api/v1${path}`, {
    ...init,
    headers: { Authorization: 'Bearer cio_key', 'content-type': 'application/json', ...init.headers }
  });
};

const body = (method: string, payload: unknown): RequestInit => ({ method, body: JSON.stringify(payload) });

const course = `/courses/${COURSE_ID}`;
const activity = `${course}/activities/${ACTIVITY_ID}`;
const learner = `${activity}/results/${PROFILE_ID}`;
const pkg = `/scorm-packages/${ASSET_ID}`;
const version = `${pkg}/versions/${VERSION_ID}`;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reserveMcpAutomationUsage).mockResolvedValue('usage-1');
  vi.mocked(completeMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(releaseMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(activities.createPublicApiCourseActivityService).mockResolvedValue({ id: ACTIVITY_ID } as never);
  vi.mocked(activities.getPublicApiCourseActivityService).mockResolvedValue({} as never);
  vi.mocked(activities.updatePublicApiCourseActivityService).mockResolvedValue({} as never);
  vi.mocked(activities.updatePublicApiCourseActivitySettingsService).mockResolvedValue({} as never);
  vi.mocked(activities.attachPublicApiCourseActivityPackageService).mockResolvedValue({} as never);
  vi.mocked(activities.detachPublicApiCourseActivityPackageService).mockResolvedValue({} as never);
  vi.mocked(activities.deletePublicApiCourseActivityService).mockResolvedValue({} as never);
  vi.mocked(activities.listPublicApiCourseActivityResultsService).mockResolvedValue({
    items: [],
    summary: { enrolled: 0, started: 0, completed: 0, passed: 0, averageScore: null },
    pagination: PAGINATION
  } as never);
  vi.mocked(activities.exportPublicApiCourseActivityResultsService).mockResolvedValue({
    fileName: 'scorm-results.csv',
    mimeType: 'text/csv',
    csv: ''
  });
  vi.mocked(activities.getPublicApiCourseActivityLearnerResultService).mockResolvedValue({} as never);
  vi.mocked(activities.resetPublicApiCourseActivityLearnerService).mockResolvedValue({} as never);
  vi.mocked(activities.convertPublicApiCourseToStandardService).mockResolvedValue({} as never);
  vi.mocked(packages.listPublicApiScormPackagesService).mockResolvedValue({ items: [], pagination: PAGINATION });
  vi.mocked(packages.getPublicApiScormPackageService).mockResolvedValue({} as never);
  vi.mocked(packages.getPublicApiScormPackageDownloadService).mockResolvedValue({ url: 'https://x' });
  vi.mocked(packages.createPublicApiScormPackageService).mockResolvedValue({} as never);
  vi.mocked(packages.createPublicApiScormPackageVersionService).mockResolvedValue({ unchanged: false } as never);
  vi.mocked(packages.processPublicApiScormPackageVersionService).mockResolvedValue({} as never);
  vi.mocked(packages.makePublicApiScormPackageVersionCurrentService).mockResolvedValue({} as never);
  vi.mocked(packages.createPublicApiCoursesFromScormPackagesService).mockResolvedValue([]);
});

describe('MCP metering on SCORM routes through the real v1 router', () => {
  it.each([
    ['create_course_activity', 1, 201, `${course}/activities`, body('POST', { kind: 'scorm', title: 'Intro' })],
    ['get_course_activity', 0, 200, activity, {}],
    ['update_course_activity', 1, 200, activity, body('PUT', { title: 'Safety' })],
    [
      'update_course_activity_settings',
      1,
      200,
      `${activity}/settings`,
      body('PUT', { completionRule: 'score', minScorePercent: 80, allowRetakes: true })
    ],
    ['attach_course_activity_package', 1, 200, `${activity}/package`, body('PUT', { assetId: ASSET_ID })],
    ['detach_course_activity_package', 1, 200, `${activity}/package`, { method: 'DELETE' }],
    ['delete_course_activity', 1, 200, activity, { method: 'DELETE' }],
    ['list_course_activity_results', 0, 200, `${activity}/results`, {}],
    ['export_course_activity_results', 0, 200, `${activity}/results/export`, {}],
    ['get_course_activity_student_results', 0, 200, learner, {}],
    ['reset_course_activity_student', 1, 200, `${learner}/reset`, { method: 'POST' }],
    ['convert_course_to_standard', 1, 200, `${course}/convert-to-standard`, { method: 'POST' }],
    ['list_scorm_packages', 0, 200, '/scorm-packages', {}],
    [
      'create_scorm_package_upload',
      1,
      201,
      '/scorm-packages',
      body('POST', { fileName: 'safety.zip', fileSize: 1024 })
    ],
    ['create_courses_from_scorm_packages', 1, 201, '/scorm-packages/courses', body('POST', { assetIds: [ASSET_ID] })],
    ['get_scorm_package', 0, 200, pkg, {}],
    ['get_scorm_package_download_url', 0, 200, `${pkg}/download`, {}],
    ['create_scorm_package_version', 1, 201, `${pkg}/versions`, body('POST', { fileSize: 2048 })],
    ['process_scorm_package_version', 1, 200, `${version}/process`, { method: 'POST' }],
    ['set_scorm_package_current_version', 1, 200, `${version}/current`, body('POST', { closeOpenAttempts: true })]
  ])('meters %s at %i credits', async (toolName, credits, status, path, init) => {
    const response = await requestAs('mcp', COURSE_SCOPES, path, init as RequestInit);

    expect(response.status).toBe(status);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', toolName, credits);
  });

  it('refuses a write with only course:read before the handler runs', async () => {
    const response = await requestAs('mcp', ['course:read'], `${activity}/package`, body('PUT', { assetId: ASSET_ID }));

    expect(response.status).toBe(403);
    expect(activities.attachPublicApiCourseActivityPackageService).not.toHaveBeenCalled();
  });

  it('refuses package routes to a key without course scopes', async () => {
    const response = await requestAs('mcp', ['cohort:read'], '/scorm-packages');

    expect(response.status).toBe(403);
    expect(packages.listPublicApiScormPackagesService).not.toHaveBeenCalled();
  });

  it('lets a course:member:read key read results but not reset a student, and course:read alone cannot read results', async () => {
    expect((await requestAs('api', ['course:member:read'], `${activity}/results`)).status).toBe(200);
    expect((await requestAs('api', ['course:read'], `${activity}/results`)).status).toBe(403);
    expect((await requestAs('api', ['course:member:read'], `${learner}/reset`, { method: 'POST' })).status).toBe(403);
    expect(activities.resetPublicApiCourseActivityLearnerService).not.toHaveBeenCalled();
  });

  it('lets a public_api:* key through and meters it against the plan without credits', async () => {
    const response = await requestAs('api', ['public_api:*'], `${course}/convert-to-standard`, { method: 'POST' });

    expect(response.status).toBe(200);
    expect(reserveMcpAutomationUsage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'api' }),
      'write',
      'pending POST'
    );
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith(
      'usage-1',
      'POST /public-api/v1/courses/:courseId/convert-to-standard',
      0
    );
  });
});

describe('SCORM routes', () => {
  it('passes the org, actor, params and body to the create service', async () => {
    const response = await requestAs('api', ['course:write'], `${course}/activities`, body('POST', { kind: 'scorm' }));

    expect(response.status).toBe(201);
    expect(activities.createPublicApiCourseActivityService).toHaveBeenCalledWith(
      'org-1',
      'actor-1',
      { courseId: COURSE_ID },
      { kind: 'scorm', title: '' }
    );
  });

  it('rejects a bad body or id before calling a service', async () => {
    const badKind = await requestAs('api', ['course:write'], `${course}/activities`, body('POST', { kind: 'x' }));
    const emptyUpdate = await requestAs('api', ['course:write'], activity, body('PUT', {}));
    const noScore = await requestAs(
      'api',
      ['course:write'],
      `${activity}/settings`,
      body('PUT', { completionRule: 'score' })
    );
    const badId = await requestAs('api', ['course:read'], `${course}/activities/not-a-uuid`);
    const notZip = await requestAs(
      'api',
      ['course:write'],
      '/scorm-packages',
      body('POST', { fileName: 'a.txt', fileSize: 10 })
    );

    expect([badKind.status, emptyUpdate.status, noScore.status, badId.status, notZip.status]).toEqual([
      400, 400, 400, 400, 400
    ]);
    expect(activities.createPublicApiCourseActivityService).not.toHaveBeenCalled();
    expect(activities.updatePublicApiCourseActivityService).not.toHaveBeenCalled();
    expect(activities.updatePublicApiCourseActivitySettingsService).not.toHaveBeenCalled();
    expect(packages.createPublicApiScormPackageService).not.toHaveBeenCalled();
  });

  it('returns the results summary beside the pagination', async () => {
    const response = await requestAs('api', ['course:member:read'], `${activity}/results?page=2&sort=score`);
    const json = await response.json();

    expect(json).toMatchObject({ success: true, data: [], summary: { enrolled: 0 }, pagination: PAGINATION });
    expect(activities.listPublicApiCourseActivityResultsService).toHaveBeenCalledWith(
      'org-1',
      'actor-1',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID },
      { page: 2, limit: 20, sort: 'score', direction: 'desc' }
    );
  });

  it('answers 200 when a new package version is unchanged', async () => {
    vi.mocked(packages.createPublicApiScormPackageVersionService).mockResolvedValue({ unchanged: true } as never);

    const response = await requestAs('api', ['course:write'], `${pkg}/versions`, body('POST', { fileSize: 10 }));

    expect(response.status).toBe(200);
  });

  it('passes service errors through, including a plan refusal', async () => {
    vi.mocked(activities.createPublicApiCourseActivityService).mockRejectedValue(
      new AppError('SCORM packages require a paid plan', 'UPGRADE_REQUIRED', 403)
    );
    vi.mocked(packages.processPublicApiScormPackageVersionService).mockRejectedValue(
      new AppError('Package not found', 'NOT_FOUND', 404)
    );

    const create = await requestAs('api', ['course:write'], `${course}/activities`, body('POST', { kind: 'scorm' }));
    const process = await requestAs('api', ['course:write'], `${version}/process`, { method: 'POST' });

    expect(create.status).toBe(403);
    expect(await create.json()).toMatchObject({ success: false, code: 'UPGRADE_REQUIRED' });
    expect(process.status).toBe(404);
  });
});
