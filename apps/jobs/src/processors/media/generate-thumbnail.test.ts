import { writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Slot } from './thumbnail-frames';

const state = vi.hoisted(() => ({
  cancelRequested: false,
  cancelOnFrameExtract: false,
  failingSlot: null as string | null,
  frameWriteDelayMs: 0,
  frameWriteErrors: [] as string[],
  frameRuns: [] as Promise<void>[],
  uploadedKeys: [] as string[],
  assetUpdates: [] as Record<string, unknown>[]
}));

vi.mock('@cio/db/queries', () => ({
  getJobStep: async () => null,
  upsertJobStep: async () => undefined,
  updateMediaJob: async () => undefined,
  getAssetById: async () => ({ durationSeconds: 60 }),
  updateAsset: async (_assetId: string, _organizationId: string, patch: Record<string, unknown>) => {
    state.assetUpdates.push(patch);
  }
}));

vi.mock('../../config/storage', () => ({
  getStorageConfig: () => ({ mediaPublicBaseUrl: 'https://cdn.test' })
}));

vi.mock('../../utils/storage', async () => {
  const { rm } = await import('node:fs/promises');
  return {
    mediaBucket: () => 'media',
    videosBucket: () => 'videos',
    presignObjectUrl: async (bucket: string, key: string) => `https://storage.test/${bucket}/${key}`,
    readObjectText: async () => '',
    safeUnlink: async (filePath: string) => rm(filePath, { force: true }),
    uploadBufferToBucket: async (_bucket: string, key: string) => {
      state.uploadedKeys.push(key);
    }
  };
});

vi.mock('../../utils/ffmpeg', () => ({
  remoteMediaInputArgs: () => [],
  ffprobeJson: async () => ({ format: { duration: '60' }, streams: [] }),
  ffmpegProbeLuma: async () => 120,
  ffmpegRun: (args: string[]) => {
    if (state.cancelOnFrameExtract) state.cancelRequested = true;
    const run = writeFrameLater(args[args.length - 1]);
    state.frameRuns.push(run);

    return run;
  }
}));

async function writeFrameLater(outputPath: string): Promise<void> {
  await sleep(state.frameWriteDelayMs);
  try {
    await writeFile(outputPath, Buffer.from('jpeg'));
  } catch (error) {
    state.frameWriteErrors.push((error as Error).message);
    throw error;
  }
}

vi.mock('./thumbnail-frames', async (importOriginal) => {
  const original = await importOriginal<typeof import('./thumbnail-frames')>();
  return {
    ...original,
    slotCandidateTimes: (slot: Slot, durationSeconds: number) => {
      if (slot === state.failingSlot) throw new Error(`no times for ${slot}`);

      return original.slotCandidateTimes(slot, durationSeconds);
    }
  };
});

vi.mock('../../utils/cancel', () => {
  class JobCanceledError extends Error {}
  return {
    JobCanceledError,
    errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error)),
    throwIfCancelRequested: async (mediaJobId: string) => {
      if (state.cancelRequested) throw new JobCanceledError(`Media job ${mediaJobId} canceled`);
    }
  };
});

vi.mock('../../utils/logger', () => ({
  log: { info: () => {}, warn: () => {}, error: () => {} }
}));

const { processGenerateThumbnail } = await import('./generate-thumbnail');

const payload = {
  mediaJobId: '00000000-0000-4000-8000-000000000001',
  assetId: '00000000-0000-4000-8000-000000000002',
  storageKey: 'uploads/lecture.mp4',
  actorContext: { userId: null, organizationId: '00000000-0000-4000-8000-000000000003' }
};

beforeEach(() => {
  state.cancelRequested = false;
  state.cancelOnFrameExtract = false;
  state.failingSlot = null;
  state.frameWriteDelayMs = 0;
  state.frameWriteErrors = [];
  state.frameRuns = [];
  state.uploadedKeys = [];
  state.assetUpdates = [];
});

describe('processGenerateThumbnail', () => {
  it('uploads a candidate per slot and saves the middle one as the thumbnail', async () => {
    const result = await processGenerateThumbnail(payload);

    expect(result.candidates.map((candidate) => candidate.slot)).toEqual(['middle', 'start', 'end']);
    expect(state.uploadedKeys).toHaveLength(3);
    expect(state.assetUpdates).toHaveLength(1);
    expect(state.assetUpdates[0].thumbnailUrl).toMatch(/^https:\/\/cdn\.test\/thumbnails\/.+\/middle-\d+\.jpg$/);
  });

  it('uploads and saves nothing when the job is canceled while frames are captured', async () => {
    state.cancelOnFrameExtract = true;

    await expect(processGenerateThumbnail(payload)).rejects.toThrow(/canceled/);
    expect(state.uploadedKeys).toEqual([]);
    expect(state.assetUpdates).toEqual([]);
  });

  it('keeps the scratch directory until every slot has finished when one slot fails', async () => {
    state.failingSlot = 'start';
    state.frameWriteDelayMs = 50;

    await expect(processGenerateThumbnail(payload)).rejects.toThrow('no times for start');
    await Promise.allSettled(state.frameRuns);
    expect(state.frameRuns).not.toHaveLength(0);
    expect(state.frameWriteErrors).toEqual([]);
    expect(state.uploadedKeys).toEqual([]);
  });
});
