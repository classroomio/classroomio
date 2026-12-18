import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TRemoteMediaDeps, TRemoteResponse } from '@cio/core/services/assets/remote-media';

const state = vi.hoisted(() => ({ stored: new Set<string>() }));

vi.mock('@cio/db/queries/migration', () => ({ getMigrationAssetByStorageKey: async () => null }));
vi.mock('@cio/core/services/assets/assets', () => ({ createAssetFromUploadService: async () => null }));
vi.mock('@cio/core/config/storage', () => ({
  getStorageConfig: () => ({
    bucketVideos: 'videos',
    bucketDocuments: 'documents',
    bucketMedia: 'media',
    mediaPublicBaseUrl: 'https://media.test/'
  })
}));
vi.mock('@cio/core/utils/s3', () => ({
  uploadToS3: async (params: { Bucket: string; Key: string; Body: Readable }) => {
    for await (const _chunk of params.Body) {
      // drain the temp file stream like a real upload
    }
    state.stored.add(`${params.Bucket}/${params.Key}`);
    return { success: true };
  },
  headS3ObjectSize: async (bucket: string, key: string) => (state.stored.has(`${bucket}/${key}`) ? 1 : null)
}));

const { copyMigrationCourseMedia, MIGRATION_MEDIA_CONCURRENCY } = await import('@cio/core/services/migration/media');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56)]);

function courseWith(urls: string[]) {
  return {
    sourceId: 'course-1',
    title: 'Course',
    lessons: [
      {
        sourceId: 'lesson-1',
        title: 'Lesson',
        blocks: urls.map((url, index) => ({ sourceId: `block-${index}`, type: 'image', media: { kind: 'image', url } }))
      }
    ]
  } as never;
}

function slowNetwork(delayMs: number) {
  const opened: string[] = [];
  const peak = { total: 0, perHost: new Map<string, number>() };
  const active = { total: 0, perHost: new Map<string, number>() };

  const deps: TRemoteMediaDeps = {
    resolve: async () => [{ address: '93.184.216.34', family: 4 }],
    open: (target, signal) =>
      new Promise<TRemoteResponse>((resolve, reject) => {
        const host = target.url.hostname;
        opened.push(target.url.href);
        active.total += 1;
        active.perHost.set(host, (active.perHost.get(host) ?? 0) + 1);
        peak.total = Math.max(peak.total, active.total);
        peak.perHost.set(host, Math.max(peak.perHost.get(host) ?? 0, active.perHost.get(host)!));
        const finish = () => {
          active.total -= 1;
          active.perHost.set(host, active.perHost.get(host)! - 1);
        };
        const timer = setTimeout(() => {
          finish();
          resolve({ status: 200, headers: {}, body: Readable.from([PNG]) });
        }, delayMs);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          finish();
          reject(new Error('aborted'));
        });
      })
  };

  return { deps, opened, peak };
}

const base = { organizationId: 'org-1', actorProfileId: 'profile-1', sourceSystem: 'moodle' };

describe('migration media limits', () => {
  beforeEach(() => state.stored.clear());

  it('downloads in parallel without passing the per-run or per-host cap', async () => {
    const urls = [
      ...Array.from({ length: 6 }, (_, index) => `https://a.test/${index}.png`),
      ...Array.from({ length: 4 }, (_, index) => `https://b.test/${index}.png`),
      ...Array.from({ length: 2 }, (_, index) => `https://c.test/${index}.png`)
    ];
    const { deps, opened, peak } = slowNetwork(20);

    const result = await copyMigrationCourseMedia({ ...base, course: courseWith(urls), deps });

    expect(result.warnings).toEqual([]);
    expect(result.media.size).toBe(urls.length);
    expect(opened).toHaveLength(urls.length);
    expect(peak.total).toBe(MIGRATION_MEDIA_CONCURRENCY.total);
    expect(Math.max(...peak.perHost.values())).toBe(MIGRATION_MEDIA_CONCURRENCY.perHost);
  });

  it('turns the rest into warnings with the link kept once the run budget is spent', async () => {
    const { deps, opened } = slowNetwork(20);
    await copyMigrationCourseMedia({ ...base, course: courseWith(['https://a.test/done.png']), deps });
    opened.length = 0;

    const result = await copyMigrationCourseMedia({
      ...base,
      course: courseWith(['https://a.test/done.png', 'https://a.test/new.png', 'https://b.test/new.png']),
      deadline: Date.now() - 1,
      deps
    });

    expect(opened).toEqual([]);
    expect([...result.media.keys()]).toEqual(['image|https://a.test/done.png|']);
    expect(result.warnings).toEqual([
      "An image from a.test was not copied (the run's media time budget ran out); it links to the original",
      "An image from b.test was not copied (the run's media time budget ran out); it links to the original"
    ]);
  });

  it('stops a download that runs past the run budget', async () => {
    const { deps, opened } = slowNetwork(5000);

    const started = Date.now();
    const result = await copyMigrationCourseMedia({
      ...base,
      course: courseWith(['https://a.test/slow.png']),
      deadline: Date.now() + 50,
      deps
    });

    expect(opened).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result.media.size).toBe(0);
    expect(result.warnings).toEqual([
      "An image from a.test was not copied (the run's media time budget ran out); it links to the original"
    ]);
  });
});
