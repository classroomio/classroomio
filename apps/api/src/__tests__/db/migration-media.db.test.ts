import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import { createMigrationRun } from '@cio/db/queries/migration';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import type { TRemoteMediaDeps } from '@cio/core/services/assets/remote-media';

const state = vi.hoisted(() => ({
  uploads: [] as Array<{ Bucket: string; Key: string; ContentType: string }>,
  stored: new Set<string>(),
  mediaJobs: [] as string[],
  opened: [] as string[],
  failPaths: new Set<string>()
}));

vi.mock('@cio/core/utils/redis/analytics-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateAnalyticsCourseStructure: async () => undefined
}));
vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: async () => undefined
}));
vi.mock('@cio/core/services/posthog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureServerEvent: () => undefined
}));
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
    bucketScorm: 'scorm',
    mediaPublicBaseUrl: 'https://media.test/',
    presignUploadExpiresSeconds: 3600,
    presignDownloadExpiresSeconds: 3600
  })
}));
vi.mock('@cio/core/utils/s3', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  uploadToS3: async (params: { Bucket: string; Key: string; ContentType: string; Body: Readable }) => {
    for await (const _chunk of params.Body) {
      // drain the temp file stream like a real upload
    }
    state.uploads.push({ Bucket: params.Bucket, Key: params.Key, ContentType: params.ContentType });
    state.stored.add(`${params.Bucket}/${params.Key}`);
    return { success: true };
  },
  headS3ObjectSize: async (bucket: string, key: string) => (state.stored.has(`${bucket}/${key}`) ? 1 : null),
  generateVideoDownloadPresignedUrls: async (keys: string[]) =>
    Object.fromEntries(keys.map((key) => [key, `https://signed.test/${key}`])),
  generateDocumentDownloadPresignedUrls: async (keys: string[]) =>
    Object.fromEntries(keys.map((key) => [key, `https://signed.test/${key}`]))
}));
vi.mock('@cio/core/services/jobs/media-jobs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  startMediaJob: async (input: { assetId: string }) => {
    state.mediaJobs.push(input.assetId);
  }
}));

