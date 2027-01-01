import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type { Context, Next } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getMigrationRun, upsertMigrationSourceMap } from '@cio/db/queries/migration';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const state = vi.hoisted(() => ({
  auth: { orgId: '', actorId: '', scopes: ['public_api:*'] as string[], type: 'api' as string },
  uploads: [] as Array<{ Bucket?: string; Key?: string; Body?: unknown; ContentType?: string }>,
  enqueued: [] as Array<{ organizationId: string; runId: string }>,
  failEnqueue: false
}));

vi.mock('@api/middlewares/automation-key-or-oauth', () => ({
  automationKeyOrOAuthMiddleware: async (c: Context, next: Next) => {
    c.set('automationKey', {
      id: 'key',
      organizationId: state.auth.orgId,
      createdByProfileId: state.auth.actorId,
      scopes: state.auth.scopes,
      type: state.auth.type
    } as never);
    c.set('orgId', state.auth.orgId);
    c.set('actorId', state.auth.actorId);
    await next();
  }
}));
vi.mock('@api/middlewares/rate-limiter', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createRateLimiter: () => async (_c: Context, next: Next) => next(),
  createAuthenticationFailureRateLimiter: () => async (_c: Context, next: Next) => next()
}));
vi.mock('@api/services/organization/automation-usage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  assertPublicApiAllowed: async () => 'EARLY_ADOPTER',
  reserveMcpAutomationUsage: async () => 'reservation',
  completeMcpAutomationUsage: async () => undefined,
  releaseMcpAutomationUsage: async () => undefined
}));
vi.mock('@cio/core/config/storage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getStorageConfig: () => ({ bucketDocuments: 'private-documents' })
}));
vi.mock('@cio/core/utils/s3', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  uploadToS3: async (params: (typeof state.uploads)[number]) => {
    state.uploads.push(params);
    return { success: true };
  }
}));
vi.mock('@cio/jobs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  enqueueMigrationRun: async (input: { organizationId: string; runId: string }) => {
    if (state.failEnqueue) throw new Error('queue down');
    state.enqueued.push(input);
    return { jobId: `migration-run-${input.runId}` };
  }
}));
vi.mock('@cio/core/utils/redis/analytics-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateAnalyticsCourseStructure: async () => undefined
}));
vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: async () => undefined
}));

const { v1Router } = await import('@api/routes/v1');
const { Hono } = await import('@api/utils/hono');
const { runMigration } = await import('@cio/core/services/migration/runner');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

const app = new Hono().route('/public-api/v1', v1Router);

type TBody = { success: boolean; data?: any; code?: string; issues?: Array<{ path: string; message: string }> };

