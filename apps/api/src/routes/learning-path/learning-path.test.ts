import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listOrgLearningPaths: vi.fn(),
  createLearningPathService: vi.fn(),
  getLearningPathDetail: vi.fn(),
  updateLearningPathService: vi.fn(),
  addCoursesToPathService: vi.fn(),
  reorderPathCoursesService: vi.fn(),
  removeCourseFromPathService: vi.fn(),
  passThrough: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/middlewares/learning-path-member', () => ({ learningPathMemberMiddleware: mocks.passThrough }));
vi.mock('@api/middlewares/learning-path-team', () => ({ learningPathTeamMiddleware: mocks.passThrough }));
vi.mock('@api/middlewares/rate-limiter', () => ({ createRateLimiter: () => mocks.passThrough }));
vi.mock('@api/services/learning-path', () => ({
  listOrgLearningPaths: mocks.listOrgLearningPaths,
  createLearningPathService: mocks.createLearningPathService,
  getLearningPathDetail: mocks.getLearningPathDetail,
  updateLearningPathService: mocks.updateLearningPathService,
  addCoursesToPathService: mocks.addCoursesToPathService,
  reorderPathCoursesService: mocks.reorderPathCoursesService,
  removeCourseFromPathService: mocks.removeCourseFromPathService
}));
vi.mock('@api/services/invite-link', () => ({}));
vi.mock('@api/utils/certificate', () => ({}));

import { Hono } from '@api/utils/hono';
import { learningPathRouter } from './learning-path';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const PATH_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';

type Caller = 'session' | 'automationKey';

function createApp(caller: Caller) {
  return new Hono()
    .use('*', async (c, next) => {
      if (caller === 'session') {
        c.set('user', { id: 'user-1' } as never);
        c.set('session', { id: 'session-1' } as never);
        c.set('orgRoles', { [ORG_ID]: 1 });
      } else {
        c.set('automationKey', { type: 'mcp', organizationId: ORG_ID } as never);
        c.set('actorId', 'key-creator-1');
        c.set('orgId', ORG_ID);
      }

      await next();
    })
    .route('/', learningPathRouter);
}

function send(caller: Caller, method: string, path: string, body?: unknown) {
  return createApp(caller).request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

const FORMERLY_KEYED_ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', `/?organizationId=${ORG_ID}`],
  ['POST', '/', { name: 'Path', description: 'About', organizationId: ORG_ID }],
  ['GET', `/${PATH_ID}`],
  ['PUT', `/${PATH_ID}`, { landingPage: { title: 'Learn it all' } }],
  ['POST', `/${PATH_ID}/courses`, { courseIds: [COURSE_ID] }],
  ['PUT', `/${PATH_ID}/courses/order`, { courseIds: [COURSE_ID] }],
  ['DELETE', `/${PATH_ID}/courses/${COURSE_ID}`]
];

describe('internal /learning-path router', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listOrgLearningPaths.mockResolvedValue({ data: [], pagination: {} });
    mocks.updateLearningPathService.mockResolvedValue({ id: PATH_ID });
  });

  it.each(FORMERLY_KEYED_ROUTES)(
    '%s %s rejects automation keys; they use /public-api/v1',
    async (method, path, body) => {
      const response = await send('automationKey', method, path, body);

      expect(response.status).toBe(401);
      for (const service of [
        mocks.listOrgLearningPaths,
        mocks.createLearningPathService,
        mocks.getLearningPathDetail,
        mocks.updateLearningPathService,
        mocks.addCoursesToPathService,
        mocks.reorderPathCoursesService,
        mocks.removeCourseFromPathService
      ]) {
        expect(service).not.toHaveBeenCalled();
      }
    }
  );

  it('a session list needs organizationId', async () => {
    const response = await send('session', 'GET', '/');

    expect(response.status).toBe(400);
    expect(mocks.listOrgLearningPaths).not.toHaveBeenCalled();
  });

  it('a session list runs as the session user in the requested organization', async () => {
    const response = await send('session', 'GET', `/?organizationId=${ORG_ID}&status=published`);

    expect(response.status).toBe(200);
    expect(mocks.listOrgLearningPaths).toHaveBeenCalledWith(
      ORG_ID,
      'user-1',
      { [ORG_ID]: 1 },
      expect.objectContaining({ status: 'published' })
    );
  });

  it('a session create needs organizationId', async () => {
    const response = await send('session', 'POST', '/', { name: 'Path', description: 'About' });

    expect(response.status).toBe(400);
    expect(mocks.createLearningPathService).not.toHaveBeenCalled();
  });

  it('a session update passes every field to the service, which sanitizes the email HTML', async () => {
    const response = await send('session', 'PUT', `/${PATH_ID}`, {
      name: 'Renamed',
      cost: 100,
      welcomeEmailMessage: '<p>Hi</p>'
    });

    expect(response.status).toBe(200);
    expect(mocks.updateLearningPathService).toHaveBeenCalledWith(
      PATH_ID,
      'user-1',
      expect.objectContaining({ name: 'Renamed', cost: 100, welcomeEmailMessage: '<p>Hi</p>' }),
      { [ORG_ID]: 1 }
    );
  });
});