const { runMigration } = await import('@cio/core/services/migration/runner');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
const PDF = Buffer.from('%PDF-1.4\n% test document\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const HTML = Buffer.from('<!doctype html><html><body>not an image</body></html>');

const FILES: Record<string, { body: Buffer; type: string }> = {
  '/lecture.mp4': { body: MP4, type: 'video/mp4' },
  '/notes.pdf': { body: PDF, type: 'application/pdf' },
  '/cover.png': { body: PNG, type: 'image/png' },
  '/broken.png': { body: HTML, type: 'image/png' }
};

const deps: TRemoteMediaDeps = {
  resolve: async (hostname) => [
    { address: hostname === 'internal.files.test' ? '10.0.0.7' : '93.184.216.34', family: 4 }
  ],
  open: async (target) => {
    state.opened.push(target.url.pathname);
    const file = FILES[target.url.pathname];
    if (!file || state.failPaths.has(target.url.pathname)) {
      return { status: 404, headers: {}, body: Readable.from([]) };
    }

    return {
      status: 200,
      headers: { 'content-type': file.type, 'content-length': String(file.body.length) },
      body: Readable.from([file.body])
    };
  }
};

describe('migration media copy (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  let actorId = '';
  let orgId = '';

  const course = (blocks: unknown[]) => ({
    sourceId: 'c1',
    title: 'Media course',
    description: 'About',
    bannerImage: { url: 'https://files.test/cover.png', kind: 'image' },
    sections: [],
    lessons: [{ sourceId: 'l1', title: 'Watch', order: 1, blocks }],
    exercises: []
  });
  const allBlocks = [
    { sourceId: 'b-video', type: 'video', media: { url: 'https://files.test/lecture.mp4', kind: 'video' } },
    {
      sourceId: 'b-doc',
      type: 'document',
      name: 'Notes',
      media: { url: 'https://files.test/notes.pdf', kind: 'document' }
    },
    { sourceId: 'b-image', type: 'image', media: { url: 'https://files.test/cover.png', kind: 'image' } },
    { sourceId: 'b-yt', type: 'video', link: 'https://www.youtube.com/watch?v=abc' },
    { sourceId: 'b-broken', type: 'image', media: { url: 'https://files.test/broken.png', kind: 'image' } }
  ];

  const run = async (system: string, blocks: unknown[], organizationId = orgId) => {
    const created = await createMigrationRun({
      organizationId,
      createdByProfileId: actorId,
      channel: 'public_api',
      sourceSystem: system,
      inputKind: 'package_json',
      status: 'QUEUED'
    });
    const pkg = { formatVersion: 1, source: { system }, courses: [course(blocks)], students: [], skipped: [] };
    const finished = await runMigration({
      organizationId,
      runId: created.id,
      loadPackage: async () => pkg,
      mediaDeps: deps
    });

    return (finished!.report as { courses: Array<{ counts: Record<string, number>; warnings: string[] }> }).courses[0]!;
  };

  const blocksBySource = async (organizationId: string, system: string) => {
    const maps = await db
      .select()
      .from(schema.migrationSourceMap)
      .where(
        and(
          eq(schema.migrationSourceMap.organizationId, organizationId),
          eq(schema.migrationSourceMap.sourceSystem, system),
          eq(schema.migrationSourceMap.sourceKind, 'block')
        )
      );
    const rows = await db
      .select()
      .from(schema.block)
      .where(
        inArray(
          schema.block.id,
          maps.map((row) => row.targetId)
        )
      );
    const byId = new Map(rows.map((row) => [row.id, row]));

    return new Map(maps.map((row) => [row.sourceId, byId.get(row.targetId)!]));
  };

  const assetsOf = (organizationId: string) =>
    db.select().from(schema.asset).where(eq(schema.asset.organizationId, organizationId));

  const createOrg = async (label: string) => {
    const id = randomUUID();
    await db.insert(schema.organization).values({ id, name: label, siteName: `${label}-${runId}` });
    orgIds.push(id);
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: id, profileId: actorId, roleId: ROLE.ADMIN, verified: true });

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
    actorId = randomUUID();
    await db.insert(schema.user).values({ id: actorId, name: 'Importer', email: `media-${runId}@runner.test` });
    await db
      .insert(schema.profile)
      .values({ id: actorId, fullname: 'Importer', username: `media-${runId}`, email: `media-${runId}@runner.test` });
    orgId = await createOrg('media');
  });

  beforeEach(() => {
    state.uploads.length = 0;
    state.mediaJobs.length = 0;
    state.opened.length = 0;
    state.failPaths.clear();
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
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.block).where(inArray(schema.block.organizationId, orgIds));
    await db.delete(schema.assetUsage).where(inArray(schema.assetUsage.organizationId, orgIds));
    await db.delete(schema.asset).where(inArray(schema.asset.organizationId, orgIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    await db.delete(schema.profile).where(eq(schema.profile.id, actorId));
    await db.delete(schema.user).where(eq(schema.user.id, actorId));
  });

  it('copies remote media into storage, keeps YouTube as a link, and keeps a bad file as a link with a warning', async () => {
    const system = `copy-${runId}`;
    const outcome = await run(system, allBlocks);
    const blocks = await blocksBySource(orgId, system);
    const assets = await assetsOf(orgId);
    const video = assets.find((asset) => asset.kind === 'video')!;
    const document = assets.find((asset) => asset.kind === 'document')!;
    const keyPattern = (name: string) => new RegExp(`^${orgId}/migration-[0-9a-f]{32}-${name.replace('.', '\\.')}$`);

    expect(assets).toHaveLength(2);
    expect(video.storageKey).toMatch(keyPattern('lecture.mp4'));
    expect(video).toMatchObject({ provider: 'upload', mimeType: 'video/mp4', status: 'active' });
    expect(document.storageKey).toMatch(keyPattern('notes.pdf'));
    expect(state.mediaJobs).toEqual([video.id]);

    expect(blocks.get('b-video')!.data).toEqual({ type: 'upload', link: '', key: video.storageKey, assetId: video.id });
    expect(blocks.get('b-doc')!.data).toMatchObject({
      name: 'Notes',
      link: '',
      key: document.storageKey,
      assetId: document.id
    });
    expect((blocks.get('b-image')!.data as { url: string }).url).toMatch(
      new RegExp(`^https://media\\.test/${orgId}/migration-[0-9a-f]{32}-cover\\.png$`)
    );
    expect(blocks.get('b-yt')!.data).toMatchObject({ type: 'youtube', link: 'https://www.youtube.com/watch?v=abc' });
    expect((blocks.get('b-broken')!.data as { url: string }).url).toBe('https://files.test/broken.png');

    expect(state.uploads.map((upload) => [upload.Bucket, upload.ContentType]).sort()).toEqual([
      ['private-documents', 'application/pdf'],
      ['private-videos', 'video/mp4'],
      ['public-media', 'image/png']
    ]);
    expect(state.opened).not.toContain('/watch');
    expect(outcome.warnings).toEqual([
      'An image from files.test was not copied (the file is not a supported image); it links to the original'
    ]);

    const mediaMaps = await db
      .select()
      .from(schema.migrationSourceMap)
      .where(
        and(
          eq(schema.migrationSourceMap.organizationId, orgId),
          eq(schema.migrationSourceMap.sourceSystem, system),
          eq(schema.migrationSourceMap.sourceKind, 'media')
        )
      );
    expect(mediaMaps.map((row) => row.targetId).sort()).toEqual([video.id, document.id].sort());
  });

  it('does not download unchanged media again on a re-run', async () => {
    const system = `rerun-${runId}`;
    await run(system, allBlocks.slice(0, 3));
    state.opened.length = 0;
    state.uploads.length = 0;

    const again = await run(system, allBlocks.slice(0, 3));

    expect(state.opened).toEqual([]);
    expect(state.uploads).toEqual([]);
    expect(again.counts).toMatchObject({ created: 0, updated: 0 });
  });

  it('retries a file that failed before and switches its block from the link to the copy', async () => {
    const system = `retry-${runId}`;
    const blocks = [allBlocks[1]!];
    state.failPaths.add('/notes.pdf');
    const first = await run(system, blocks);
    expect(first.warnings[0]).toContain('the server answered 404');
    expect((await blocksBySource(orgId, system)).get('b-doc')!.data).toMatchObject({
      link: 'https://files.test/notes.pdf'
    });

    state.failPaths.clear();
    const second = await run(system, blocks);

    expect(second.counts.updated).toBeGreaterThanOrEqual(1);
    expect((await blocksBySource(orgId, system)).get('b-doc')!.data).toMatchObject({
      link: '',
      assetId: expect.any(String)
    });
  });

  it('leaves a copy the customer archived alone and links to the original instead', async () => {
    const system = `archived-${runId}`;
    const blocks = [allBlocks[0]!];
    await run(system, blocks);
    const video = (await blocksBySource(orgId, system)).get('b-video')!.data as { assetId: string };
    await db.update(schema.asset).set({ status: 'archived' }).where(eq(schema.asset.id, video.assetId));
    state.opened.length = 0;

    const again = await run(system, blocks);

    expect(state.opened).toEqual([]);
    expect(again.warnings[0]).toContain('its copy was archived in ClassroomIO');
    expect((await blocksBySource(orgId, system)).get('b-video')!.data).toMatchObject({
      link: 'https://files.test/lecture.mp4'
    });
    const [asset] = await db.select().from(schema.asset).where(eq(schema.asset.id, video.assetId));
    expect(asset!.status).toBe('archived');
  });

  it('refuses a host that resolves to a private address without connecting', async () => {
    const system = `private-${runId}`;
    const outcome = await run(system, [
      {
        sourceId: 'b-int',
        type: 'document',
        name: 'Internal',
        media: { url: 'https://internal.files.test/notes.pdf', kind: 'document' }
      }
    ]);

    expect(state.opened).toEqual(['/cover.png']);
    expect(outcome.warnings).toEqual([
      'A document from internal.files.test was not copied (the host resolves to a private network address); it links to the original'
    ]);
  });

  it('copies the same URL separately for another organization', async () => {
    const otherOrg = await createOrg('media-other');
    const system = `shared-${runId}`;
    await run(system, allBlocks.slice(0, 1));
    await run(system, allBlocks.slice(0, 1), otherOrg);

    const [mine] = (await assetsOf(orgId)).filter(
      (asset) => asset.metadata && asset.storageKey?.endsWith('lecture.mp4')
    );
    const [theirs] = await assetsOf(otherOrg);
    expect(theirs!.storageKey!.startsWith(`${otherOrg}/`)).toBe(true);
    expect(theirs!.id).not.toBe(mine!.id);
  });
});
