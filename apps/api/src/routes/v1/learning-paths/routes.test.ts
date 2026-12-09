import { beforeEach, describe, expect, it, vi } from 'vitest';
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
  getPublicApiLearningPathInviteLinkService: vi.fn(),
  createPublicApiLearningPathInviteLinkService: vi.fn(),
  setPublicApiLearningPathInviteLinkRevokedService: vi.fn()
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
  getPublicApiLearningPathInviteLinkService: mocks.getPublicApiLearningPathInviteLinkService,
  createPublicApiLearningPathInviteLinkService: mocks.createPublicApiLearningPathInviteLinkService,
  setPublicApiLearningPathInviteLinkRevokedService: mocks.setPublicApiLearningPathInviteLinkRevokedService
}));

import { AppError, ErrorCodes } from '@api/utils/errors';
import { v1LearningPathsRouter } from './index';

const PATH_ID = '22222222-2222-4222-8222-222222222222';
const INVITE_LINK = {
  id: '33333333-3333-4333-8333-333333333333',
  token: 'tok',
  inviteLink: 'https://app.test/invite/r/tok',
  isRevoked: false,
  joinCount: 0,
  lastUsedAt: null
};

function createTestApp() {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('orgId', 'org-1');
      c.set('actorId', 'actor-1');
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
      { name: 'Renamed' }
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

  describe('invite link', () => {
    it('GET returns null when no link was created', async () => {
      mocks.getPublicApiLearningPathInviteLinkService.mockResolvedValue(null);

      const response = await createTestApp().request(`/${PATH_ID}/invite-link`);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, data: null });
      expect(mocks.getPublicApiLearningPathInviteLinkService).toHaveBeenCalledWith('org-1', 'actor-1', {
        pathId: PATH_ID
      });
    });

    it('POST creates or returns the link', async () => {
      mocks.createPublicApiLearningPathInviteLinkService.mockResolvedValue(INVITE_LINK);

      const response = await createTestApp().request(`/${PATH_ID}/invite-link`, { method: 'POST' });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, data: INVITE_LINK });
      expect(mocks.createPublicApiLearningPathInviteLinkService).toHaveBeenCalledWith('org-1', 'actor-1', {
        pathId: PATH_ID
      });
    });

    it('PATCH passes isRevoked through', async () => {
      mocks.setPublicApiLearningPathInviteLinkRevokedService.mockResolvedValue({ ...INVITE_LINK, isRevoked: true });

      const response = await createTestApp().request(`/${PATH_ID}/invite-link`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isRevoked: true })
      });

      expect(response.status).toBe(200);
      expect(mocks.setPublicApiLearningPathInviteLinkRevokedService).toHaveBeenCalledWith(
        'org-1',
        'actor-1',
        { pathId: PATH_ID },
        { isRevoked: true }
      );
    });

    it('PATCH without isRevoked is a 400 and changes nothing', async () => {
      const response = await createTestApp().request(`/${PATH_ID}/invite-link`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({})
      });

      expect(response.status).toBe(400);
      expect(mocks.setPublicApiLearningPathInviteLinkRevokedService).not.toHaveBeenCalled();
    });

    it('a path id that is not a uuid is a 400', async () => {
      const response = await createTestApp().request('/not-a-uuid/invite-link', { method: 'POST' });

      expect(response.status).toBe(400);
      expect(mocks.createPublicApiLearningPathInviteLinkService).not.toHaveBeenCalled();
    });

    it('maps a path from another organization to 404', async () => {
      mocks.createPublicApiLearningPathInviteLinkService.mockRejectedValue(
        new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404)
      );

      const response = await createTestApp().request(`/${PATH_ID}/invite-link`, { method: 'POST' });

      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ success: false, code: ErrorCodes.LEARNING_PATH_NOT_FOUND });
    });

    it('maps a key creator who is not on the path team to 403', async () => {
      mocks.getPublicApiLearningPathInviteLinkService.mockRejectedValue(
        new AppError(
          'Only assigned tutors or organization admins can manage this learning path',
          ErrorCodes.UNAUTHORIZED,
          403
        )
      );

      const response = await createTestApp().request(`/${PATH_ID}/invite-link`);

      expect(response.status).toBe(403);
    });
  });
});
