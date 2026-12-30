import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { ROLE } from '@cio/utils/constants';

const service = vi.hoisted(() => vi.fn());

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (c: Context, next: Next) => {
    const roleId = c.req.header('x-test-role');
    c.set('user', { id: 'profile-1' });
    c.set('orgRoles', roleId ? { 'org-1': Number(roleId) } : { 'org-2': 1 });
    await next();
  }
}));
vi.mock('@api/services/assets', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();

  return Object.fromEntries(Object.keys(original).map((name) => [name, service]));
});
vi.mock('@api/services/jobs', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();

  return Object.fromEntries(Object.keys(original).map((name) => [name, service]));
});

import { jobsRouter } from '@api/routes/jobs/jobs';
import { assetsRouter } from '@api/routes/organization/assets';
import { Hono } from '@api/utils/hono';

const ASSET_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_WRITES = ['POST /assets/:assetId/hls/cookie'];
/** Handled, or refused for its body, which the guard comes before. */
const PAST_THE_GUARD = [200, 201, 202, 400];
const ADMIN_WRITES = ['DELETE /assets/:assetId', 'PUT /assets/:assetId/transcript'];

const guards = JSON.parse(readFileSync(join(__dirname, 'route-guards.manifest.json'), 'utf8')) as Record<
  string,
  string
>;
const app = new Hono().route('/assets', assetsRouter).route('/jobs', jobsRouter);

const allRoutes = Object.keys(guards).flatMap((route) => {
  const [file, method, path] = route.split(' ');
  if (method === 'MOUNT') return [];
  if (file === 'organization/assets.ts') return [`${method} /assets${path === '/' ? '' : path}`];
  if (file === 'jobs/jobs.ts') return [`${method} /jobs${path}`];

  return [];
});
const teamWrites = allRoutes.filter(
  (route) => !route.startsWith('GET ') && !STUDENT_WRITES.includes(route) && !ADMIN_WRITES.includes(route)
);

async function send(route: string, roleId: number | null, body: object = {}) {
  const [method, path] = route.split(' ');
  const url = path.replace(':assetId', ASSET_ID).replace(':jobId', 'job-1');
  const headers: Record<string, string> = { 'cio-org-id': 'org-1', 'content-type': 'application/json' };
  if (roleId) headers['x-test-role'] = String(roleId);

  return app.request(url, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body) });
}

describe('who may change media', () => {
  beforeEach(() => {
    service.mockReset();
    service.mockResolvedValue({});
  });

  it('covers editing, attaching and detaching', () => {
    expect(teamWrites).toEqual(
      expect.arrayContaining([
        'PUT /assets/:assetId',
        'POST /assets/:assetId/attach',
        'POST /assets/:assetId/detach',
        'POST /assets/create-and-attach'
      ])
    );
  });

  it.each(teamWrites)('%s is for admins and tutors only', async (route) => {
    expect((await send(route, ROLE.STUDENT)).status).toBe(403);
    expect((await send(route, null)).status).toBe(403);
    expect(service).not.toHaveBeenCalled();

    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.TUTOR)).status);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.ADMIN)).status);
  });

  it.each(ADMIN_WRITES)('%s stays for admins only', async (route) => {
    expect((await send(route, ROLE.STUDENT)).status).toBe(403);
    expect((await send(route, ROLE.TUTOR)).status).toBe(403);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.ADMIN)).status);
  });

  it.each([ROLE.ADMIN, ROLE.TUTOR])('lets role %i edit, attach and detach', async (roleId) => {
    const usage = { targetType: 'lesson', targetId: LESSON_ID, slotType: 'lesson_video' };

    expect((await send('PUT /assets/:assetId', roleId, { title: 'Renamed' })).status).toBe(200);
    expect((await send('POST /assets/:assetId/attach', roleId, usage)).status).toBe(201);
    expect((await send('POST /assets/:assetId/detach', roleId, usage)).status).toBe(200);
    expect(service).toHaveBeenCalledTimes(3);
  });

  it('still lets a student play a video and read its captions', async () => {
    service.mockResolvedValue({ token: 'token', cookieName: 'hls', maxAgeSeconds: 900, expiresAt: 'later' });

    expect((await send('POST /assets/:assetId/hls/cookie', ROLE.STUDENT)).status).toBe(200);
    expect((await send('GET /assets/:assetId/transcript', ROLE.STUDENT)).status).toBe(200);
    expect((await send('GET /assets/:assetId', ROLE.STUDENT)).status).toBe(200);
  });
});