describe('migrations API (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let orgId = '';
  let otherOrgId = '';
  let adminId = '';
  let tutorId = '';

  const pkg = (system: string, overrides: Record<string, unknown> = {}) => ({
    formatVersion: 1,
    source: { system },
    courses: [
      {
        sourceId: 'c1',
        title: 'Imported',
        description: '<p>About</p>',
        sections: [{ sourceId: 's1', title: 'Week 1', order: 1 }],
        lessons: [
          {
            sourceId: 'l1',
            sectionSourceId: 's1',
            title: 'Welcome',
            order: 1,
            blocks: [{ type: 'note', html: '<p>Hi</p>' }]
          }
        ],
        exercises: [
          {
            sourceId: 'e1',
            sectionSourceId: 's1',
            title: 'Links',
            order: 2,
            questions: [{ sourceId: 'q1', question: 'Share a link', questionTypeId: 10, points: 1 }]
          }
        ]
      }
    ],
    students: [{ sourceId: 'u1', email: `ada-${suffix}@api.test`, enrollments: [{ courseSourceId: 'c1' }] }],
    ...overrides
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(`/public-api/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
  const get = (path: string) => app.request(`/public-api/v1${path}`);
  const json = async (response: Response) => (await response.json()) as TBody;

  const runsOf = (organizationId: string) =>
    db.select().from(schema.migrationRun).where(eq(schema.migrationRun.organizationId, organizationId));

  const createProfile = async (label: string) => {
    const id = randomUUID();
    userIds.push(id);
    const email = `${label}-${suffix}@api.test`;
    await db.insert(schema.user).values({ id, name: label, email });
    await db.insert(schema.profile).values({ id, fullname: label, username: `${label}-${suffix}`, email });

    return id;
  };

  const createOrg = async (label: string) => {
    const id = randomUUID();
    await db.insert(schema.organization).values({ id, name: label, siteName: `${label}-${suffix}` });
    orgIds.push(id);

    return id;
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.questionType).values({ id: 1, label: 'Radio', typename: 'radio' }).onConflictDoNothing();

    adminId = await createProfile('admin');
    tutorId = await createProfile('tutor');
    orgId = await createOrg('migrations');
    otherOrgId = await createOrg('migrations-other');
    await db.insert(schema.organizationmember).values([
      { organizationId: orgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true },
      { organizationId: orgId, profileId: tutorId, roleId: ROLE.TUTOR, verified: true },
      { organizationId: otherOrgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true }
    ]);
  });

  beforeEach(() => {
    state.auth = { orgId, actorId: adminId, scopes: ['public_api:*'], type: 'api' };
    state.uploads.length = 0;
    state.enqueued.length = 0;
    state.failEnqueue = false;
  });

  afterAll(async () => {
    const groupIds = (
      await db.select({ id: schema.group.id }).from(schema.group).where(inArray(schema.group.organizationId, orgIds))
    ).map((row) => row.id);
    const courseIds = groupIds.length
      ? (
          await db.select({ id: schema.course.id }).from(schema.course).where(inArray(schema.course.groupId, groupIds))
        ).map((row) => row.id)
      : [];
    if (courseIds.length) {
      const lessonIds = (
        await db.select({ id: schema.lesson.id }).from(schema.lesson).where(inArray(schema.lesson.courseId, courseIds))
      ).map((row) => row.id);
      if (lessonIds.length) {
        await db.delete(schema.lessonRevision).where(inArray(schema.lessonRevision.lessonId, lessonIds));
        await db.delete(schema.blockPlacement).where(inArray(schema.blockPlacement.lessonId, lessonIds));
      }
      await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.block).where(inArray(schema.block.organizationId, orgIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('plans a dry run without writing, storing or queueing anything', async () => {
    const response = await post('/migrations', { package: pkg(`dry-${suffix}`), dryRun: true });

    expect(response.status).toBe(200);
    const { data } = await json(response);
    expect(data.courses[0]).toMatchObject({ sourceId: 'c1', action: 'create', counts: { created: 5, updated: 0 } });
    expect(data.courses[0].failedItems).toEqual([expect.objectContaining({ kind: 'question', sourceId: 'q1' })]);
    expect(data.students).toMatchObject({ total: 1, staged: 1, newSeats: 1 });
    expect(await runsOf(orgId)).toEqual([]);
    expect(state.uploads).toEqual([]);
    expect(state.enqueued).toEqual([]);
  });

  it('counts a new seat only for students with a course who are new or have a lapsed invite', async () => {
    const pendingEmail = `pending-${suffix}@api.test`;
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, email: pendingEmail, roleId: ROLE.STUDENT, verified: false });
    await db.insert(schema.organizationInvite).values({
      organizationId: orgId,
      email: pendingEmail,
      roleId: ROLE.STUDENT,
      tokenHash: `expired-${suffix}`,
      createdByProfileId: adminId,
      expiresAt: new Date(Date.now() - 60_000).toISOString()
    });
    const body = pkg(`seats-${suffix}`, {
      students: [
        { sourceId: 'u1', email: `new-${suffix}@api.test`, enrollments: [{ courseSourceId: 'c1' }] },
        { sourceId: 'u2', email: `idle-${suffix}@api.test`, enrollments: [] },
        { sourceId: 'u3', email: pendingEmail, enrollments: [{ courseSourceId: 'c1' }] }
      ]
    });

    const response = await post('/migrations', { package: body, dryRun: true });

    expect(response.status).toBe(200);
    expect((await json(response)).data.students).toMatchObject({ total: 3, staged: 3, newSeats: 2 });
    await db.delete(schema.organizationInvite).where(eq(schema.organizationInvite.tokenHash, `expired-${suffix}`));
  });

  it.each([
    ['a missing format version', { formatVersion: undefined }, 'package.formatVersion'],
    ['a lesson in a section the course lacks', 'bad-section', 'package.courses[0].lessons[0].sectionSourceId'],
    ['a non-https media URL', 'http-media', 'package.courses[0].lessons[0].blocks[0].link'],
    ['a lesson session date', 'lesson-at', 'package.courses[0].lessons[0]']
  ])('rejects %s with 400 and the path of the problem', async (_label, change, path) => {
    const body = pkg(`invalid-${suffix}`) as any;
    if (change === 'bad-section') body.courses[0].lessons[0].sectionSourceId = 'nope';
    else if (change === 'http-media')
      body.courses[0].lessons[0].blocks = [{ type: 'video', link: 'http://example.com/v' }];
    else if (change === 'lesson-at') body.courses[0].lessons[0].lessonAt = '2026-01-01T00:00:00Z';
    else Object.assign(body, change);

    const response = await post('/migrations', { package: body, dryRun: true });

    expect(response.status).toBe(400);
    const result = await json(response);
    expect(result.code).toBe('VALIDATION_ERROR');
    expect(result.issues?.map((issue) => issue.path)).toContain(path);
  });

  it.each([
    ['with a Content-Length', true],
    ['streamed without one', false]
  ])('refuses a body over 5 MB with 413 before validating it, %s', async (_label, withLength) => {
    const oversized = `{"package":${JSON.stringify(pkg(`big-${suffix}`))},"padding":"${'x'.repeat(5 * 1024 * 1024)}"}`;
    const headers: Record<string, string> = withLength
      ? { 'content-length': String(Buffer.byteLength(oversized)) }
      : {};

    const response = await post('/migrations', oversized, headers);

    expect(response.status).toBe(413);
    expect((await json(response)).code).toBe('PAYLOAD_TOO_LARGE');
    expect(await runsOf(orgId)).toEqual([]);
  });

  it('accepts a body just under the limit', async () => {
    const body = `{"package":${JSON.stringify(pkg(`near-${suffix}`))},"dryRun":true,"padding":"${'x'.repeat(4 * 1024 * 1024)}"}`;

    expect((await post('/migrations', body)).status).toBe(200);
  });

  it('refuses keys without migration scopes, and creators who are not org admins', async () => {
    state.auth.scopes = ['course:read'];
    expect((await post('/migrations', { package: pkg(`scope-${suffix}`), dryRun: true })).status).toBe(403);
    expect((await get('/migrations')).status).toBe(403);

    state.auth.scopes = ['migration:read', 'migration:write'];
    expect((await post('/migrations', { package: pkg(`scope-${suffix}`), dryRun: true })).status).toBe(200);

    state.auth.actorId = tutorId;
    expect((await post('/migrations', { package: pkg(`scope-${suffix}`), dryRun: true })).status).toBe(403);
    expect((await get('/migrations')).status).toBe(403);
  });

  it('queues a run, stores the package privately, and the worker can run what was stored', async () => {
    const system = `queue-${suffix}`;
    const response = await post('/migrations', { package: pkg(system) });

    expect(response.status).toBe(202);
    const { data } = await json(response);
    expect(data).toEqual({ migrationId: expect.any(String), status: 'QUEUED' });
    expect(state.enqueued).toEqual([{ organizationId: orgId, runId: data.migrationId }]);
    expect(state.uploads).toHaveLength(1);
    expect(state.uploads[0]).toMatchObject({ Bucket: 'private-documents', ContentType: 'application/json' });
    expect(state.uploads[0]!.Key).toMatch(new RegExp(`^migrations/${orgId}/${data.migrationId}/[0-9a-f-]{36}\\.json$`));

    const run = await getMigrationRun(orgId, data.migrationId);
    expect(run).toMatchObject({ status: 'QUEUED', channel: 'public_api', packageStorageKey: state.uploads[0]!.Key });
    expect((run?.plan as { courses: unknown[] }).courses).toHaveLength(1);

    const detail = await json(await get(`/migrations/${data.migrationId}`));
    expect(detail.data).not.toHaveProperty('packageStorageKey');
    expect(JSON.stringify(detail.data)).not.toContain(state.uploads[0]!.Key!);

    const finished = await runMigration({
      organizationId: orgId,
      runId: data.migrationId,
      loadPackage: async () => JSON.parse(String(state.uploads[0]!.Body))
    });
    expect(finished?.status).toBe('PARTIAL');
  });

  it('returns the same run for a repeated idempotency key and 409 for another package with it', async () => {
    const system = `idem-${suffix}`;
    const key = `key-${suffix}`;
    const first = await json(await post('/migrations', { package: pkg(system), idempotencyKey: key }));

    const again = await post('/migrations', { package: pkg(system) }, { 'Idempotency-Key': key });
    expect(again.status).toBe(202);
    expect((await json(again)).data.migrationId).toBe(first.data.migrationId);
    expect(state.enqueued).toHaveLength(1);

    const changed = pkg(system);
    changed.courses[0]!.title = 'Changed';
    const conflict = await post('/migrations', { package: changed, idempotencyKey: key });
    expect(conflict.status).toBe(409);
    expect((await json(conflict)).code).toBe('IDEMPOTENCY_KEY_REUSED');

    const mismatch = await post(
      '/migrations',
      { package: pkg(system), idempotencyKey: key },
      { 'Idempotency-Key': 'other' }
    );
    expect(mismatch.status).toBe(400);
  });

  it('answers two concurrent requests with the same key with one run, and refuses a second active run', async () => {
    const system = `race-${suffix}`;
    const key = `race-key-${suffix}`;
    const responses = await Promise.all([
      post('/migrations', { package: pkg(system), idempotencyKey: key }),
      post('/migrations', { package: pkg(system), idempotencyKey: key })
    ]);

    expect(responses.map((response) => response.status)).toEqual([202, 202]);
    const ids = await Promise.all(responses.map(async (response) => (await json(response)).data.migrationId));
    expect(ids[0]).toBe(ids[1]);

    const active = await post('/migrations', { package: pkg(system), idempotencyKey: `${key}-2` });
    expect(active.status).toBe(409);
    expect((await json(active)).code).toBe('MIGRATION_RUN_ACTIVE');
  });

  it('marks the run FAILED and frees the source when the job cannot be queued', async () => {
    const system = `down-${suffix}`;
    state.failEnqueue = true;

    const response = await post('/migrations', { package: pkg(system) });

    expect(response.status).toBe(503);
    const [run] = (await runsOf(orgId)).filter((row) => row.sourceSystem === system);
    expect(run?.status).toBe('FAILED');
    state.failEnqueue = false;
    expect((await post('/migrations', { package: pkg(system) })).status).toBe(202);
  });

  it('cancels a queued run once', async () => {
    const { data } = await json(await post('/migrations', { package: pkg(`cancel-${suffix}`) }));

    const cancelled = await post(`/migrations/${data.migrationId}/cancel`, {});
    expect(cancelled.status).toBe(200);
    expect((await json(cancelled)).data.cancelRequestedAt).not.toBeNull();
    expect((await post(`/migrations/${data.migrationId}/cancel`, {})).status).toBe(409);
  });

  it('pages mappings of the run source system and keeps other organizations out', async () => {
    const system = `maps-${suffix}`;
    const { data } = await json(await post('/migrations', { package: pkg(system) }));
    for (const sourceId of ['a', 'b', 'c']) {
      await upsertMigrationSourceMap(orgId, {
        sourceSystem: system,
        sourceKind: 'lesson',
        sourceId,
        targetKind: 'lesson',
        targetId: randomUUID(),
        contentHash: 'h',
        runId: data.migrationId
      });
    }

    const page = await json(await get(`/migrations/${data.migrationId}/mappings?limit=2&sourceKind=lesson`));
    expect(page.data.map((row: { sourceId: string }) => row.sourceId)).toEqual(['a', 'b']);
    expect((page as unknown as { pagination: { total: number } }).pagination.total).toBe(3);

    const own = await json(await get('/migrations?limit=100'));
    expect(own.data.map((row: { id: string }) => row.id)).toContain(data.migrationId);
    expect(own.data[0]).not.toHaveProperty('plan');

    state.auth.orgId = otherOrgId;
    expect((await get(`/migrations/${data.migrationId}`)).status).toBe(404);
    expect((await get(`/migrations/${data.migrationId}/mappings`)).status).toBe(404);
    expect((await post(`/migrations/${data.migrationId}/cancel`, {})).status).toBe(404);
    expect((await json(await get('/migrations'))).data).toEqual([]);
    expect((await get('/migrations/not-a-uuid')).status).toBe(400);
  });
});
