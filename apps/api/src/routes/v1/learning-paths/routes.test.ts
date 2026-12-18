import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSpecs } from 'hono-openapi';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  listLearningPathsService: vi.fn(),
  getLearningPathService: vi.fn(),
  createPublicApiLearningPathService: vi.fn(),
  updatePublicApiLearningPathService: vi.fn(),
  deletePublicApiLearningPathService: vi.fn(),
  addCoursesToPublicApiLearningPathService: vi.fn(),
  reorderPublicApiPathCoursesService: vi.fn(),
  removeCourseFromPublicApiPathService: vi.fn(),
  listPublicApiLearningPathMembersService: vi.fn(),
  listPublicApiAvailablePathCoursesService: vi.fn(),
  addPublicApiLearningPathMembersService: vi.fn(),
  getPublicApiLearningPathMemberService: vi.fn(),
  updatePublicApiLearningPathMemberRoleService: vi.fn(),
  removePublicApiLearningPathMemberService: vi.fn(),
  getPublicApiLearningPathBulkEnrollmentService: vi.fn(),
  getPublicApiLearningPathInviteLinkService: vi.fn(),
  createPublicApiLearningPathInviteLinkService: vi.fn(),
  setPublicApiLearningPathInviteLinkRevokedService: vi.fn(),
  getPublicApiLearningPathAnalyticsService: vi.fn(),
  listPublicApiLearningPathCertificatesService: vi.fn(),
  downloadPublicApiLearningPathCertificateService: vi.fn(),
  getPublicApiLearningPathCertificateDetailsService: vi.fn(),
  revokePublicApiLearningPathCertificateService: vi.fn(),
  reinstatePublicApiLearningPathCertificateService: vi.fn(),
  updatePublicApiLearningPathCertificateMetadataService: vi.fn()
}));

vi.mock('@api/services/v1/learning-paths', () => ({
  listLearningPathsService: mocks.listLearningPathsService,
  getLearningPathService: mocks.getLearningPathService,
  createPublicApiLearningPathService: mocks.createPublicApiLearningPathService,
  updatePublicApiLearningPathService: mocks.updatePublicApiLearningPathService,
  deletePublicApiLearningPathService: mocks.deletePublicApiLearningPathService,
  addCoursesToPublicApiLearningPathService: mocks.addCoursesToPublicApiLearningPathService,
  reorderPublicApiPathCoursesService: mocks.reorderPublicApiPathCoursesService,
  removeCourseFromPublicApiPathService: mocks.removeCourseFromPublicApiPathService,
  listPublicApiLearningPathMembersService: mocks.listPublicApiLearningPathMembersService,
  listPublicApiAvailablePathCoursesService: mocks.listPublicApiAvailablePathCoursesService,
  addPublicApiLearningPathMembersService: mocks.addPublicApiLearningPathMembersService,
  getPublicApiLearningPathMemberService: mocks.getPublicApiLearningPathMemberService,
  updatePublicApiLearningPathMemberRoleService: mocks.updatePublicApiLearningPathMemberRoleService,
  removePublicApiLearningPathMemberService: mocks.removePublicApiLearningPathMemberService,
  getPublicApiLearningPathBulkEnrollmentService: mocks.getPublicApiLearningPathBulkEnrollmentService,
  getPublicApiLearningPathInviteLinkService: mocks.getPublicApiLearningPathInviteLinkService,
  createPublicApiLearningPathInviteLinkService: mocks.createPublicApiLearningPathInviteLinkService,
  setPublicApiLearningPathInviteLinkRevokedService: mocks.setPublicApiLearningPathInviteLinkRevokedService,
  getPublicApiLearningPathAnalyticsService: mocks.getPublicApiLearningPathAnalyticsService,
  listPublicApiLearningPathCertificatesService: mocks.listPublicApiLearningPathCertificatesService,
  downloadPublicApiLearningPathCertificateService: mocks.downloadPublicApiLearningPathCertificateService,
  getPublicApiLearningPathCertificateDetailsService: mocks.getPublicApiLearningPathCertificateDetailsService,
  revokePublicApiLearningPathCertificateService: mocks.revokePublicApiLearningPathCertificateService,
  reinstatePublicApiLearningPathCertificateService: mocks.reinstatePublicApiLearningPathCertificateService,
  updatePublicApiLearningPathCertificateMetadataService: mocks.updatePublicApiLearningPathCertificateMetadataService
}));

