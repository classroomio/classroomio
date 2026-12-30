import { beforeEach, describe, expect, it, vi } from 'vitest';

const digDeeper = vi.hoisted(() => ({ isEnabled: false }));

vi.mock('@cio/utils/constants/lesson-video', () => ({
  get IS_DIG_DEEPER_ENABLED() {
    return digDeeper.isEnabled;
  }
}));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (c: { json: (body: unknown, status: 401) => Response }) => c.json({ success: false }, 401)
}));

import { courseDigDeeperRouter } from '@api/routes/course/dig-deeper';
import { lessonDigDeeperRouter } from '@api/routes/course/lesson-dig-deeper';
import { Hono } from '@api/utils/hono';

const app = new Hono()
  .route('/course/:courseId/lesson/:lessonId/dig-deeper', lessonDigDeeperRouter)
  .route('/course/:courseId/dig-deeper', courseDigDeeperRouter);

const id = '8f8f4a52-6c1f-4c58-9d0a-0d6f7f1d2c3b';
const lessonPath = `/course/${id}/lesson/${id}/dig-deeper`;
const coursePath = `/course/${id}/dig-deeper`;

const ROUTES = [
  ['GET', lessonPath],
  ['GET', `${lessonPath}/suggestions`],
  ['POST', `${lessonPath}/questions`],
  ['POST', `${lessonPath}/questions/${id}/video`],
  ['GET', `${lessonPath}/added/${id}`],
  ['GET', coursePath],
  ['PUT', coursePath],
  ['POST', `${coursePath}/questions/${id}/review`],
  ['PUT', `${coursePath}/follow-ups/${id}`],
  ['DELETE', `${coursePath}/follow-ups/${id}`]
];

describe('the Dig deeper switch', () => {
  beforeEach(() => {
    digDeeper.isEnabled = false;
  });

  it('is tested on every route', () => {
    const routes = app.routes.filter(({ method }) => method !== 'ALL').map(({ method, path }) => `${method} ${path}`);

    expect(new Set(routes).size).toBe(ROUTES.length);
  });

  it.each(ROUTES)('answers %s %s like an unknown path while it is off', async (method, path) => {
    const response = await app.request(path, { method });
    const unknown = await app.request('/course/nothing-here', { method });

    expect(response.status).toBe(404);
    expect(await response.text()).toBe(await unknown.text());
  });

  it.each(ROUTES)('lets %s %s reach its own checks while it is on', async (method, path) => {
    digDeeper.isEnabled = true;

    expect((await app.request(path, { method })).status).toBe(401);
  });
});
