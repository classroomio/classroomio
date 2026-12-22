import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

const mocks = vi.hoisted(() => ({
  getUserEnrolled: vi.fn(),
  getRecommendedLearningPaths: vi.fn()
}));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (c: Context, next: Next) => {
    c.set('user', { id: 'profile-1' });
    await next();
  }
}));

vi.mock('@api/middlewares/org-member', () => ({
  orgMemberMiddleware: async (_c: Context, next: Next) => next()
}));

vi.mock('@api/services/organization', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/organization')>()),
  getUserEnrolled: mocks.getUserEnrolled,
  getRecommendedLearningPaths: mocks.getRecommendedLearningPaths
}));

import { organizationRouter } from './organization';

function requestEnrolled(query = '') {
  return organizationRouter.request(`/enrolled${query}`, { headers: { 'cio-org-id': 'org-1' } });
}

describe('GET /organization/enrolled', () => {
  beforeEach(() => {
    mocks.getUserEnrolled.mockReset();
    mocks.getUserEnrolled.mockResolvedValue({
      items: [{ kind: 'learning_path', data: { id: 'path-1' } }],
      total: 25,
      counts: {
        byStatus: { notStarted: 5, inProgress: 20 },
        byKind: { course: 20, learningPath: 5 }
      }
    });
  });

  it('defaults to the first page of 12 and returns the envelope', async () => {
    const response = await requestEnrolled();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.getUserEnrolled).toHaveBeenCalledWith('org-1', 'profile-1', {
      page: 1,
      limit: 12,
      status: 'all',
      kind: 'all',
      sort: 'recent'
    });
    expect(body).toEqual({
      success: true,
      data: [{ kind: 'learning_path', data: { id: 'path-1' } }],
      pagination: { page: 1, limit: 12, total: 25, totalPages: 3 },
      counts: {
        byStatus: { notStarted: 5, inProgress: 20 },
        byKind: { course: 20, learningPath: 5 }
      }
    });
  });

  it('passes page, limit, status, kind and a trimmed search through', async () => {
    const response = await requestEnrolled('?page=3&limit=10&status=in_progress&kind=course&search=%20excel%20');
    const body = await response.json();

    expect(mocks.getUserEnrolled).toHaveBeenCalledWith('org-1', 'profile-1', {
      page: 3,
      limit: 10,
      status: 'in_progress',
      kind: 'course',
      search: 'excel',
      sort: 'recent'
    });
    expect(body.pagination).toEqual({ page: 3, limit: 10, total: 25, totalPages: 3 });
  });

  it('passes the sort and order through, and leaves a missing order to the sort', async () => {
    await requestEnrolled('?sort=name&order=desc');
    expect(mocks.getUserEnrolled).toHaveBeenLastCalledWith(
      'org-1',
      'profile-1',
      expect.objectContaining({ sort: 'name', order: 'desc' })
    );

    await requestEnrolled('?sort=progress');
    const [, , query] = mocks.getUserEnrolled.mock.lastCall!;
    expect(query).toMatchObject({ sort: 'progress' });
    expect(query).not.toHaveProperty('order');
  });

  it.each([
    '?limit=51',
    '?limit=0',
    '?page=0',
    '?page=abc',
    '?status=archived',
    '?kind=cohort',
    '?status=completed',
    '?sort=deadline',
    '?order=up',
    `?search=${'x'.repeat(201)}`
  ])('rejects %s', async (query) => {
    const response = await requestEnrolled(query);

    expect(response.status).toBe(400);
    expect(mocks.getUserEnrolled).not.toHaveBeenCalled();
  });
});

describe('GET /organization/learning-paths/recommended', () => {
  beforeEach(() => {
    mocks.getRecommendedLearningPaths.mockReset();
    mocks.getRecommendedLearningPaths.mockResolvedValue({
      data: [{ id: 'path-1', name: 'Onboarding' }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      catalogTotal: 4
    });
  });

  it("asks for the caller's own recommendations and returns the catalog total", async () => {
    const response = await organizationRouter.request('/learning-paths/recommended?limit=3&search=%20onb%20', {
      headers: { 'cio-org-id': 'org-1' }
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.getRecommendedLearningPaths).toHaveBeenCalledWith('org-1', 'profile-1', {
      page: 1,
      limit: 3,
      search: 'onb'
    });
    expect(body).toEqual({
      success: true,
      data: [{ id: 'path-1', name: 'Onboarding' }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      catalogTotal: 4
    });
  });

  it.each(['?limit=101', '?page=0'])('rejects %s', async (query) => {
    const response = await organizationRouter.request(`/learning-paths/recommended${query}`, {
      headers: { 'cio-org-id': 'org-1' }
    });

    expect(response.status).toBe(400);
    expect(mocks.getRecommendedLearningPaths).not.toHaveBeenCalled();
  });
});
