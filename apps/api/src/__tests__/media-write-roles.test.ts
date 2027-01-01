import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

import { ROLE } from '@cio/utils/constants';

const service = vi.hoisted(() => vi.fn());
const withVideoMakerDetails = vi.hoisted(() => vi.fn());
const teaching = vi.hoisted(() => ({
  isCourseTeacherInOrg: vi.fn(),
  isCourseTeamMemberOrOrgAdmin: vi.fn(),
  getCourseIdOfAssetTarget: vi.fn(),
  listAssetUsagesByAsset: vi.fn()
}));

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

vi.mock('@cio/db/queries/group', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isCourseTeacherInOrg: teaching.isCourseTeacherInOrg,
  isCourseTeamMemberOrOrgAdmin: teaching.isCourseTeamMemberOrOrgAdmin
}));
vi.mock('@cio/db/queries/assets', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCourseIdOfAssetTarget: teaching.getCourseIdOfAssetTarget,
  listAssetUsagesByAsset: teaching.listAssetUsagesByAsset
}));

vi.mock('@api/services/lesson-video/library', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withVideoMakerDetails
}));

import { jobsRouter } from '@api/routes/jobs/jobs';
import { assetsRouter } from '@api/routes/organization/assets';
import { Hono } from '@api/utils/hono';

