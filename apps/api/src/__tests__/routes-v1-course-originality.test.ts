import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/v1/courses/originality', () => ({
  getExerciseOriginalityClustersService: vi.fn(),
  getExerciseOriginalityService: vi.fn(),
  getExerciseOriginalitySettingsService: vi.fn(),
  getSubmissionOriginalityService: vi.fn(),
  getSubmissionOriginalitySourceService: vi.fn(),
  recheckExerciseOriginalityService: vi.fn(),
  recheckSubmissionOriginalityService: vi.fn(),
  reviewSubmissionOriginalityService: vi.fn(),
  updateExerciseOriginalitySettingsService: vi.fn()
}));
vi.mock('@api/services/v1/organization/originality', () => ({
  getPublicApiOriginalitySettingsService: vi.fn(),
  updatePublicApiOriginalitySettingsService: vi.fn()
}));

import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  getExerciseOriginalityClustersService,
  getExerciseOriginalityService,
  getExerciseOriginalitySettingsService,
  getSubmissionOriginalityService,
  getSubmissionOriginalitySourceService,
  recheckExerciseOriginalityService,
  recheckSubmissionOriginalityService,
  reviewSubmissionOriginalityService,
  updateExerciseOriginalitySettingsService
} from '@api/services/v1/courses/originality';
import {
  getPublicApiOriginalitySettingsService,
  updatePublicApiOriginalitySettingsService
} from '@api/services/v1/organization/originality';
import { getPublicApiRouteScope } from '@api/middlewares/public-api-scopes';
import { resolveMcpToolNameForRequest } from '@api/middlewares/v1-mcp-usage';
import { v1CoursesRouter } from '@api/routes/v1/courses';
import { v1OrganizationRouter } from '@api/routes/v1/organization';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const SUBMISSION_ID = '22222222-2222-4222-8222-222222222222';
const EXERCISE_ID = '33333333-3333-4333-8333-333333333333';
const MATCH_ID = '44444444-4444-4444-8444-444444444444';
const submissionParams = { courseId: COURSE_ID, submissionId: SUBMISSION_ID };
const exerciseParams = { courseId: COURSE_ID, exerciseId: EXERCISE_ID };
const submissionPath = `/courses/${COURSE_ID}/submissions/${SUBMISSION_ID}/originality`;
const exercisePath = `/courses/${COURSE_ID}/exercises/${EXERCISE_ID}`;

const app = new Hono()
  .use('*', async (c, next) => {
    c.set('orgId', 'org-1');
    c.set('actorId', 'actor-1');
    await next();
  })
  .route('/courses', v1CoursesRouter)
  .route('/organization', v1OrganizationRouter);

const jsonRequest = (method: string, body: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body)
});

