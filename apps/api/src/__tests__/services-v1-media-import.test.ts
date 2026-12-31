import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const locks = new Map<string, Promise<void>>();

  const transactions: { current: () => { releases: Array<() => void> } | undefined } = { current: () => undefined };

  /** Waits for the lock the way Postgres would, and holds it until the current transaction ends. */
  async function acquireLock(key: string): Promise<void> {
    const tx = transactions.current();
    if (!tx) throw new Error('lock taken outside a transaction');

    const previous = locks.get(key) ?? Promise.resolve();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const next = previous.then(() => held);
    locks.set(key, next);
    await previous;
    tx.releases.push(release);
  }

  return {
    locks,
    transactions,
    acquireLock,
    countPendingVideoImports: vi.fn(),
    createHlsAssetPlaceholder: vi.fn(),
    lockOrgVideoImports: vi.fn(),
    lockVideoImportAsset: vi.fn(),
    orgLock: { held: false },
    touchPendingVideoImportBySource: vi.fn(),
    enqueueVideoImport: vi.fn(),
    isRedisConfigured: vi.fn(),
    isVideoImportJobLive: vi.fn(),
    patchVideoImportMarker: vi.fn(),
    waitForRedisReady: vi.fn(),
    probeVideoImportSource: vi.fn(),
    assertStorageCapacityOrThrow: vi.fn()
  };
});

vi.mock('@cio/core/services/assets/storage-limit', () => ({
  assertStorageCapacityOrThrow: mocks.assertStorageCapacityOrThrow
}));

vi.mock('@cio/db/queries/assets', () => ({
  countPendingVideoImports: mocks.countPendingVideoImports,
  createHlsAssetPlaceholder: mocks.createHlsAssetPlaceholder,
  lockOrgVideoImports: mocks.lockOrgVideoImports,
  lockVideoImportAsset: mocks.lockVideoImportAsset,
  touchPendingVideoImportBySource: mocks.touchPendingVideoImportBySource,
  patchVideoImportMarker: mocks.patchVideoImportMarker
}));
vi.mock('@cio/db/drizzle', async () => {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const store = new AsyncLocalStorage<{ releases: Array<() => void> }>();
  mocks.transactions.current = () => store.getStore();

  return {
    db: {
      transaction: async (run: (tx: string) => unknown) => {
        const tx = { releases: [] as Array<() => void> };

        try {
          return await store.run(tx, () => run('tx'));
        } finally {
          mocks.orgLock.held = false;
          tx.releases.forEach((release) => release());
        }
      }
    }
  };
});
vi.mock('@cio/jobs', async () => {
  const { withQueueDeadline } = await import('../../../../packages/jobs/src/deadline');

  return {
    enqueueVideoImport: mocks.enqueueVideoImport,
    isRedisConfigured: mocks.isRedisConfigured,
    isVideoImportJobLive: mocks.isVideoImportJobLive,
    waitForRedisReady: mocks.waitForRedisReady,
    withQueueDeadline
  };
});
vi.mock('@cio/core/services/assets/video-import', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/core/services/assets/video-import')>();

  return {
    MAX_PENDING_VIDEO_IMPORTS: original.MAX_PENDING_VIDEO_IMPORTS,
    buildVideoImportMetadata: original.buildVideoImportMetadata,
    hashVideoImportSource: original.hashVideoImportSource,
    readVideoImportHost: original.readVideoImportHost,
    resolveVideoImportSource: original.resolveVideoImportSource,
    probeVideoImportSource: mocks.probeVideoImportSource
  };
});

import { AppError } from '@api/utils/errors';
import { importPublicApiVideoService } from '@api/services/v1/media/import';

const ORG_ID = 'org-1';
const ACTOR_ID = 'profile-1';
const ASSET_ID = '000000a1-0000-4000-8000-0000000000a1';
const DRIVE_LINK = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing';
const DRIVE_DOWNLOAD = 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOp&export=download&confirm=t';