const ASSET_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_WRITES = ['POST /assets/:assetId/hls/cookie'];
/** Handled, or refused for its body, which the guard comes before. */
const PAST_THE_GUARD = [200, 201, 202, 400];
const ORG_TEAM_WRITES = ['POST /jobs/media/asset/:assetId/transcribe'];
const TARGET = { targetType: 'lesson', targetId: LESSON_ID, slotType: 'lesson_video' };
const USAGE_ID = '33333333-3333-4333-8333-333333333333';
const NEW_ASSET = { kind: 'video', provider: 'youtube', sourceUrl: 'https://youtu.be/abc', isExternal: true };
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
  (route) => !route.startsWith('GET ') && ![...STUDENT_WRITES, ...ADMIN_WRITES, ...ORG_TEAM_WRITES].includes(route)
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
    withVideoMakerDetails.mockReset().mockImplementation(async (_orgId: string, assets: unknown[]) => assets);
    teaching.isCourseTeacherInOrg.mockReset().mockResolvedValue(false);
    teaching.isCourseTeamMemberOrOrgAdmin.mockReset().mockResolvedValue(false);
    teaching.getCourseIdOfAssetTarget.mockReset().mockResolvedValue('course-1');
    teaching.listAssetUsagesByAsset.mockReset().mockResolvedValue([]);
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

  it.each(teamWrites)('%s is for people who teach', async (route) => {
    expect((await send(route, ROLE.STUDENT)).status).toBe(403);
    expect((await send(route, null)).status).toBe(403);
    expect(service).not.toHaveBeenCalled();

    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.TUTOR)).status);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.ADMIN)).status);

    teaching.isCourseTeacherInOrg.mockResolvedValue(true);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.STUDENT)).status);
    expect(teaching.isCourseTeacherInOrg).toHaveBeenLastCalledWith('org-1', 'profile-1');
  });

  it.each(teamWrites)('%s stays closed to someone who left the organization, whatever they taught', async (route) => {
    teaching.isCourseTeacherInOrg.mockResolvedValue(true);

    expect((await send(route, null)).status).toBe(403);
    expect(service).not.toHaveBeenCalled();
  });

  it.each(ORG_TEAM_WRITES)('%s stays for organization admins and tutors', async (route) => {
    teaching.isCourseTeacherInOrg.mockResolvedValue(true);

    expect((await send(route, ROLE.STUDENT)).status).toBe(403);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.TUTOR)).status);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.ADMIN)).status);
  });

  it.each(ADMIN_WRITES)('%s stays for admins only', async (route) => {
    teaching.isCourseTeacherInOrg.mockResolvedValue(true);

    expect((await send(route, ROLE.STUDENT)).status).toBe(403);
    expect((await send(route, ROLE.TUTOR)).status).toBe(403);
    expect(PAST_THE_GUARD).toContain((await send(route, ROLE.ADMIN)).status);
  });

  it.each([ROLE.ADMIN, ROLE.TUTOR])('lets role %i edit, attach and detach', async (roleId) => {
    expect((await send('PUT /assets/:assetId', roleId, { title: 'Renamed' })).status).toBe(200);
    expect((await send('POST /assets/:assetId/attach', roleId, TARGET)).status).toBe(201);
    expect((await send('POST /assets/:assetId/detach', roleId, TARGET)).status).toBe(200);
    expect(service).toHaveBeenCalledTimes(3);
    expect(teaching.getCourseIdOfAssetTarget).not.toHaveBeenCalled();
  });

  it.each([ROLE.ADMIN, ROLE.TUTOR, ROLE.STUDENT])(
    'gives role %i the teaching view of a file they edited',
    async (roleId) => {
      teaching.isCourseTeacherInOrg.mockResolvedValue(true);

      expect((await send('PUT /assets/:assetId', roleId, { title: 'Renamed' })).status).toBe(200);
      expect(withVideoMakerDetails).toHaveBeenCalledWith('org-1', [{}], 'team');
    }
  );

  describe('someone who only teaches courses', () => {
    const attachments = [
      { route: 'POST /assets/:assetId/attach', body: TARGET },
      { route: 'POST /assets/create-and-attach', body: { asset: NEW_ASSET, attach: TARGET } },
      { route: 'POST /assets/:assetId/detach', body: TARGET },
      { route: 'POST /assets/:assetId/detach', body: { usageId: USAGE_ID } }
    ];

    beforeEach(() => {
      teaching.isCourseTeacherInOrg.mockResolvedValue(true);
      teaching.listAssetUsagesByAsset.mockResolvedValue([{ id: USAGE_ID, ...TARGET }]);
    });

    it('may edit media', async () => {
      expect((await send('PUT /assets/:assetId', ROLE.STUDENT, { title: 'Renamed' })).status).toBe(200);
      expect(service).toHaveBeenCalledTimes(1);
    });

    it.each(attachments)('may $route in a course they teach ($body)', async ({ route, body }) => {
      teaching.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);

      expect((await send(route, ROLE.STUDENT, body)).status).toBeLessThan(300);
      expect(teaching.getCourseIdOfAssetTarget).toHaveBeenCalledWith('org-1', {
        targetType: 'lesson',
        targetId: LESSON_ID
      });
      expect(teaching.isCourseTeamMemberOrOrgAdmin).toHaveBeenCalledWith('course-1', 'profile-1');
      expect(service).toHaveBeenCalledTimes(1);
    });

    it.each(attachments)('may not $route in another course ($body)', async ({ route, body }) => {
      expect((await send(route, ROLE.STUDENT, body)).status).toBe(403);
      expect(service).not.toHaveBeenCalled();
    });

    it.each(attachments)('may not $route where no course is found ($body)', async ({ route, body }) => {
      teaching.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);
      teaching.getCourseIdOfAssetTarget.mockResolvedValue(null);

      expect((await send(route, ROLE.STUDENT, body)).status).toBe(403);
      expect(service).not.toHaveBeenCalled();
    });

    it('is held to the target of the usage id, not to one sent beside it', async () => {
      teaching.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);
      teaching.listAssetUsagesByAsset.mockResolvedValue([{ id: USAGE_ID, targetType: 'activity', targetId: 'other' }]);

      await send('POST /assets/:assetId/detach', ROLE.STUDENT, { usageId: USAGE_ID, ...TARGET });

      expect(teaching.getCourseIdOfAssetTarget).toHaveBeenCalledWith('org-1', {
        targetType: 'activity',
        targetId: 'other'
      });
    });
  });

  it('still lets a student play a video and read its captions', async () => {
    service.mockResolvedValue({ token: 'token', cookieName: 'hls', maxAgeSeconds: 900, expiresAt: 'later' });

    expect((await send('POST /assets/:assetId/hls/cookie', ROLE.STUDENT)).status).toBe(200);
    expect((await send('GET /assets/:assetId/transcript', ROLE.STUDENT)).status).toBe(200);
    expect((await send('GET /assets/:assetId', ROLE.STUDENT)).status).toBe(200);
  });
});