describe('v1 Originality routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the submission report', async () => {
    vi.mocked(getSubmissionOriginalityService).mockResolvedValue({ check: null } as never);

    const response = await app.request(submissionPath);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { check: null } });
    expect(getSubmissionOriginalityService).toHaveBeenCalledWith('org-1', 'actor-1', submissionParams);
  });

  it('returns a matched source', async () => {
    vi.mocked(getSubmissionOriginalitySourceService).mockResolvedValue({ matchId: MATCH_ID } as never);

    const response = await app.request(`${submissionPath}/sources/${MATCH_ID}`);

    expect(response.status).toBe(200);
    expect(getSubmissionOriginalitySourceService).toHaveBeenCalledWith('org-1', 'actor-1', {
      ...submissionParams,
      matchId: MATCH_ID
    });
  });

  it('queues a submission recheck with 202', async () => {
    vi.mocked(recheckSubmissionOriginalityService).mockResolvedValue({ checkId: 'check-1' } as never);

    const response = await app.request(`${submissionPath}/checks`, { method: 'POST' });

    expect(response.status).toBe(202);
    expect(recheckSubmissionOriginalityService).toHaveBeenCalledWith('org-1', 'actor-1', submissionParams);
  });

  it('passes a review to the service', async () => {
    vi.mocked(reviewSubmissionOriginalityService).mockResolvedValue({ checkId: 'check-1' } as never);

    const response = await app.request(submissionPath, jsonRequest('PATCH', { reviewStatus: 'no_concern' }));

    expect(response.status).toBe(200);
    expect(reviewSubmissionOriginalityService).toHaveBeenCalledWith('org-1', 'actor-1', submissionParams, {
      reviewStatus: 'no_concern'
    });
  });

  it.each([{}, { reviewStatus: 'plagiarised' }, { reviewStatus: 'no_concern', grade: 0 }])(
    'rejects the review %j with 400',
    async (body) => {
      const response = await app.request(submissionPath, jsonRequest('PATCH', body));

      expect(response.status).toBe(400);
      expect(reviewSubmissionOriginalityService).not.toHaveBeenCalled();
    }
  );

  it('returns the exercise overview and queues an exercise recheck', async () => {
    vi.mocked(getExerciseOriginalityService).mockResolvedValue({ enabled: true } as never);
    vi.mocked(recheckExerciseOriginalityService).mockResolvedValue({ exerciseId: EXERCISE_ID, queued: true });

    const overview = await app.request(`${exercisePath}/originality`);
    const recheck = await app.request(`${exercisePath}/originality/checks`, { method: 'POST' });

    expect(overview.status).toBe(200);
    expect(recheck.status).toBe(202);
    expect(getExerciseOriginalityService).toHaveBeenCalledWith('org-1', 'actor-1', exerciseParams);
    expect(recheckExerciseOriginalityService).toHaveBeenCalledWith('org-1', 'actor-1', exerciseParams);
  });

  it('returns the exercise clusters', async () => {
    const clusters = { status: 'engine_unavailable', clusters: [] };
    vi.mocked(getExerciseOriginalityClustersService).mockResolvedValue(clusters as never);

    const response = await app.request(`${exercisePath}/originality/clusters`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: clusters });
    expect(getExerciseOriginalityClustersService).toHaveBeenCalledWith('org-1', 'actor-1', exerciseParams);
  });

  it('rejects a clusters request for an exercise id that is not a uuid', async () => {
    const response = await app.request(`/courses/${COURSE_ID}/exercises/not-a-uuid/originality/clusters`);

    expect(response.status).toBe(400);
    expect(getExerciseOriginalityClustersService).not.toHaveBeenCalled();
  });

  it('answers 429 when the exercise was rechecked moments ago', async () => {
    vi.mocked(recheckExerciseOriginalityService).mockRejectedValue(
      new AppError('Too soon', ErrorCodes.INTEGRITY_RECHECK_RATE_LIMITED, 429)
    );

    const response = await app.request(`${exercisePath}/originality/checks`, { method: 'POST' });

    expect(response.status).toBe(429);
    expect((await response.json()).code).toBe('INTEGRITY_RECHECK_RATE_LIMITED');
  });

  it('reads and updates exercise settings, passing only the sent fields', async () => {
    vi.mocked(getExerciseOriginalitySettingsService).mockResolvedValue({ overrides: {} } as never);
    vi.mocked(updateExerciseOriginalitySettingsService).mockResolvedValue({ overrides: {} } as never);

    const read = await app.request(`${exercisePath}/originality-settings`);
    const write = await app.request(
      `${exercisePath}/originality-settings`,
      jsonRequest('PATCH', { enabled: null, referenceText: 'Use this outline' })
    );

    expect(read.status).toBe(200);
    expect(write.status).toBe(200);
    expect(updateExerciseOriginalitySettingsService).toHaveBeenCalledWith('org-1', 'actor-1', exerciseParams, {
      enabled: null,
      referenceText: 'Use this outline'
    });
  });

  it('passes the web source and writing process overrides of an exercise', async () => {
    vi.mocked(updateExerciseOriginalitySettingsService).mockResolvedValue({ overrides: {} } as never);

    const write = await app.request(
      `${exercisePath}/originality-settings`,
      jsonRequest('PATCH', { webSourcesEnabled: false, processEvidenceEnabled: true })
    );
    const clear = await app.request(
      `${exercisePath}/originality-settings`,
      jsonRequest('PATCH', { webSourcesEnabled: null })
    );

    expect(write.status).toBe(200);
    expect(clear.status).toBe(200);
    expect(updateExerciseOriginalitySettingsService).toHaveBeenNthCalledWith(1, 'org-1', 'actor-1', exerciseParams, {
      webSourcesEnabled: false,
      processEvidenceEnabled: true
    });
    expect(updateExerciseOriginalitySettingsService).toHaveBeenNthCalledWith(2, 'org-1', 'actor-1', exerciseParams, {
      webSourcesEnabled: null
    });
  });

  it.each([
    {},
    { enabled: 'yes' },
    { studentVisibility: 'everyone' },
    { unknown: true },
    { processEvidenceEnabled: null },
    { webSourcesEnabled: 'off' }
  ])('rejects the exercise settings %j with 400', async (body) => {
    const response = await app.request(`${exercisePath}/originality-settings`, jsonRequest('PATCH', body));

    expect(response.status).toBe(400);
    expect(updateExerciseOriginalitySettingsService).not.toHaveBeenCalled();
  });

  it('reads and updates the organization settings', async () => {
    vi.mocked(getPublicApiOriginalitySettingsService).mockResolvedValue({ settings: {} } as never);
    vi.mocked(updatePublicApiOriginalitySettingsService).mockResolvedValue({ settings: {} } as never);

    const read = await app.request('/organization/originality-settings');
    const write = await app.request(
      '/organization/originality-settings',
      jsonRequest('PATCH', { enabled: true, retentionMonths: 24 })
    );

    expect(read.status).toBe(200);
    expect(write.status).toBe(200);
    expect(updatePublicApiOriginalitySettingsService).toHaveBeenCalledWith('org-1', 'actor-1', {
      enabled: true,
      retentionMonths: 24
    });
  });

  it('passes the paraphrase, web source and writing process switches of the organization', async () => {
    vi.mocked(updatePublicApiOriginalitySettingsService).mockResolvedValue({ settings: {} } as never);
    const body = { paraphraseEnabled: false, webSourcesEnabled: true, processEvidenceEnabled: true };

    const response = await app.request('/organization/originality-settings', jsonRequest('PATCH', body));

    expect(response.status).toBe(200);
    expect(updatePublicApiOriginalitySettingsService).toHaveBeenCalledWith('org-1', 'actor-1', body);
  });

  it.each([
    {},
    { retentionMonths: 0 },
    { minMatchWords: 4 },
    { corpusScope: 'global' },
    { aiIndicator: true },
    { webSourcesEnabled: null },
    { paraphraseEnabled: 'yes' }
  ])('rejects the organization settings %j with 400', async (body) => {
    const response = await app.request('/organization/originality-settings', jsonRequest('PATCH', body));

    expect(response.status).toBe(400);
    expect(updatePublicApiOriginalitySettingsService).not.toHaveBeenCalled();
  });

  it('passes UPGRADE_REQUIRED through as 403', async () => {
    vi.mocked(updatePublicApiOriginalitySettingsService).mockRejectedValue(
      new AppError('Originality requires the Enterprise plan', ErrorCodes.UPGRADE_REQUIRED, 403)
    );

    const response = await app.request('/organization/originality-settings', jsonRequest('PATCH', { enabled: true }));

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('UPGRADE_REQUIRED');
  });
});