describe('importPublicApiVideoService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.countPendingVideoImports.mockResolvedValue(0);
    mocks.probeVideoImportSource.mockResolvedValue({ mimeType: 'video/mp4', fileName: 'Final.mp4', byteSize: 2048 });
    mocks.touchPendingVideoImportBySource.mockResolvedValue(null);
    mocks.createHlsAssetPlaceholder.mockImplementation(async ({ title }) => ({
      id: ASSET_ID,
      title,
      status: 'processing',
      hlsStatus: 'none'
    }));
    mocks.enqueueVideoImport.mockResolvedValue(undefined);
    mocks.isVideoImportJobLive.mockResolvedValue(false);
    mocks.patchVideoImportMarker.mockResolvedValue({ id: ASSET_ID });
    mocks.waitForRedisReady.mockResolvedValue(true);
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
    mocks.locks.clear();
    mocks.lockOrgVideoImports.mockImplementation(async (orgId: string) => {
      await mocks.acquireLock(`org:${orgId}`);
      mocks.orgLock.held = true;
    });
    mocks.lockVideoImportAsset.mockImplementation(async (assetId: string) => {
      await mocks.acquireLock(`asset:${assetId}`);
    });
  });

  it('checks the link, reserves the asset and queues the download', async () => {
    const result = await importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK });

    expect(result).toEqual({ assetId: ASSET_ID, title: 'Final.mp4', status: 'processing', hlsStatus: 'none' });
    expect(mocks.probeVideoImportSource).toHaveBeenCalledWith(DRIVE_DOWNLOAD);
    expect(mocks.createHlsAssetPlaceholder).toHaveBeenCalledWith(
      {
        organizationId: ORG_ID,
        createdByProfileId: ACTOR_ID,
        title: 'Final.mp4',
        byteSize: 2048,
        mimeType: 'video/mp4',
        metadata: { import: expect.objectContaining({ state: 'queued', sourceHost: 'drive.usercontent.google.com' }) }
      },
      'tx'
    );
    expect(mocks.enqueueVideoImport).toHaveBeenCalledWith(
      expect.objectContaining({
        assetId: ASSET_ID,
        organizationId: ORG_ID,
        actorId: ACTOR_ID,
        sourceUrl: DRIVE_DOWNLOAD,
        attemptId: expect.any(String)
      })
    );
  });

  it('prefers the given title and falls back to a default name', async () => {
    await expect(
      importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK, title: 'Weekly class' })
    ).resolves.toMatchObject({ title: 'Weekly class' });

    mocks.probeVideoImportSource.mockResolvedValue({ mimeType: 'video/mp4', fileName: null, byteSize: null });
    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).resolves.toMatchObject({
      title: 'video.mp4'
    });
  });

  it('refuses an import that would pass the storage limit before reserving anything', async () => {
    mocks.assertStorageCapacityOrThrow.mockRejectedValue(
      new AppError('This organization has reached its 100 GB storage limit.', 'STORAGE_LIMIT_REACHED', 403)
    );

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 403,
      code: 'STORAGE_LIMIT_REACHED'
    });
    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith(ORG_ID, 2048);
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
    expect(mocks.enqueueVideoImport).not.toHaveBeenCalled();
  });

  it('checks storage again inside the reservation, counting an undeclared size as one byte', async () => {
    mocks.probeVideoImportSource.mockResolvedValue({ mimeType: 'video/mp4', fileName: null, byteSize: null });

    await importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK });

    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenNthCalledWith(1, ORG_ID, 1);
    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenNthCalledWith(2, ORG_ID, 1, 'tx');
  });

  it('refuses a session without an automation actor', async () => {
    await expect(importPublicApiVideoService(ORG_ID, null, { url: DRIVE_LINK })).rejects.toBeInstanceOf(AppError);
    expect(mocks.probeVideoImportSource).not.toHaveBeenCalled();
  });

  it('refuses when the organization already has the maximum imports running', async () => {
    mocks.countPendingVideoImports.mockResolvedValue(5);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 429,
      code: 'IMPORT_LIMIT_REACHED'
    });
    expect(mocks.probeVideoImportSource).not.toHaveBeenCalled();
  });

  it('returns the unfinished import when the same link is sent again, even at the limit', async () => {
    const pending = { id: ASSET_ID, title: 'Weekly class', status: 'processing', hlsStatus: 'none' };
    mocks.touchPendingVideoImportBySource.mockResolvedValue(pending);
    mocks.countPendingVideoImports.mockResolvedValue(5);

    const result = await importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK, title: 'Weekly class' });

    expect(result).toEqual({ assetId: ASSET_ID, title: 'Weekly class', status: 'processing', hlsStatus: 'none' });
    expect(mocks.lockOrgVideoImports).toHaveBeenCalledWith(ORG_ID, 'tx');
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
    expect(mocks.enqueueVideoImport).toHaveBeenCalledOnce();
  });

  it('reserves one asset when the same link is sent twice at once', async () => {
    const pending = { id: ASSET_ID, title: 'First', status: 'processing', hlsStatus: 'none' };
    mocks.touchPendingVideoImportBySource.mockResolvedValueOnce(null).mockResolvedValueOnce(pending);
    mocks.enqueueVideoImport.mockRejectedValue(new Error('redis down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 503
    });
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
  });

  it('leaves an import whose job is live as it is, so a duplicate request cannot take it from its worker', async () => {
    const pending = { id: ASSET_ID, title: 'First', status: 'processing', hlsStatus: 'none' };
    mocks.touchPendingVideoImportBySource.mockResolvedValue(pending);
    mocks.isVideoImportJobLive.mockResolvedValue(true);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).resolves.toMatchObject({
      assetId: ASSET_ID
    });
    expect(mocks.patchVideoImportMarker).not.toHaveBeenCalled();
    expect(mocks.enqueueVideoImport).not.toHaveBeenCalled();
  });

  it('does not requeue its own new import when a duplicate request already queued it', async () => {
    mocks.isVideoImportJobLive.mockResolvedValue(true);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).resolves.toMatchObject({
      assetId: ASSET_ID
    });
    expect(mocks.createHlsAssetPlaceholder).toHaveBeenCalledOnce();
    expect(mocks.patchVideoImportMarker).not.toHaveBeenCalled();
    expect(mocks.enqueueVideoImport).not.toHaveBeenCalled();
  });

  it("queues a lost import under a new attempt id and keeps the previous run's id for cleanup, while holding the import's lock", async () => {
    const pending = { id: ASSET_ID, title: 'First', status: 'processing', hlsStatus: 'none' };
    mocks.touchPendingVideoImportBySource.mockResolvedValue(pending);

    await importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK });

    const [, , patch, client] = mocks.patchVideoImportMarker.mock.calls[0];
    expect(patch).toEqual({ attemptId: expect.any(String) });
    expect(client).toBe('tx');
    expect(mocks.enqueueVideoImport).toHaveBeenCalledWith(expect.objectContaining({ attemptId: patch.attemptId }));
    expect(mocks.lockVideoImportAsset).toHaveBeenCalledWith(ASSET_ID, 'tx');
    expect(mocks.lockVideoImportAsset.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.isVideoImportJobLive.mock.invocationCallOrder[0]
    );
  });

  it.each([
    ['a new import', null],
    ['a lost import', { id: ASSET_ID, title: 'First', status: 'processing', hlsStatus: 'none' }]
  ])(
    "queues %s without holding the organization's lock, so a slow queue never holds up its other imports",
    async (_label, pending) => {
      mocks.touchPendingVideoImportBySource.mockResolvedValue(pending);
      const orgLockHeldWhileQueueing: boolean[] = [];
      mocks.isVideoImportJobLive.mockImplementation(async () => {
        orgLockHeldWhileQueueing.push(mocks.orgLock.held);
        return false;
      });
      mocks.enqueueVideoImport.mockImplementation(async () => {
        orgLockHeldWhileQueueing.push(mocks.orgLock.held);
        return 'job-1';
      });

      await importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK });

      expect(mocks.lockOrgVideoImports).toHaveBeenCalled();
      expect(orgLockHeldWhileQueueing).toEqual([false, false]);
      expect(mocks.lockVideoImportAsset).toHaveBeenCalledOnce();
      expect(mocks.enqueueVideoImport).toHaveBeenCalledOnce();
    }
  );

  it("imports four links within Zapier's 30-second step limit even when every queue call nearly times out", async () => {
    vi.useFakeTimers();
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    let reserved = 0;
    mocks.waitForRedisReady.mockImplementation(async () => {
      await sleep(2_000);
      return true;
    });
    mocks.probeVideoImportSource.mockImplementation(async () => {
      await sleep(10_000);
      return { mimeType: 'video/mp4', fileName: 'Class.mp4', byteSize: 2048 };
    });
    mocks.isVideoImportJobLive.mockImplementation(async () => {
      await sleep(4_900);
      return false;
    });
    mocks.enqueueVideoImport.mockImplementation(async () => {
      await sleep(4_900);
      return 'job-1';
    });
    mocks.createHlsAssetPlaceholder.mockImplementation(async ({ title }) => {
      reserved += 1;
      return { id: `asset-${reserved}`, title, status: 'processing', hlsStatus: 'none' };
    });

    try {
      const startedAt = Date.now();
      const finishedAfterMs: number[] = [];
      const links = [1, 2, 3, 4].map((index) => `https://videos.example.com/class-${index}.mp4`);
      const requests = links.map(async (url) => {
        const result = await importPublicApiVideoService(ORG_ID, ACTOR_ID, { url });
        finishedAfterMs.push(Date.now() - startedAt);
        return result;
      });

      await vi.advanceTimersByTimeAsync(30_000);

      expect(finishedAfterMs).toHaveLength(4);
      expect(Math.max(...finishedAfterMs)).toBeLessThanOrEqual(2_000 + 10_000 + 4_900 + 4_900);
      await expect(Promise.all(requests)).resolves.toHaveLength(4);
      expect(mocks.enqueueVideoImport).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives up with 503 instead of holding the lock when the queue does not answer', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.enqueueVideoImport.mockReturnValue(new Promise(() => undefined));

    try {
      const request = importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK });
      const outcome = expect(request).rejects.toMatchObject({ statusCode: 503 });
      await vi.advanceTimersByTimeAsync(5_000);
      await outcome;
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails with 503 before reserving anything when the job queue is down', async () => {
    mocks.waitForRedisReady.mockResolvedValue(false);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 503
    });
    expect(mocks.probeVideoImportSource).not.toHaveBeenCalled();
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
  });

  it('counts again under the lock, so requests sent together cannot pass the limit', async () => {
    mocks.countPendingVideoImports.mockResolvedValueOnce(4).mockResolvedValueOnce(5);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 429
    });
    expect(mocks.lockOrgVideoImports).toHaveBeenCalledWith(ORG_ID, 'tx');
    expect(mocks.countPendingVideoImports).toHaveBeenLastCalledWith(ORG_ID, 'tx');
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
    expect(mocks.enqueueVideoImport).not.toHaveBeenCalled();
  });

  it('fails with 503 before checking the link when the job queue is not configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 503
    });
    expect(mocks.probeVideoImportSource).not.toHaveBeenCalled();
  });

  it('reserves nothing when the link check fails', async () => {
    mocks.probeVideoImportSource.mockRejectedValue(new AppError('web page', 'IMPORT_SOURCE_NOT_VIDEO', 422));

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 422,
      code: 'IMPORT_SOURCE_NOT_VIDEO'
    });
    expect(mocks.createHlsAssetPlaceholder).not.toHaveBeenCalled();
  });

  it('keeps the reserved asset for a repeated call when the download cannot be queued', async () => {
    mocks.enqueueVideoImport.mockRejectedValue(new Error('redis down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(importPublicApiVideoService(ORG_ID, ACTOR_ID, { url: DRIVE_LINK })).rejects.toMatchObject({
      statusCode: 503
    });
    expect(mocks.createHlsAssetPlaceholder).toHaveBeenCalledOnce();
    expect(mocks.enqueueVideoImport).toHaveBeenCalledOnce();
  });
});
