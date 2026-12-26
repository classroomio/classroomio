import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDeadLetterJobById: vi.fn(),
  markDeadLetterReplayed: vi.fn(),
  listDeadLetterJobs: vi.fn(),
  getAssetById: vi.fn(),
  enqueueAdmitMediaJob: vi.fn(),
  enqueueHlsEncode: vi.fn(),
  enqueueAssetStorageCleanup: vi.fn(),
  getJob: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({ env: { PRIVATE_SERVER_KEY: 'server-key' } }));

vi.mock('@cio/db/queries', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return {
    ...actual,
    getDeadLetterJobById: mocks.getDeadLetterJobById,
    markDeadLetterReplayed: mocks.markDeadLetterReplayed,
    listDeadLetterJobs: mocks.listDeadLetterJobs
  };
});

vi.mock('@cio/db/queries/assets', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, getAssetById: mocks.getAssetById };
});

vi.mock('@cio/jobs', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return {
    ...actual,
    enqueueAdmitMediaJob: mocks.enqueueAdmitMediaJob,
    enqueueHlsEncode: mocks.enqueueHlsEncode,
    enqueueAssetStorageCleanup: mocks.enqueueAssetStorageCleanup,
    getQueue: () => ({ getJob: mocks.getJob })
  };
});

import type { Context, Next } from 'hono';

import { Hono } from '@api/utils/hono';
import { internalDeadLetterRouter } from '@api/routes/internal/dead-letter';
import { replayDeadLetterJobService } from '@cio/core/services/jobs/dead-letter-replay';

const ROW_ID = '5b0f9f0e-8d77-4f3a-9a46-3e0b6f5d2f10';
const ORG_ID = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const ASSET_ID = 'd7efc006-e133-4aee-9944-0bce676407bc';

const admitRow = {
  id: ROW_ID,
  organizationId: ORG_ID,
  queueName: 'maintenance',
  jobName: 'admit-media-job',
  payload: {
    organizationId: ORG_ID,
    assetId: ASSET_ID,
    storageKey: `${ASSET_ID}/source.mp4`,
    triggeredByProfileId: 'profile-1',
    withTranscription: true
  },
  replayedAt: null
};