import { v1LearningPathsRouter } from './index';

const PATH_ID = '22222222-2222-4222-8222-222222222222';
const SHORT_ID = 'AbC123Xy';
const MEMBER_ID = '33333333-3333-4333-8333-333333333333';
const PROFILE_ID = '44444444-4444-4444-8444-444444444444';
const CERTIFICATE_ID = '55555555-5555-4555-8555-555555555555';

function addResult(overrides: { mode: 'completed' | 'queued'; requested: number; jobId?: string }) {
  return {
    members: [],
    jobId: null,
    enrolled: null,
    invited: null,
    failed: null,
    skippedStaffInviteEmails: null,
    ...overrides
  };
}

function json(method: string, body: unknown) {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

function createTestApp(keyScopes: string[] = []) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('orgId', 'org-1');
      c.set('actorId', 'actor-1');
      c.set('automationKey', { id: 'key-1', scopes: keyScopes } as never);
      await next();
    })
    .route('/', v1LearningPathsRouter);
}

describe('v1 learning-paths routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCH updates a path', async () => {
    mocks.updatePublicApiLearningPathService.mockResolvedValue({ id: PATH_ID, name: 'Renamed' });

    const response = await createTestApp().request(`/${PATH_ID}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Renamed' })
    });

    expect(response.status).toBe(200);
    expect(mocks.updatePublicApiLearningPathService).toHaveBeenCalledWith(
      'org-1',
      'actor-1',
      { pathId: PATH_ID },
      { name: 'Renamed' },
      expect.objectContaining({ eventSource: expect.any(String) })
    );
  });

  it.each([
    { keyScopes: ['learning_path:write'], publishCourses: false },
    { keyScopes: ['learning_path:write', 'course:write'], publishCourses: true },
    { keyScopes: ['public_api:*'], publishCourses: true }
  ])('PATCH publishes the path courses only for a key that may publish courses: $keyScopes', async (scenario) => {
    mocks.updatePublicApiLearningPathService.mockResolvedValue({ id: PATH_ID, isPublished: true });

    const response = await createTestApp(scenario.keyScopes).request(
      `/${PATH_ID}`,
      json('PATCH', { isPublished: true })
    );

    expect(response.status).toBe(200);
    expect(mocks.updatePublicApiLearningPathService).toHaveBeenCalledWith(
      'org-1',
      'actor-1',
      { pathId: PATH_ID },
      { isPublished: true },
      expect.objectContaining({ publishCourses: scenario.publishCourses })
    );
  });

  it('PUT no longer updates a path', async () => {
    const response = await createTestApp().request(`/${PATH_ID}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Renamed' })
    });

    expect(response.status).toBe(404);
    expect(mocks.updatePublicApiLearningPathService).not.toHaveBeenCalled();
  });

  it('PATCH with no fields is rejected by the empty-update refine', async () => {
    const response = await createTestApp().request(`/${PATH_ID}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(400);
    expect(mocks.updatePublicApiLearningPathService).not.toHaveBeenCalled();
  });

  it('GET members pages with page, limit, search and roleId', async () => {
    mocks.listPublicApiLearningPathMembersService.mockResolvedValue({
      data: [{ id: 'm-1' }],
      pagination: { page: 2, limit: 10, total: 1, totalPages: 1 }
    });

    const response = await createTestApp().request(`/${PATH_ID}/members?page=2&limit=10&search=ada&roleId=3`);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.listPublicApiLearningPathMembersService).toHaveBeenCalledWith(
      'org-1',
      'actor-1',
      { pathId: PATH_ID },
      { page: 2, limit: 10, search: 'ada', roleId: 3 }
    );
    expect(body).toEqual({
      success: true,
      data: [{ id: 'm-1' }],
      pagination: { page: 2, limit: 10, total: 1, totalPages: 1 }
    });
  });

  it('the removed students endpoint is gone', async () => {
    const response = await createTestApp().request(`/${PATH_ID}/students`);

    expect(response.status).toBe(404);
    expect(mocks.listPublicApiLearningPathMembersService).not.toHaveBeenCalled();
  });

  it('list responses carry no extra query key', async () => {
    mocks.listLearningPathsService.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
    });

    const response = await createTestApp().request('/');
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
    });
    expect(body).not.toHaveProperty('query');
  });

  describe('short path ids', () => {
    it('GET and PATCH accept the 8-character id from the dashboard URL', async () => {
      mocks.getLearningPathService.mockResolvedValue({ id: PATH_ID });
      mocks.updatePublicApiLearningPathService.mockResolvedValue({ id: PATH_ID });

      expect((await createTestApp().request(`/${SHORT_ID}`)).status).toBe(200);
      expect((await createTestApp().request(`/${SHORT_ID}`, json('PATCH', { name: 'X' }))).status).toBe(200);
      expect(mocks.getLearningPathService).toHaveBeenCalledWith('org-1', 'actor-1', { pathId: SHORT_ID });
    });

    it('GET answers 404 when the path is hidden from a student member while unpublished', async () => {
      const { AppError, ErrorCodes } = await import('@api/utils/errors');
      mocks.getLearningPathService.mockRejectedValue(
        new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404)
      );

      const response = await createTestApp().request(`/${PATH_ID}`);
      const body = await response.json();

      expect(response.status).toBe(404);
      expect(body).toMatchObject({ success: false, code: ErrorCodes.LEARNING_PATH_NOT_FOUND });
    });

    it.each(['not-a-path', 'AbC123X', 'AbC123Xy9', 'AbC-23Xy'])('rejects %s', async (pathId) => {
      const response = await createTestApp().request(`/${pathId}`);

      expect(response.status).toBe(400);
      expect(mocks.getLearningPathService).not.toHaveBeenCalled();
    });
  });

  describe('list filters', () => {
    it('passes status, enrollment, completion, sort and order through', async () => {
      mocks.listLearningPathsService.mockResolvedValue({ data: [], pagination: {} });

      const response = await createTestApp().request(
        '/?status=published&enrollment=50%2B&completion=high&sort=courses&order=asc'
      );

      expect(response.status).toBe(200);
      expect(mocks.listLearningPathsService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        expect.objectContaining({
          status: 'published',
          enrollment: '50+',
          completion: 'high',
          sort: 'courses',
          order: 'asc'
        })
      );
    });

    it('rejects an unknown filter value', async () => {
      const response = await createTestApp().request('/?status=archived');

      expect(response.status).toBe(400);
    });
  });

  describe('PATCH settings', () => {
    it('accepts slug, currency, welcome email and certificate', async () => {
      mocks.updatePublicApiLearningPathService.mockResolvedValue({ id: PATH_ID });
      const body = {
        slug: 'data-skills-2027',
        currency: 'NGN',
        welcomeEmailMessage: null,
        certificate: { isDownloadable: true, design: { templateId: 'classique' } }
      };

      const response = await createTestApp().request(`/${PATH_ID}`, json('PATCH', body));

      expect(response.status).toBe(200);
      expect(mocks.updatePublicApiLearningPathService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID },
        body,
        expect.objectContaining({ eventSource: expect.any(String) })
      );
    });

    it.each([
      ['an invalid currency', { currency: 'EUR' }],
      ['an uppercase slug', { slug: 'Data-Skills' }],
      ['a slug with spaces', { slug: 'data skills' }],
      ['an empty slug', { slug: '' }],
      ['a welcome email over 20000 characters', { welcomeEmailMessage: 'x'.repeat(20001) }]
    ])('rejects %s', async (_label, body) => {
      const response = await createTestApp().request(`/${PATH_ID}`, json('PATCH', body));

      expect(response.status).toBe(400);
      expect(mocks.updatePublicApiLearningPathService).not.toHaveBeenCalled();
    });

    it('returns the plan gate as 403 UPGRADE_REQUIRED', async () => {
      const { AppError, ErrorCodes } = await import('@api/utils/errors');
      mocks.updatePublicApiLearningPathService.mockRejectedValue(
        new AppError('Certificates require a plan with certificates enabled', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      const response = await createTestApp().request(
        `/${PATH_ID}`,
        json('PATCH', { certificate: { isDownloadable: true } })
      );
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body).toMatchObject({ success: false, code: ErrorCodes.UPGRADE_REQUIRED });
    });

    it('returns a taken slug as 409', async () => {
      const { AppError, ErrorCodes } = await import('@api/utils/errors');
      mocks.updatePublicApiLearningPathService.mockRejectedValue(
        new AppError('A learning path with this URL slug already exists', ErrorCodes.LEARNING_PATH_SLUG_TAKEN, 409)
      );

      const response = await createTestApp().request(`/${PATH_ID}`, json('PATCH', { slug: 'taken' }));

      expect(response.status).toBe(409);
    });
  });

  describe('members', () => {
    it('answers 201 for an add that ran in the request', async () => {
      mocks.addPublicApiLearningPathMembersService.mockResolvedValue(addResult({ mode: 'completed', requested: 1 }));

      const response = await createTestApp().request(
        `/${PATH_ID}/members`,
        json('POST', { members: [{ profileId: PROFILE_ID, roleId: 3 }] })
      );

      expect(response.status).toBe(201);
      expect(mocks.addPublicApiLearningPathMembersService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID },
        { members: [{ profileId: PROFILE_ID, roleId: 3 }], sendEmail: true }
      );
    });

    it('answers 202 with the job id for a queued add', async () => {
      mocks.addPublicApiLearningPathMembersService.mockResolvedValue(
        addResult({ mode: 'queued', jobId: 'job-1', requested: 51 })
      );
      const members = Array.from({ length: 51 }, (_, index) => ({ email: `p${index}@test.dev`, roleId: 3 }));

      const response = await createTestApp().request(`/${PATH_ID}/members`, json('POST', { members }));
      const body = await response.json();

      expect(response.status).toBe(202);
      expect(body).toEqual({ success: true, data: addResult({ mode: 'queued', jobId: 'job-1', requested: 51 }) });
    });

    it.each([
      ['an empty list', { members: [] }],
      ['a member with neither profileId nor email', { members: [{ roleId: 3 }] }],
      ['an admin role', { members: [{ email: 'a@test.dev', roleId: 1 }] }],
      ['a bad email', { members: [{ email: 'nope', roleId: 3 }] }],
      [
        'more than 1000 people',
        { members: Array.from({ length: 1001 }, (_, index) => ({ email: `p${index}@test.dev`, roleId: 3 })) }
      ]
    ])('rejects %s', async (_label, body) => {
      const response = await createTestApp().request(`/${PATH_ID}/members`, json('POST', body));

      expect(response.status).toBe(400);
      expect(mocks.addPublicApiLearningPathMembersService).not.toHaveBeenCalled();
    });

    it('polls a queued add with pollCount', async () => {
      mocks.getPublicApiLearningPathBulkEnrollmentService.mockResolvedValue({ job: { id: 'job-1' }, nextPollMs: 1000 });

      const response = await createTestApp().request(`/${PATH_ID}/bulk-enrollment/job-1?pollCount=2`);

      expect(response.status).toBe(200);
      expect(mocks.getPublicApiLearningPathBulkEnrollmentService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID, jobId: 'job-1' },
        { pollCount: 2 }
      );
    });

    it('reads, re-roles and removes a member by member id', async () => {
      mocks.getPublicApiLearningPathMemberService.mockResolvedValue({ member: { id: MEMBER_ID }, courses: [] });
      mocks.updatePublicApiLearningPathMemberRoleService.mockResolvedValue({ id: MEMBER_ID, roleId: 2 });
      mocks.removePublicApiLearningPathMemberService.mockResolvedValue({ id: MEMBER_ID });
      const params = { pathId: PATH_ID, memberId: MEMBER_ID };

      expect((await createTestApp().request(`/${PATH_ID}/members/${MEMBER_ID}`)).status).toBe(200);
      expect(
        (await createTestApp().request(`/${PATH_ID}/members/${MEMBER_ID}`, json('PATCH', { roleId: 2 }))).status
      ).toBe(200);
      expect((await createTestApp().request(`/${PATH_ID}/members/${MEMBER_ID}`, { method: 'DELETE' })).status).toBe(
        200
      );

      expect(mocks.getPublicApiLearningPathMemberService).toHaveBeenCalledWith('org-1', 'actor-1', params);
      expect(mocks.updatePublicApiLearningPathMemberRoleService).toHaveBeenCalledWith('org-1', 'actor-1', params, {
        roleId: 2
      });
      expect(mocks.removePublicApiLearningPathMemberService).toHaveBeenCalledWith('org-1', 'actor-1', params);
    });

    it('rejects a role other than student or tutor', async () => {
      const response = await createTestApp().request(`/${PATH_ID}/members/${MEMBER_ID}`, json('PATCH', { roleId: 1 }));

      expect(response.status).toBe(400);
      expect(mocks.updatePublicApiLearningPathMemberRoleService).not.toHaveBeenCalled();
    });

    it('rejects a member id that is not a uuid', async () => {
      const response = await createTestApp().request(`/${PATH_ID}/members/not-a-uuid`);

      expect(response.status).toBe(400);
    });

    it('passes the status filter through on the member list', async () => {
      mocks.listPublicApiLearningPathMembersService.mockResolvedValue({ data: [], pagination: {}, enrolledTotal: 4 });

      const response = await createTestApp().request(`/${PATH_ID}/members?status=COMPLETED`);
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.enrolledTotal).toBe(4);
      expect(mocks.listPublicApiLearningPathMembersService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID },
        expect.objectContaining({ status: 'COMPLETED' })
      );
    });
  });

  describe('invite link, analytics, available courses and certificates', () => {
    it('routes each endpoint to its service', async () => {
      mocks.getPublicApiLearningPathInviteLinkService.mockResolvedValue(null);
      mocks.createPublicApiLearningPathInviteLinkService.mockResolvedValue({ id: 'link-1' });
      mocks.setPublicApiLearningPathInviteLinkRevokedService.mockResolvedValue({ id: 'link-1' });
      mocks.getPublicApiLearningPathAnalyticsService.mockResolvedValue({});
      mocks.listPublicApiAvailablePathCoursesService.mockResolvedValue({ items: [], pagination: {} });
      mocks.listPublicApiLearningPathCertificatesService.mockResolvedValue({ items: [], pagination: {} });

      const getLink = await createTestApp().request(`/${PATH_ID}/invite-link`);
      expect(getLink.status).toBe(200);
      expect(await getLink.json()).toEqual({ success: true, data: null });
      expect((await createTestApp().request(`/${PATH_ID}/invite-link`, { method: 'POST' })).status).toBe(200);
      expect(
        (await createTestApp().request(`/${PATH_ID}/invite-link`, json('PATCH', { isRevoked: true }))).status
      ).toBe(200);
      const analytics = await createTestApp().request(`/${PATH_ID}/analytics`);
      expect(analytics.status).toBe(200);
      expect(analytics.headers.get('cache-control')).toBe('private, no-store');
      expect((await createTestApp().request(`/${PATH_ID}/available-courses?limit=50`)).status).toBe(200);
      expect((await createTestApp().request(`/${PATH_ID}/certificates?search=ada`)).status).toBe(200);

      expect(mocks.setPublicApiLearningPathInviteLinkRevokedService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID },
        { isRevoked: true }
      );
      expect(mocks.listPublicApiAvailablePathCoursesService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID },
        { page: 1, limit: 50 }
      );
    });

    it('caps the available courses page size at 50', async () => {
      const response = await createTestApp().request(`/${PATH_ID}/available-courses?limit=51`);

      expect(response.status).toBe(400);
    });

    it('streams a certificate file with its content type', async () => {
      mocks.downloadPublicApiLearningPathCertificateService.mockResolvedValue({
        file: new Uint8Array([1, 2, 3]),
        format: 'png',
        pathName: 'Data Skills'
      });

      const response = await createTestApp().request(`/${PATH_ID}/certificates/${MEMBER_ID}/download?format=png`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
      expect(response.headers.get('content-disposition')).toBe('attachment; filename="certificate-data-skills.png"');
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    });
  });

  describe('certificate management', () => {
    const certificateBase = `/${PATH_ID}/certificates/${CERTIFICATE_ID}`;
    const params = { pathId: PATH_ID, certificateId: CERTIFICATE_ID };
    const action = { certificateId: CERTIFICATE_ID, status: 'valid', revokedAt: null, metadata: null };

    it('returns the details of a certificate', async () => {
      mocks.getPublicApiLearningPathCertificateDetailsService.mockResolvedValue({ id: CERTIFICATE_ID });

      const response = await createTestApp().request(certificateBase);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, data: { id: CERTIFICATE_ID } });
      expect(mocks.getPublicApiLearningPathCertificateDetailsService).toHaveBeenCalledWith('org-1', 'actor-1', params);
    });

    it('revokes with a reason and the key creator as actor', async () => {
      mocks.revokePublicApiLearningPathCertificateService.mockResolvedValue({ ...action, status: 'revoked' });

      const response = await createTestApp().request(
        `${certificateBase}/revoke`,
        json('POST', { reason: 'Issued by mistake', note: 'duplicate' })
      );

      expect(response.status).toBe(200);
      expect(mocks.revokePublicApiLearningPathCertificateService).toHaveBeenCalledWith('org-1', 'actor-1', params, {
        reason: 'Issued by mistake',
        note: 'duplicate'
      });
    });

    it('rejects a revoke without a reason before any service call', async () => {
      const response = await createTestApp().request(`${certificateBase}/revoke`, json('POST', {}));

      expect(response.status).toBe(400);
      expect(mocks.revokePublicApiLearningPathCertificateService).not.toHaveBeenCalled();
    });

    it('rejects a certificate id that is not a uuid', async () => {
      const response = await createTestApp().request(`/${PATH_ID}/certificates/not-a-uuid/reinstate`, {
        method: 'POST'
      });

      expect(response.status).toBe(400);
      expect(mocks.reinstatePublicApiLearningPathCertificateService).not.toHaveBeenCalled();
    });

    it('reinstates a certificate', async () => {
      mocks.reinstatePublicApiLearningPathCertificateService.mockResolvedValue(action);

      const response = await createTestApp().request(`${certificateBase}/reinstate`, { method: 'POST' });

      expect(response.status).toBe(200);
      expect(mocks.reinstatePublicApiLearningPathCertificateService).toHaveBeenCalledWith('org-1', 'actor-1', params);
    });

    it('saves metadata, and rejects more than five keys', async () => {
      mocks.updatePublicApiLearningPathCertificateMetadataService.mockResolvedValue(action);
      const tooMany = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((key) => [key, 'v']));

      const saved = await createTestApp().request(
        `${certificateBase}/metadata`,
        json('PUT', { metadata: { cohort: '2026' } })
      );
      const rejected = await createTestApp().request(`${certificateBase}/metadata`, json('PUT', { metadata: tooMany }));

      expect(saved.status).toBe(200);
      expect(rejected.status).toBe(400);
      expect(mocks.updatePublicApiLearningPathCertificateMetadataService).toHaveBeenCalledOnce();
    });
  });

  describe('OpenAPI tags', () => {
    it('places every operation under its learning path tag, with path analytics under Academy', async () => {
      const spec = await generateSpecs(new Hono().route('/public-api/v1/learning-paths', v1LearningPathsRouter));
      const paths = spec.paths as Record<string, Record<string, { tags?: string[] }>>;
      const tagsByOperation = Object.fromEntries(
        Object.entries(paths).flatMap(([path, operations]) =>
          Object.entries(operations).map(([method, operation]) => [`${method.toUpperCase()} ${path}`, operation.tags])
        )
      );
      const base = '/public-api/v1/learning-paths';

      expect(tagsByOperation).toEqual({
        [`GET ${base}`]: ['Learning Paths'],
        [`POST ${base}`]: ['Learning Paths'],
        [`GET ${base}/{pathId}`]: ['Learning Paths'],
        [`PATCH ${base}/{pathId}`]: ['Learning Paths'],
        [`DELETE ${base}/{pathId}`]: ['Learning Paths'],
        [`GET ${base}/{pathId}/available-courses`]: ['Learning Path Courses'],
        [`POST ${base}/{pathId}/courses`]: ['Learning Path Courses'],
        [`PUT ${base}/{pathId}/courses/order`]: ['Learning Path Courses'],
        [`DELETE ${base}/{pathId}/courses/{courseId}`]: ['Learning Path Courses'],
        [`GET ${base}/{pathId}/members`]: ['Learning Path Members'],
        [`POST ${base}/{pathId}/members`]: ['Learning Path Members'],
        [`GET ${base}/{pathId}/bulk-enrollment/{jobId}`]: ['Learning Path Members'],
        [`GET ${base}/{pathId}/members/{memberId}`]: ['Learning Path Members'],
        [`PATCH ${base}/{pathId}/members/{memberId}`]: ['Learning Path Members'],
        [`DELETE ${base}/{pathId}/members/{memberId}`]: ['Learning Path Members'],
        [`GET ${base}/{pathId}/invite-link`]: ['Learning Path Invites'],
        [`POST ${base}/{pathId}/invite-link`]: ['Learning Path Invites'],
        [`PATCH ${base}/{pathId}/invite-link`]: ['Learning Path Invites'],
        [`GET ${base}/{pathId}/analytics`]: ['Academy'],
        [`GET ${base}/{pathId}/certificates`]: ['Learning Path Certificates'],
        [`GET ${base}/{pathId}/certificates/{memberId}/download`]: ['Learning Path Certificates'],
        [`GET ${base}/{pathId}/certificates/{certificateId}`]: ['Learning Path Certificates'],
        [`POST ${base}/{pathId}/certificates/{certificateId}/revoke`]: ['Learning Path Certificates'],
        [`POST ${base}/{pathId}/certificates/{certificateId}/reinstate`]: ['Learning Path Certificates'],
        [`PUT ${base}/{pathId}/certificates/{certificateId}/metadata`]: ['Learning Path Certificates']
      });
    });

    it('documents that a student member gets 404 for an unpublished path', async () => {
      const spec = await generateSpecs(new Hono().route('/public-api/v1/learning-paths', v1LearningPathsRouter));
      const paths = spec.paths as Record<
        string,
        Record<string, { responses: Record<string, { description?: string }> }>
      >;
      const notFound = paths['/public-api/v1/learning-paths/{pathId}'].get.responses['404'];

      expect(notFound.description).toContain('unpublished');
      expect(notFound.description).toContain('student members');
    });

    it('declares both the 201 and 202 member add shapes', async () => {
      const spec = await generateSpecs(new Hono().route('/public-api/v1/learning-paths', v1LearningPathsRouter));
      const paths = spec.paths as Record<string, Record<string, { responses: Record<string, { content?: unknown }> }>>;
      const responses = paths['/public-api/v1/learning-paths/{pathId}/members'].post.responses;

      expect(responses['201'].content).toBeDefined();
      expect(responses['202'].content).toBeDefined();
    });
  });
});
