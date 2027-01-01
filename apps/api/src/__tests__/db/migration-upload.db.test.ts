import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import type { Context, Next } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  claimMigrationUploads,
  getMigrationRun,
  getMigrationUploads,
  listMigrationRunUploads
} from '@cio/db/queries/migration';
import * as schema from '@cio/db/schema';
import { ENABLED_QUESTION_TYPE_REGISTRY } from '@cio/question-types';
import { ROLE } from '@cio/utils/constants';
import { resolveUploadLimits } from '@cio/utils/config/upload-limits';

import { gzipSync } from 'node:zlib';

import { tarGz, zip } from '../fixtures/migration-archives';

const state = vi.hoisted(() => ({
  auth: { orgId: '', actorId: '', scopes: ['public_api:*'] as string[], type: 'api' as string },
  objects: new Map<string, Buffer>(),
  contentTypes: new Map<string, string>(),
  presigned: [] as Array<{ key: string; bucket: string; contentType: string; contentLength?: number }>,
  analyses: [] as Array<{ organizationId: string; runId: string }>,
  runs: [] as Array<{ organizationId: string; runId: string }>,
  limitEnv: {} as Record<string, string>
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
vi.mock('@cio/core/config/upload-limits', async () => {
  const { resolveUploadLimits } = await import('@cio/utils/config/upload-limits');

  return { getUploadLimits: () => resolveUploadLimits(state.limitEnv) };
});
vi.mock('@cio/core/config/storage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getStorageConfig: () => ({
    endpoint: 'https://storage.test',
    region: 'us-east-1',
    accessKeyId: 'test',
    secretAccessKey: 'test',
    forcePathStyle: true,
    bucketVideos: 'private-videos',
    bucketDocuments: 'private-documents',
    bucketMedia: 'public-media',
    mediaPublicBaseUrl: 'https://media.test/',
    presignUploadExpiresSeconds: 3600,
    presignDownloadExpiresSeconds: 3600
  })
}));
vi.mock('@cio/core/utils/s3', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  uploadToS3: async (params: {
    Bucket: string;
    Key: string;
    ContentType?: string;
    Body: string | AsyncIterable<Buffer>;
  }) => {
    if (params.ContentType) state.contentTypes.set(`${params.Bucket}/${params.Key}`, params.ContentType);
    const chunks: Buffer[] = [];
    if (typeof params.Body === 'string') chunks.push(Buffer.from(params.Body));
    else for await (const chunk of params.Body) chunks.push(chunk);
    state.objects.set(`${params.Bucket}/${params.Key}`, Buffer.concat(chunks));
    return { success: true };
  },
  headS3ObjectSize: async (bucket: string, key: string) => state.objects.get(`${bucket}/${key}`)?.length ?? null,
  headS3Object: async (bucket: string, key: string) => {
    const object = state.objects.get(`${bucket}/${key}`);
    return object ? { size: object.length, contentType: state.contentTypes.get(`${bucket}/${key}`) ?? null } : null;
  },
  generateUploadPresignedUrl: async (key: string, bucket: string, contentType: string, contentLength?: number) => {
    state.presigned.push({ key, bucket, contentType, contentLength });
    return `https://storage.test/${bucket}/${key}?signed`;
  }
}));
vi.mock('@cio/jobs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  enqueueMigrationAnalysis: async (input: { organizationId: string; runId: string }) => {
    state.analyses.push(input);
    return { jobId: `migration-analysis-${input.runId}` };
  },
  enqueueMigrationRun: async (input: { organizationId: string; runId: string }) => {
    state.runs.push(input);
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
const { analyzeMigrationUpload, finishExhaustedMigrationAnalysis } = await import(
  '@cio/core/services/migration/analyze'
);
const { openMigrationUpload } = await import('@cio/core/services/migration/archive');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

const app = new Hono().route('/public-api/v1', v1Router);

type TBody = { success: boolean; data?: any; code?: string; error?: string };

describe('migration uploads (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let dir = '';
  let orgId = '';
  let otherOrgId = '';
  let adminId = '';
  let tutorId = '';

  const pkg = (system: string, lessons = 1, noteBytes = 10) => ({
    formatVersion: 1,
    source: { system },
    courses: [
      {
        sourceId: 'c1',
        title: 'Uploaded',
        description: 'About',
        sections: [],
        lessons: Array.from({ length: lessons }, (_, index) => ({
          sourceId: `l${index + 1}`,
          title: `Lesson ${index + 1}`,
          order: index + 1,
          blocks: [{ sourceId: `b${index + 1}`, type: 'note', html: `<p>${'a'.repeat(noteBytes)}</p>` }]
        })),
        exercises: []
      }
    ],
    students: [{ sourceId: 'u1', email: `grace-${suffix}@upload.test`, enrollments: [{ courseSourceId: 'c1' }] }]
  });

  const post = (path: string, body: unknown) =>
    app.request(`/public-api/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  const json = async (response: Response) => (await response.json()) as TBody;

  /** Reserves an upload and puts the bytes where the presigned PUT would. */
  const upload = async (bytes: Buffer | string, fileName = 'export.json') => {
    const content = Buffer.from(bytes);
    const response = await post('/migrations/uploads', { fileName, fileSize: content.length });
    expect(response.status).toBe(201);
    const { data } = await json(response);
    state.objects.set(`private-documents/${state.presigned.at(-1)!.key}`, content);

    return data.uploadId as string;
  };

  const download = async (key: string) => {
    const filePath = join(dir, randomUUID());
    await writeFile(filePath, state.objects.get(`private-documents/${key}`)!);

    return { filePath, dispose: () => rm(filePath, { force: true }) };
  };

  const createRun = async (uploads: string | string[], extra: Record<string, unknown> = {}) => {
    const response = await post('/migrations', { uploadIds: ([] as string[]).concat(uploads), ...extra });
    expect(response.status).toBe(202);

    return (await json(response)).data.migrationId as string;
  };

  const analyze = (runId: string, organizationId = orgId) =>
    analyzeMigrationUpload({ organizationId, runId, download });

  const detail = async (runId: string) => (await json(await app.request(`/public-api/v1/migrations/${runId}`))).data;

  /** Analyzes a one-file run that cannot be used and returns that file as GET shows it. */
  const analyzeFailedFile = async (runId: string, code: string) => {
    expect(await analyze(runId)).toMatchObject({ status: 'FAILED', error: { code: 'NO_FILE_ANALYZED' } });
    const { files } = await detail(runId);
    expect(files.map((file: any) => [file.status, file.error?.code])).toEqual([['FAILED', code]]);

    return files[0];
  };

  const createProfile = async (label: string) => {
    const id = randomUUID();
    userIds.push(id);
    const email = `${label}-${suffix}@upload.test`;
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
    dir = await mkdtemp(join(tmpdir(), 'migration-upload-test-'));
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db
      .insert(schema.questionType)
      .values(
        ENABLED_QUESTION_TYPE_REGISTRY.map((type) => ({ id: type.id, label: type.label, typename: type.typename }))
      )
      .onConflictDoNothing();

    adminId = await createProfile('admin');
    tutorId = await createProfile('tutor');
    orgId = await createOrg('uploads');
    otherOrgId = await createOrg('uploads-other');
    await db.insert(schema.organizationmember).values([
      { organizationId: orgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true },
      { organizationId: orgId, profileId: tutorId, roleId: ROLE.TUTOR, verified: true },
      { organizationId: otherOrgId, profileId: adminId, roleId: ROLE.ADMIN, verified: true }
    ]);
  });

  beforeEach(() => {
    state.auth = { orgId, actorId: adminId, scopes: ['public_api:*'], type: 'api' };
    state.presigned.length = 0;
    state.analyses.length = 0;
    state.runs.length = 0;
    state.limitEnv = {};
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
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

  it('reserves a private upload only for an admin, a migration file name and a size within the limit', async () => {
    const response = await post('/migrations/uploads', { fileName: 'Course Export.IMSCC', fileSize: 1234 });

    expect(response.status).toBe(201);
    const { data } = await json(response);
    expect(state.presigned).toEqual([
      {
        key: `migrations/${orgId}/uploads/${data.uploadId}`,
        bucket: 'private-documents',
        contentType: 'application/octet-stream',
        contentLength: 1234
      }
    ]);
    expect(data.uploadUrl).toContain(data.uploadId);
    expect(await getMigrationUploads(orgId, [data.uploadId])).toMatchObject([
      { fileName: 'Course Export.IMSCC', byteSize: 1234, status: 'RESERVED', runId: null }
    ]);

    expect((await post('/migrations/uploads', { fileName: 'course.zip', fileSize: 10 })).status).toBe(400);
    const tooBig = await post('/migrations/uploads', { fileName: 'site.mbz', fileSize: 500 * 1024 * 1024 + 1 });
    expect(tooBig.status).toBe(413);
    expect(await json(tooBig)).toMatchObject({ code: 'PAYLOAD_TOO_LARGE', error: expect.stringContaining('500 MB') });

    state.auth.actorId = tutorId;
    expect((await post('/migrations/uploads', { fileName: 'course.json', fileSize: 10 })).status).toBe(403);
    state.auth = { orgId, actorId: adminId, scopes: ['course:read'], type: 'api' };
    expect((await post('/migrations/uploads', { fileName: 'course.json', fileSize: 10 })).status).toBe(403);
    expect(state.presigned).toHaveLength(1);
  });

  it('analyzes a package file larger than the inline limit, then runs it once started', async () => {
    const system = `large-${suffix}`;
    const body = JSON.stringify(pkg(system, 6, 1024 * 1024));
    expect(Buffer.byteLength(body)).toBeGreaterThan(5 * 1024 * 1024);
    const runId = await createRun(await upload(body, 'export.json'));

    expect(state.analyses).toEqual([{ organizationId: orgId, runId }]);
    expect(await getMigrationRun(orgId, runId)).toMatchObject({
      status: 'ANALYZING',
      sourceSystem: 'upload',
      inputKind: 'package_file',
      plan: null
    });

    const analyzed = await analyze(runId);
    expect(analyzed).toMatchObject({ status: 'ANALYZED', sourceSystem: system });
    expect((analyzed!.plan as any).courses[0]).toMatchObject({ action: 'create', counts: { created: 13 } });
    expect(analyzed!.packageStorageKey).toMatch(new RegExp(`^migrations/${orgId}/${runId}/`));
    expect((await detail(runId)).files).toEqual([
      expect.objectContaining({
        fileName: 'export.json',
        status: 'ANALYZED',
        format: 'json',
        sourceSystem: system,
        courseCount: 1,
        error: null
      })
    ]);
    expect(state.runs).toEqual([]);

    const started = await post(`/migrations/${runId}/start`, {});
    expect(started.status).toBe(202);
    expect((await json(started)).data).toMatchObject({ id: runId, status: 'QUEUED' });
    expect(state.runs).toEqual([{ organizationId: orgId, runId }]);

    const finished = await runMigration({
      organizationId: orgId,
      runId,
      loadPackage: async (run) =>
        JSON.parse(state.objects.get(`private-documents/${run.packageStorageKey}`)!.toString('utf8'))
    });
    expect(finished?.status).toBe('SUCCEEDED');
    const lessons = await db
      .select()
      .from(schema.lesson)
      .where(eq(schema.lesson.courseId, (finished!.report as any).courses[0].courseId));
    expect(lessons).toHaveLength(6);
  });

  it('keeps its own copy of the analyzed file, with its sha256, outside the folder upload links are signed for', async () => {
    const bytes = Buffer.from(JSON.stringify(pkg(`pinned-${suffix}`)));
    const uploadId = await upload(bytes);
    const runId = await createRun(uploadId);
    const uploadKey = `migrations/${orgId}/uploads/${uploadId}`;
    expect(await listMigrationRunUploads(orgId, runId)).toMatchObject([
      { id: uploadId, status: 'PENDING', storageKey: null, sha256: null }
    ]);

    expect((await analyze(runId))!.status).toBe('ANALYZED');
    const [file] = await listMigrationRunUploads(orgId, runId);
    expect(file!.storageKey).toMatch(new RegExp(`^migrations/${orgId}/${runId}/[0-9a-f-]{36}\\.upload$`));
    expect(file!.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(state.objects.get(`private-documents/${file!.storageKey}`)).toEqual(bytes);
    expect(state.presigned.map((signed) => signed.key)).toEqual([uploadKey]);
    expect(Object.keys((await detail(runId)).files[0])).not.toEqual(expect.arrayContaining(['storageKey']));

    state.objects.set(`private-documents/${uploadKey}`, Buffer.from('replaced'));
    expect(state.objects.get(`private-documents/${file!.storageKey}`)).toEqual(bytes);
  });

  it('starts only an ANALYZED run that is not being cancelled', async () => {
    const runId = await createRun(await upload(JSON.stringify(pkg(`start-${suffix}`))));
    expect((await post(`/migrations/${runId}/start`, {})).status).toBe(409);

    await analyze(runId);
    const statuses = (await Promise.all([1, 2].map(() => post(`/migrations/${runId}/start`, {})))).map(
      (response) => response.status
    );
    expect(statuses.sort()).toEqual([202, 409]);
    const again = await post(`/migrations/${runId}/start`, {});
    expect(again.status).toBe(409);
    expect((await json(again)).code).toBe('CONFLICT');
    expect(state.runs).toHaveLength(1);

    const cancelledId = await createRun(await upload(JSON.stringify(pkg(`cancel-${suffix}`))));
    await analyze(cancelledId);
    const cancelled = await post(`/migrations/${cancelledId}/cancel`, {});
    expect((await json(cancelled)).data).toMatchObject({ status: 'CANCELLED' });
    expect((await post(`/migrations/${cancelledId}/start`, {})).status).toBe(409);
    expect(state.runs).toHaveLength(1);
  });

  it('ends CANCELLED when a cancel is accepted while the files are being analyzed', async () => {
    const cancelDuring = (runId: string) => async (key: string) => {
      expect((await post(`/migrations/${runId}/cancel`, {})).status).toBe(200);
      return download(key);
    };

    const good = await createRun(await upload(JSON.stringify(pkg(`cancel-good-${suffix}`))));
    expect(
      await analyzeMigrationUpload({ organizationId: orgId, runId: good, download: cancelDuring(good) })
    ).toMatchObject({ status: 'CANCELLED' });
    expect((await post(`/migrations/${good}/start`, {})).status).toBe(409);

    const bad = await createRun(await upload('<html>a web page</html>'));
    expect(
      await analyzeMigrationUpload({ organizationId: orgId, runId: bad, download: cancelDuring(bad) })
    ).toMatchObject({
      status: 'CANCELLED'
    });
  });

  it('refuses to queue a second run of the same source while one is active', async () => {
    const system = `active-${suffix}`;
    const first = await createRun(await upload(JSON.stringify(pkg(system))));
    await analyze(first);
    const second = await createRun(await upload(JSON.stringify(pkg(system))));
    await analyze(second);

    expect((await post(`/migrations/${first}/start`, {})).status).toBe(202);
    const blocked = await post(`/migrations/${second}/start`, {});
    expect(blocked.status).toBe(409);
    expect((await json(blocked)).code).toBe('MIGRATION_RUN_ACTIVE');
    expect((await getMigrationRun(orgId, second))?.status).toBe('ANALYZED');
  });

  it('reads the format from the bytes, not the file name', async () => {
    const jsonAsMoodle = await createRun(await upload(JSON.stringify(pkg(`named-${suffix}`)), 'backup.mbz'));
    expect((await analyze(jsonAsMoodle))?.status).toBe('ANALYZED');

    const withBom = await createRun(await upload(`﻿${JSON.stringify(pkg(`bom-${suffix}`))}`));
    expect((await analyze(withBom))?.status).toBe('ANALYZED');

    const zipAsJson = await createRun(
      await upload(zip([{ name: 'imsmanifest.xml', data: Buffer.from('<manifest/>') }]), 'export.json')
    );
    expect(await analyzeFailedFile(zipAsJson, 'UNSUPPORTED_FORMAT')).toMatchObject({ format: 'zip' });

    const html = await createRun(await upload('<html>a web page</html>', 'export.json'));
    expect(await analyzeFailedFile(html, 'UNSUPPORTED_FORMAT')).toMatchObject({ format: null });
  });

  it('fails an unsafe archive before extracting anything', async () => {
    const bomb = await createRun(
      await upload(zip([{ name: 'big.xml', data: Buffer.alloc(5 * 1024 * 1024), deflate: true }]), 'export.imscc')
    );
    await analyzeFailedFile(bomb, 'UNSAFE_ARCHIVE');

    const traversal = await createRun(
      await upload(zip([{ name: '../outside.xml', data: Buffer.from('x') }]), 'export.imscc')
    );
    await analyzeFailedFile(traversal, 'UNSAFE_ARCHIVE');

    const twice = await createRun(
      await upload(gzipSync(tarGz([{ name: 'a.xml', data: Buffer.from('<a/>') }])), 'backup.mbz')
    );
    expect((await analyzeFailedFile(twice, 'UNSAFE_ARCHIVE')).error.message).toBe(
      'The archive is compressed twice; decompress it once and upload it again'
    );
  });

  it('fails an invalid package file with the problems it found, including archive paths', async () => {
    const bad = pkg(`bad-${suffix}`) as any;
    bad.courses[0].lessons[0].blocks = [
      { type: 'document', name: 'Notes', media: { archivePath: 'a.pdf', kind: 'document' } }
    ];
    const runId = await createRun(await upload(JSON.stringify(bad)));

    const failed = await analyzeFailedFile(runId, 'INVALID_PACKAGE');
    expect(failed.error.issues.map((issue: { path: string }) => issue.path)).toContain(
      'courses[0].lessons[0].blocks[0].media'
    );

    const notJson = await createRun(await upload('{"formatVersion": 1,'));
    await analyzeFailedFile(notJson, 'INVALID_PACKAGE');
  });

  it('only uses uploads of the caller organization', async () => {
    state.auth.orgId = otherOrgId;
    const theirs = await upload(JSON.stringify(pkg(`theirs-${suffix}`)));
    const theirRun = await createRun(theirs);

    state.auth.orgId = orgId;
    const response = await post('/migrations', { uploadIds: [theirs] });
    expect(response.status).toBe(404);
    expect((await json(response)).code).toBe('NOT_FOUND');
    const mine = await upload(JSON.stringify(pkg(`mine-${suffix}`)));
    expect((await post('/migrations', { uploadIds: [mine, theirs] })).status).toBe(404);
    expect(await getMigrationUploads(orgId, [mine, theirs])).toMatchObject([
      { id: mine, status: 'RESERVED', runId: null }
    ]);
    expect((await post(`/migrations/${theirRun}/start`, {})).status).toBe(404);
    expect(await analyze(theirRun)).toBeNull();
    expect((await getMigrationRun(otherOrgId, theirRun))?.status).toBe('ANALYZING');
  });

  it('replays an idempotency key for the same upload and refuses it for another', async () => {
    const uploadId = await upload(JSON.stringify(pkg(`idem-${suffix}`)));
    const key = `upload-${suffix}`;
    const first = await createRun(uploadId, { idempotencyKey: key });
    expect(await createRun(uploadId, { idempotencyKey: key })).toBe(first);
    expect(state.analyses).toHaveLength(1);

    const other = await upload(JSON.stringify(pkg(`idem-other-${suffix}`)));
    const reused = await post('/migrations', { uploadIds: [other], idempotencyKey: key });
    expect(reused.status).toBe(409);
    expect((await json(reused)).code).toBe('IDEMPOTENCY_KEY_REUSED');
    await analyze(first);
  });

  it('analyzes one uploaded file at a time per organization', async () => {
    const first = await createRun(await upload(JSON.stringify(pkg(`one-${suffix}`))));

    const waiting = await upload(JSON.stringify(pkg(`two-${suffix}`)));
    const second = await post('/migrations', { uploadIds: [waiting] });
    expect(second.status).toBe(409);
    expect(await json(second)).toMatchObject({
      code: 'MIGRATION_RUN_ACTIVE',
      error: expect.stringContaining('still being analyzed')
    });
    expect(await getMigrationUploads(orgId, [waiting])).toMatchObject([{ status: 'RESERVED', runId: null }]);

    await analyze(first);
    expect(
      (await post('/migrations', { uploadIds: [await upload(JSON.stringify(pkg(`two-${suffix}`)))] })).status
    ).toBe(202);
    await finishExhaustedMigrationAnalysis(orgId, state.analyses.at(-1)!.runId);
  });

  it('takes exactly one of package and uploadIds, each file once, and no dryRun for uploads', async () => {
    const uploadId = await upload(JSON.stringify(pkg(`body-${suffix}`)));

    expect((await post('/migrations', { package: pkg(`body-${suffix}`), uploadIds: [uploadId] })).status).toBe(400);
    expect((await post('/migrations', {})).status).toBe(400);
    expect((await post('/migrations', { uploadIds: [] })).status).toBe(400);
    expect((await post('/migrations', { uploadIds: [uploadId, uploadId] })).status).toBe(400);
    expect((await post('/migrations', { uploadIds: [uploadId], dryRun: true })).status).toBe(400);
    expect(state.analyses).toEqual([]);
  });

  it('analyzes several files in order, imports the package and lists the files it could not use', async () => {
    const system = `several-${suffix}`;
    const ids = [
      await upload('<html>not an export</html>', 'notes.json'),
      await upload(JSON.stringify(pkg(system)), 'first.json'),
      await upload(zip([{ name: '../outside.xml', data: Buffer.from('x') }]), 'unsafe.imscc'),
      await upload(JSON.stringify(pkg(`second-${suffix}`)), 'second.json')
    ];
    const runId = await createRun(ids);
    expect((await listMigrationRunUploads(orgId, runId)).map((file) => file.id)).toEqual(ids);

    expect(await analyze(runId)).toMatchObject({ status: 'ANALYZED', sourceSystem: system });
    const { files, plan } = await detail(runId);
    expect(files.map((file: any) => [file.fileName, file.status, file.error?.code ?? null])).toEqual([
      ['notes.json', 'FAILED', 'UNSUPPORTED_FORMAT'],
      ['first.json', 'ANALYZED', null],
      ['unsafe.imscc', 'FAILED', 'UNSAFE_ARCHIVE'],
      ['second.json', 'FAILED', 'MERGE_NOT_SUPPORTED']
    ]);
    const failedFiles = plan.failedFiles.map((file: any) => [file.uploadId, file.fileName, file.code]);
    expect(failedFiles).toEqual([
      [ids[0], 'notes.json', 'UNSUPPORTED_FORMAT'],
      [ids[2], 'unsafe.imscc', 'UNSAFE_ARCHIVE'],
      [ids[3], 'second.json', 'MERGE_NOT_SUPPORTED']
    ]);
    expect(plan.courses).toHaveLength(1);

    expect((await post(`/migrations/${runId}/start`, {})).status).toBe(202);
    const finished = await runMigration({
      organizationId: orgId,
      runId,
      loadPackage: async (run) =>
        JSON.parse(state.objects.get(`private-documents/${run.packageStorageKey}`)!.toString('utf8'))
    });
    expect(finished?.status).toBe('SUCCEEDED');
    expect((finished!.report as any).failedFiles.map((file: any) => [file.uploadId, file.fileName, file.code])).toEqual(
      failedFiles
    );
  });

  it('refuses more files, or more bytes, than the settings allow and claims none of them', async () => {
    expect(resolveUploadLimits({})).toMatchObject({ migrationFiles: 50, migrationRunMb: 10240 });
    expect(resolveUploadLimits({ UPLOAD_MAX_MIGRATION_FILES: '2.7', UPLOAD_MAX_MIGRATION_RUN_MB: '0' })).toMatchObject({
      migrationFiles: 2,
      migrationRunMb: 10240
    });
    const ids = [
      await upload(JSON.stringify(pkg(`limit-a-${suffix}`))),
      await upload(JSON.stringify(pkg(`limit-b-${suffix}`)))
    ];

    state.limitEnv = { UPLOAD_MAX_MIGRATION_FILES: '1' };
    const tooMany = await post('/migrations', { uploadIds: ids });
    expect(tooMany.status).toBe(400);
    expect(await json(tooMany)).toMatchObject({
      code: 'VALIDATION_ERROR',
      error: expect.stringContaining('at most 1 files')
    });

    const total = ids.reduce(
      (sum, id) => sum + state.objects.get(`private-documents/migrations/${orgId}/uploads/${id}`)!.length,
      0
    );
    state.limitEnv = { UPLOAD_MAX_MIGRATION_RUN_MB: String((total - 1) / 1024 / 1024) };
    const tooLarge = await post('/migrations', { uploadIds: ids });
    expect(tooLarge.status).toBe(413);
    expect((await json(tooLarge)).code).toBe('PAYLOAD_TOO_LARGE');

    expect((await getMigrationUploads(orgId, ids)).map((file) => file.status)).toEqual(['RESERVED', 'RESERVED']);
    expect(state.analyses).toEqual([]);

    state.limitEnv = { UPLOAD_MAX_MIGRATION_RUN_MB: String(total / 1024 / 1024) };
    await finishExhaustedMigrationAnalysis(orgId, await createRun(ids));
  });

  it('uses each uploaded file in one migration only', async () => {
    const uploadId = await upload(JSON.stringify(pkg(`once-${suffix}`)));
    const first = await createRun(uploadId);
    await analyze(first);

    const again = await post('/migrations', { uploadIds: [uploadId] });
    expect(again.status).toBe(409);
    expect(await json(again)).toMatchObject({
      code: 'CONFLICT',
      error: 'export.json was already used by another migration; upload it again'
    });

    const notUploaded = (await json(await post('/migrations/uploads', { fileName: 'late.json', fileSize: 10 }))).data
      .uploadId;
    const missing = await post('/migrations', { uploadIds: [notUploaded] });
    expect(missing.status).toBe(404);
    expect((await json(missing)).error).toContain('late.json has not been uploaded yet');

    await expect(claimMigrationUploads(orgId, randomUUID(), [uploadId])).rejects.toMatchObject({ statusCode: 409 });
    expect((await listMigrationRunUploads(orgId, first)).map((file) => file.id)).toEqual([uploadId]);
  });

  it('imports a Canvas Common Cartridge export held back as Canvas had it unpublished, and a re-upload changes nothing', async () => {
    const fileName = 'canvas-held-back.imscc';
    const bytes = zip([
      {
        name: 'imsmanifest.xml',
        data: Buffer.from(
          '<?xml version="1.0"?><manifest identifier="m1" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1">' +
            '<metadata><schema>IMS Common Cartridge</schema><schemaversion>1.3.0</schemaversion></metadata>' +
            '<organizations><organization><item identifier="root"><item identifier="m1"><title>Module 1</title>' +
            '<item identifier="i1" identifierref="r-page"><title>Page</title></item>' +
            '<item identifier="i2" identifierref="r-quiz"><title>Quiz</title></item>' +
            '</item></item></organization></organizations>' +
            '<resources>' +
            '<resource identifier="r-page" type="webcontent" href="wiki/page.html"><file href="wiki/page.html"/></resource>' +
            '<resource identifier="r-quiz" type="imsqti_xmlv1p2/imscc_xmlv1p1/assessment" href="q/assessment_qti.xml"><file href="q/assessment_qti.xml"/></resource>' +
            '</resources></manifest>'
        )
      },
      { name: 'course_settings/canvas_export.txt', data: Buffer.from('canvas') },
      {
        name: 'course_settings/module_meta.xml',
        data: Buffer.from(
          '<modules><module identifier="m1"><workflow_state>active</workflow_state><items>' +
            '<item identifier="i1"><workflow_state>unpublished</workflow_state></item>' +
            '<item identifier="i2"><workflow_state>unpublished</workflow_state></item>' +
            '</items></module></modules>'
        )
      },
      { name: 'wiki/page.html', data: Buffer.from('<html><body><p>Hello</p></body></html>') },
      {
        name: 'q/assessment_qti.xml',
        data: Buffer.from(
          '<?xml version="1.0"?><questestinterop><assessment ident="q" title="Quiz"><section ident="root"><item ident="qq1"><itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>cc_profile</fieldlabel><fieldentry>cc.true_false.v0p1</fieldentry></qtimetadatafield></qtimetadata></itemmetadata><presentation><material><mattext>True?</mattext></material><response_lid ident="r" rcardinality="Single"><render_choice><response_label ident="t"><material><mattext>true</mattext></material></response_label><response_label ident="f"><material><mattext>false</mattext></material></response_label></render_choice></response_lid></presentation><resprocessing><respcondition><conditionvar><varequal respident="r">t</varequal></conditionvar><setvar action="Set">100</setvar></respcondition></resprocessing></item></section></assessment></questestinterop>'
        )
      },
      {
        name: 'q/assessment_meta.xml',
        data: Buffer.from('<quiz identifier="q"><title>Quiz</title><workflow_state>unpublished</workflow_state></quiz>')
      }
    ]);

    const importOnce = async () => {
      const runId = await createRun(await upload(bytes, fileName));
      const analyzed = await analyze(runId);
      expect(analyzed).toMatchObject({ status: 'ANALYZED', sourceSystem: 'canvas' });
      expect((await detail(runId)).files).toEqual([
        expect.objectContaining({ status: 'ANALYZED', format: 'zip', sourceSystem: 'canvas', courseCount: 1 })
      ]);
      expect((await post(`/migrations/${runId}/start`, {})).status).toBe(202);
      const finished = await runMigration({
        organizationId: orgId,
        runId,
        loadPackage: async (run) =>
          JSON.parse(state.objects.get(`private-documents/${run.packageStorageKey}`)!.toString('utf8')),
        openArchive: (pinned) => openMigrationUpload(pinned, download)
      });
      expect(finished?.status).toBe('SUCCEEDED');

      return { plan: analyzed!.plan as any, report: finished!.report as any };
    };
    const contentOf = async (courseId: string) => {
      const lessons = await db
        .select({ id: schema.lesson.id })
        .from(schema.lesson)
        .where(eq(schema.lesson.courseId, courseId));
      return {
        sections: (await db.select().from(schema.courseSection).where(eq(schema.courseSection.courseId, courseId)))
          .length,
        lessons: lessons.length,
        exercises: (await db.select().from(schema.exercise).where(eq(schema.exercise.courseId, courseId))).length
      };
    };

    const first = await importOnce();
    expect(first.plan.courses[0]).toMatchObject({ action: 'create', failedItems: [] });
    expect(first.plan.courses[0].warnings).toEqual([
      '2 lesson(s) and exercise(s) were not published in the source, so they are imported held back from students; release them in the course'
    ]);
    expect(first.report.courses[0].failedItems).toEqual([]);
    const courseId = first.report.courses[0].courseId as string;
    const content = await contentOf(courseId);
    expect(content).toMatchObject({ sections: 1, lessons: 1, exercises: 1 });
    const released = async () => ({
      lessons: (
        await db
          .select({ isUnlocked: schema.lesson.isUnlocked })
          .from(schema.lesson)
          .where(eq(schema.lesson.courseId, courseId))
      ).map((lesson) => lesson.isUnlocked),
      exercises: (
        await db
          .select({ isUnlocked: schema.exercise.isUnlocked })
          .from(schema.exercise)
          .where(eq(schema.exercise.courseId, courseId))
      ).map((exercise) => exercise.isUnlocked)
    });
    const held = await released();
    expect([...new Set([...held.lessons, ...held.exercises])]).toEqual([false]);
    await db.update(schema.lesson).set({ isUnlocked: true }).where(eq(schema.lesson.courseId, courseId));

    const second = await importOnce();
    expect(second.plan.courses[0]).toMatchObject({ action: 'unchanged', counts: { created: 0, updated: 0 } });
    expect(second.report.courses[0].courseId).toBe(courseId);
    expect(await contentOf(courseId)).toEqual(content);
    expect([...new Set((await released()).lessons)]).toEqual([true]);
  });

  it('copies a changed file again when its path in the export stays the same', async () => {
    await db.insert(schema.organizationPlan).values({ orgId, planName: 'ENTERPRISE', isActive: true });
    const png = (tail: string) =>
      Buffer.concat([
        Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex'),
        Buffer.from(tail)
      ]);
    const importWith = async (image: Buffer) => {
      const bytes = zip([
        {
          name: 'imsmanifest.xml',
          data: Buffer.from(
            '<?xml version="1.0"?><manifest identifier="files" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1">' +
              '<metadata><schema>IMS Common Cartridge</schema><schemaversion>1.3.0</schemaversion></metadata>' +
              '<organizations><organization><item identifier="root"><item identifier="m1"><title>Module 1</title>' +
              '<item identifier="i1" identifierref="r-page"><title>Page</title></item></item></item></organization></organizations>' +
              '<resources><resource identifier="r-page" type="webcontent" href="wiki/page.html"><file href="wiki/page.html"/></resource>' +
              '<resource identifier="r-img" type="webcontent" href="web_resources/photo.png"><file href="web_resources/photo.png"/></resource>' +
              '</resources></manifest>'
          )
        },
        {
          name: 'wiki/page.html',
          data: Buffer.from('<html><body><p>Hi</p><img src="../web_resources/photo.png"></body></html>')
        },
        { name: 'web_resources/photo.png', data: image },
        { name: 'course_settings/canvas_export.txt', data: Buffer.from('canvas') }
      ]);
      const runId = await createRun(await upload(bytes, 'photos.imscc'));
      const analyzed = await analyze(runId);
      await post(`/migrations/${runId}/start`, {});
      await runMigration({
        organizationId: orgId,
        runId,
        loadPackage: async (run) =>
          JSON.parse(state.objects.get(`private-documents/${run.packageStorageKey}`)!.toString('utf8')),
        openArchive: (pinned) => openMigrationUpload(pinned, download)
      });
      const images = [...state.objects].filter(([key]) => key.startsWith('public-media/') && key.includes('photo'));

      return { counts: (analyzed!.plan as any).courses[0].counts, images: images.map(([, data]) => data) };
    };

    const first = await importWith(png('first'));
    expect(first.images).toEqual([png('first')]);

    const unchanged = await importWith(png('first'));
    expect(unchanged.counts).toMatchObject({ created: 0, updated: 0 });
    expect(unchanged.images).toHaveLength(1);

    const changed = await importWith(png('second'));
    expect(changed.counts.updated).toBeGreaterThan(0);
    expect(changed.images).toEqual([png('first'), png('second')]);
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
  });

  it('imports a quiz without the questions its plan does not allow, listing each as a failed item', async () => {
    const fileName = 'canvas-file-upload.imscc';
    const bytes = zip([
      {
        name: 'imsmanifest.xml',
        data: Buffer.from(
          '<?xml version="1.0"?><manifest identifier="m1" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1">' +
            '<metadata><schema>IMS Common Cartridge</schema><schemaversion>1.3.0</schemaversion></metadata>' +
            '<organizations><organization><item identifier="LearningModules"></item></organization></organizations>' +
            '<resources><resource identifier="quiz2" type="imsqti_xmlv1p2/imscc_xmlv1p1/assessment" href="quiz2/assessment_qti.xml">' +
            '<file href="quiz2/assessment_qti.xml"/><file href="quiz2/assessment_meta.xml"/>' +
            '<dependency identifierref="ref1"/></resource>' +
            '<resource identifier="ref1" type="associatedcontent/imscc_xmlv1p1/learning-application-resource" href="non_cc_assessments/quiz2.xml.qti"><file href="non_cc_assessments/quiz2.xml.qti"/></resource>' +
            '</resources></manifest>'
        )
      },
      { name: 'course_settings/canvas_export.txt', data: Buffer.from('canvas') },
      {
        name: 'quiz2/assessment_qti.xml',
        data: Buffer.from('<questestinterop><assessment ident="quiz2" title="CC copy"/></questestinterop>')
      },
      {
        name: 'quiz2/assessment_meta.xml',
        data: Buffer.from(
          '<quiz identifier="quiz2"><title>ALL QUESTION TYPES QUIZ</title><description>&lt;p&gt;Intro&lt;/p&gt;</description><workflow_state>published</workflow_state></quiz>'
        )
      },
      {
        name: 'non_cc_assessments/quiz2.xml.qti',
        data: Buffer.from(
          '<questestinterop><assessment ident="quiz2" title="ALL QUESTION TYPES QUIZ"><section ident="root">' +
            '<item ident="q1"><itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>cc_profile</fieldlabel><fieldentry>cc.true_false.v0p1</fieldentry></qtimetadatafield></qtimetadata></itemmetadata><presentation><material><mattext>True?</mattext></material><response_lid ident="r" rcardinality="Single"><render_choice><response_label ident="t"><material><mattext>true</mattext></material></response_label><response_label ident="f"><material><mattext>false</mattext></material></response_label></render_choice></response_lid></presentation><resprocessing><respcondition><conditionvar><varequal respident="r">t</varequal></conditionvar><setvar action="Set">100</setvar></respcondition></resprocessing></item>' +
            '<item ident="q2"><itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>cc_profile</fieldlabel><fieldentry>cc.file_upload.v0p1</fieldentry></qtimetadatafield></qtimetadata></itemmetadata><presentation><material><mattext>Upload a File, Any File</mattext></material></presentation></item>' +
            '</section></assessment></questestinterop>'
        )
      }
    ]);

    const importOnce = async () => {
      const runId = await createRun(await upload(bytes, fileName));
      const analyzed = await analyze(runId);
      expect((await post(`/migrations/${runId}/start`, {})).status).toBe(202);
      const finished = await runMigration({
        organizationId: orgId,
        runId,
        loadPackage: async (run) =>
          JSON.parse(state.objects.get(`private-documents/${run.packageStorageKey}`)!.toString('utf8')),
        openArchive: (pinned) => openMigrationUpload(pinned, download)
      });

      return {
        plan: (analyzed!.plan as any).courses[0],
        runWarnings: (analyzed!.plan as any).warnings,
        finished: finished as any
      };
    };
    const dropped = [
      {
        kind: 'question',
        sourceId: 'quiz2/q2',
        title: 'Upload a File, Any File',
        reason: expect.stringContaining('require a paid plan')
      }
    ];
    const warning = expect.stringContaining('came in without 1 question(s) this plan does not allow');

    const first = await importOnce();
    expect(first.plan).toMatchObject({ failedItems: dropped, warnings: expect.arrayContaining([warning]) });
    expect(first.finished.status).toBe('PARTIAL');
    expect(first.finished.report.courses[0]).toMatchObject({
      failedItems: dropped,
      warnings: expect.arrayContaining([warning])
    });
    const [exercise] = await db
      .select({ id: schema.exercise.id })
      .from(schema.exercise)
      .where(eq(schema.exercise.courseId, first.finished.report.courses[0].courseId));
    const questions = await db
      .select({ typeId: schema.question.questionTypeId })
      .from(schema.question)
      .where(eq(schema.question.exerciseId, exercise!.id));
    expect(questions.map((question) => question.typeId)).not.toContain(8);
    expect(questions).toHaveLength(1);

    const second = await importOnce();
    expect(second.plan).toMatchObject({ action: 'unchanged', failedItems: dropped });
    expect(second.finished.status).toBe('PARTIAL');
  });

  it('fails an analysis that ran out of retries and leaves finished runs alone', async () => {
    const runId = await createRun(await upload(JSON.stringify(pkg(`retries-${suffix}`))));

    expect(await finishExhaustedMigrationAnalysis(orgId, runId)).toMatchObject({
      status: 'FAILED',
      error: { code: 'ANALYSIS_FAILED' }
    });
    expect(await finishExhaustedMigrationAnalysis(orgId, runId)).toMatchObject({ status: 'FAILED' });
    expect(await analyze(runId)).toMatchObject({ status: 'FAILED', error: { code: 'ANALYSIS_FAILED' } });
  });
});