describe('replayDeadLetterJobService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.markDeadLetterReplayed.mockResolvedValue(true);
    mocks.enqueueAdmitMediaJob.mockResolvedValue('admit-1');
    mocks.enqueueHlsEncode.mockResolvedValue('hls-1');
  });

  it('re-enqueues an admit-media-job from its stored payload and marks the row replayed', async () => {
    mocks.getDeadLetterJobById.mockResolvedValue(admitRow);

    await expect(replayDeadLetterJobService(ROW_ID)).resolves.toEqual({ jobId: 'admit-1' });
    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledWith(expect.objectContaining({ assetId: ASSET_ID }));
    expect(mocks.markDeadLetterReplayed).toHaveBeenCalledWith(ROW_ID);
  });

  it('drops the retired withTranscription flag from a stored admit payload', async () => {
    mocks.getDeadLetterJobById.mockResolvedValue(admitRow);

    await replayDeadLetterJobService(ROW_ID);

    expect(mocks.enqueueAdmitMediaJob.mock.calls[0][0]).not.toHaveProperty('withTranscription');
  });

  it('replays the enqueue-failure rows the upload path writes', async () => {
    mocks.getDeadLetterJobById.mockResolvedValue({
      ...admitRow,
      queueName: 'org-media-job-cap',
      jobName: 'enqueue-media-post-processing'
    });

    await replayDeadLetterJobService(ROW_ID);

    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledOnce();
  });

  it('replays a legacy enqueue-failure row that never recorded a transcription choice', async () => {
    const { withTranscription: _omitted, ...legacyPayload } = admitRow.payload;
    mocks.getDeadLetterJobById.mockResolvedValue({
      ...admitRow,
      queueName: 'org-media-job-cap',
      jobName: 'enqueue-media-post-processing',
      payload: legacyPayload
    });

    await replayDeadLetterJobService(ROW_ID);

    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: legacyPayload.assetId })
    );
    expect(mocks.enqueueAdmitMediaJob).not.toHaveBeenCalledWith(expect.objectContaining({ withTranscription: true }));
  });

  it('rebuilds an HLS encode from the asset when the row only stored the asset id, clearing a failed job first', async () => {
    const remove = vi.fn();
    mocks.getJob.mockResolvedValue({ getState: async () => 'completed', remove });
    mocks.getAssetById.mockResolvedValue({ storageKey: `${ASSET_ID}/source.mp4` });
    mocks.getDeadLetterJobById.mockResolvedValue({
      id: ROW_ID,
      organizationId: ORG_ID,
      queueName: 'media-hls',
      jobName: 'hls-encode',
      payload: { assetId: ASSET_ID },
      replayedAt: null
    });

    await replayDeadLetterJobService(ROW_ID);

    expect(remove).toHaveBeenCalledOnce();
    expect(mocks.enqueueHlsEncode).toHaveBeenCalledWith({
      assetId: ASSET_ID,
      storageKey: `${ASSET_ID}/source.mp4`,
      actorContext: { userId: null, organizationId: ORG_ID }
    });
  });

  it('keeps a live replacement encode job instead of removing it', async () => {
    const remove = vi.fn();
    mocks.getJob.mockResolvedValue({ getState: async () => 'waiting', remove });
    mocks.getDeadLetterJobById.mockResolvedValue({
      id: ROW_ID,
      organizationId: ORG_ID,
      queueName: 'media-hls',
      jobName: 'hls-encode',
      payload: {
        assetId: ASSET_ID,
        storageKey: `${ASSET_ID}/source.mp4`,
        actorContext: { userId: null, organizationId: ORG_ID }
      },
      replayedAt: null
    });

    await replayDeadLetterJobService(ROW_ID);

    expect(remove).not.toHaveBeenCalled();
  });

  it.each(['storage-cleanup', 'maintenance'])(
    'queues a saved storage cleanup from a %s row again under an id derived from the row',
    async (queueName) => {
      const cleanup = {
        organizationId: ORG_ID,
        assetId: ASSET_ID,
        prefixes: [{ bucket: 'videos', prefix: `${ASSET_ID}/` }],
        keys: [{ bucket: 'videos', key: `${ASSET_ID}/import-run-1.mp4` }],
        unfinishedVideoUploadPrefixes: [`${ASSET_ID}/import-run-1`]
      };
      mocks.getDeadLetterJobById.mockResolvedValue({
        ...admitRow,
        queueName,
        jobName: 'asset-storage-cleanup',
        payload: cleanup
      });
      mocks.enqueueAssetStorageCleanup.mockResolvedValue(`dead-letter-${ROW_ID}`);

      await expect(replayDeadLetterJobService(ROW_ID)).resolves.toEqual({ jobId: `dead-letter-${ROW_ID}` });

      expect(mocks.enqueueAssetStorageCleanup).toHaveBeenCalledWith(cleanup, { jobId: `dead-letter-${ROW_ID}` });
      expect(mocks.markDeadLetterReplayed).toHaveBeenCalledWith(ROW_ID);
    }
  );

  it('refuses a storage cleanup row whose payload is not a cleanup', async () => {
    mocks.getDeadLetterJobById.mockResolvedValue({
      ...admitRow,
      queueName: 'storage-cleanup',
      jobName: 'asset-storage-cleanup',
      payload: { assetId: ASSET_ID }
    });

    await expect(replayDeadLetterJobService(ROW_ID)).rejects.toMatchObject({ statusCode: 422 });
    expect(mocks.enqueueAssetStorageCleanup).not.toHaveBeenCalled();
    expect(mocks.markDeadLetterReplayed).not.toHaveBeenCalled();
  });

  it('rejects a row that was already replayed without enqueueing again', async () => {
    mocks.getDeadLetterJobById.mockResolvedValue({ ...admitRow, replayedAt: '2026-12-01T00:00:00.000Z' });

    await expect(replayDeadLetterJobService(ROW_ID)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.enqueueAdmitMediaJob).not.toHaveBeenCalled();
    expect(mocks.markDeadLetterReplayed).not.toHaveBeenCalled();
  });

  it('reports a missing row and an unsupported queue', async () => {
    mocks.getDeadLetterJobById.mockResolvedValueOnce(null);
    await expect(replayDeadLetterJobService(ROW_ID)).rejects.toMatchObject({ statusCode: 404 });

    mocks.getDeadLetterJobById.mockResolvedValueOnce({ ...admitRow, queueName: 'email', jobName: 'send' });
    await expect(replayDeadLetterJobService(ROW_ID)).rejects.toMatchObject({ statusCode: 422 });
    expect(mocks.markDeadLetterReplayed).not.toHaveBeenCalled();
  });

  it('leaves the row unreplayed when the re-enqueue fails so it can be retried', async () => {
    mocks.getDeadLetterJobById.mockResolvedValue(admitRow);
    mocks.enqueueAdmitMediaJob.mockRejectedValue(new Error('redis down'));

    await expect(replayDeadLetterJobService(ROW_ID)).rejects.toThrow('redis down');
    expect(mocks.markDeadLetterReplayed).not.toHaveBeenCalled();
  });
});

describe('internal dead-letter routes authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDeadLetterJobById.mockResolvedValue(admitRow);
    mocks.markDeadLetterReplayed.mockResolvedValue(true);
    mocks.enqueueAdmitMediaJob.mockResolvedValue('admit-1');
    mocks.listDeadLetterJobs.mockResolvedValue([admitRow]);
  });

  const replayPath = `/${ROW_ID}/replay`;

  it('rejects a replay with no key and with a wrong key', async () => {
    const missing = await internalDeadLetterRouter.request(replayPath, { method: 'POST' });
    const wrong = await internalDeadLetterRouter.request(replayPath, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong' }
    });

    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(mocks.enqueueAdmitMediaJob).not.toHaveBeenCalled();
  });

  it('rejects an org admin or member session, and a user of another org', async () => {
    const app = new Hono()
      .use('*', async (c: Context, next: Next) => {
        c.set('user', { id: 'admin-1' });
        c.set('session', { id: 'session-1' });
        await next();
      })
      .route('/', internalDeadLetterRouter);

    const replay = await app.request(replayPath, { method: 'POST' });
    const list = await app.request('/', { method: 'GET' });

    expect(replay.status).toBe(401);
    expect(list.status).toBe(401);
    expect(mocks.enqueueAdmitMediaJob).not.toHaveBeenCalled();
    expect(mocks.listDeadLetterJobs).not.toHaveBeenCalled();
  });

  it('accepts the server key', async () => {
    const replay = await internalDeadLetterRouter.request(replayPath, {
      method: 'POST',
      headers: { Authorization: 'Bearer server-key' }
    });
    const list = await internalDeadLetterRouter.request('/', {
      method: 'GET',
      headers: { Authorization: 'Bearer server-key' }
    });

    expect(replay.status).toBe(200);
    expect(list.status).toBe(200);
    expect(mocks.enqueueAdmitMediaJob).toHaveBeenCalledOnce();
  });
});