describe('v1 Originality scopes and MCP tools', () => {
  const api = (path: string) => `/public-api/v1${path}`;

  it.each([
    ['GET', submissionPath, 'course:submission:read', 'get_submission_originality'],
    ['PATCH', submissionPath, 'course:submission:write', 'review_submission_originality'],
    ['POST', `${submissionPath}/checks`, 'course:submission:write', 'recheck_submission_originality'],
    ['GET', `${submissionPath}/sources/${MATCH_ID}`, 'course:submission:read', 'get_submission_originality_source'],
    ['GET', `${exercisePath}/originality`, 'course:submission:read', 'get_exercise_originality_overview'],
    ['GET', `${exercisePath}/originality/clusters`, 'course:submission:read', 'get_exercise_originality_clusters'],
    ['POST', `${exercisePath}/originality/checks`, 'course:submission:write', 'recheck_exercise_originality'],
    ['GET', `${exercisePath}/originality-settings`, 'course:exercise:read', 'get_exercise_originality_settings'],
    ['PATCH', `${exercisePath}/originality-settings`, 'course:exercise:write', 'update_exercise_originality_settings'],
    ['GET', '/organization/originality-settings', 'organization:read', 'get_originality_settings'],
    ['PATCH', '/organization/originality-settings', 'organization:write', 'update_originality_settings']
  ])('%s %s needs %s and meters as %s', (method, path, scope, tool) => {
    expect(getPublicApiRouteScope(method, api(path))).toBe(scope);
    expect(resolveMcpToolNameForRequest(method, api(path))).toBe(tool);
  });

  it('leaves the other exercise routes on the exercise scopes', () => {
    expect(getPublicApiRouteScope('GET', api(exercisePath))).toBe('course:exercise:read');
    expect(getPublicApiRouteScope('PUT', api(exercisePath))).toBe('course:exercise:write');
  });
});
