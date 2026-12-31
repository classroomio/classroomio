import { PassThrough } from 'node:stream';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  sent: [] as Array<{ command: string; input: Record<string, unknown>; abortSignal?: AbortSignal }>,
  failOnPart: 0,
  createPending: null as Promise<{ UploadId: string }> | null,
  createError: null as Error | null
}));

vi.mock('@cio/core/config/storage', () => ({
  getStorageConfig: () => ({ bucketVideos: 'videos' }),
  getPresignS3Client: () => ({}),
  getS3Client: () => ({
    send: async (
      command: { constructor: { name: string }; input: Record<string, unknown> },
      options?: { abortSignal?: AbortSignal }
    ) => {
      state.sent.push({ command: command.constructor.name, input: command.input, abortSignal: options?.abortSignal });

      if (command.constructor.name === 'CreateMultipartUploadCommand') {
        if (state.createError) throw state.createError;
        if (state.createPending) return await state.createPending;

        return { UploadId: 'upload-1' };
      }
      if (command.constructor.name === 'UploadPartCommand') {
        if (command.input.PartNumber === state.failOnPart) throw new Error('part failed');

        return { ETag: `etag-${command.input.PartNumber}` };
      }
      if (command.constructor.name === 'ListMultipartUploadsCommand') {
        return command.input.KeyMarker
          ? { Uploads: [{ Key: 'asset-1/source.mp4', UploadId: 'old-2' }], IsTruncated: false }
          : {
              Uploads: [{ Key: 'asset-1/source.mp4', UploadId: 'old-1' }],
              IsTruncated: true,
              NextKeyMarker: 'asset-1/source.mp4',
              NextUploadIdMarker: 'old-1'
            };
      }

      return {};
    }
  })
}));
vi.mock('@cio/core/utils/redis/redis', () => ({ redis: null, logRedisUnavailableOnce: () => undefined }));

import { abortUnfinishedVideoUploads, MULTIPART_PART_BYTES, uploadStreamToVideoBucket } from '@cio/core/utils/s3';

async function* chunks(sizes: number[]) {
  for (const size of sizes) yield Buffer.alloc(size, 1);
}

function partSizes() {
  return state.sent
    .filter((entry) => entry.command === 'UploadPartCommand')
    .map((entry) => (entry.input.Body as Buffer).length);
}

beforeEach(() => {
  state.sent = [];
  state.failOnPart = 0;
  state.createPending = null;
  state.createError = null;
});

describe('uploadStreamToVideoBucket', () => {
  it('cuts equal parts with only the last one smaller', async () => {
    const third = Math.floor(MULTIPART_PART_BYTES / 3);
    const sizes = [third, third, third + 100, MULTIPART_PART_BYTES, 5];
    const total = sizes.reduce((sum, size) => sum + size, 0);

    await expect(uploadStreamToVideoBucket('asset-1/source.mp4', chunks(sizes), 'video/mp4')).resolves.toBe(total);

    const sizesSent = partSizes();
    expect(sizesSent.slice(0, -1).every((size) => size === MULTIPART_PART_BYTES)).toBe(true);
    expect(sizesSent.reduce((sum, size) => sum + size, 0)).toBe(total);

    const complete = state.sent.at(-1)!;
    expect(complete.command).toBe('CompleteMultipartUploadCommand');
    expect(complete.input.MultipartUpload).toEqual({
      Parts: sizesSent.map((_size, index) => ({ ETag: `etag-${index + 1}`, PartNumber: index + 1 }))
    });
    expect(state.sent[0].input).toMatchObject({
      Bucket: 'videos',
      Key: 'asset-1/source.mp4',
      ContentType: 'video/mp4'
    });
  });

  it('uploads one empty part for an empty body so the upload can complete', async () => {
    await expect(uploadStreamToVideoBucket('asset-1/source.mp4', chunks([]), 'video/mp4')).resolves.toBe(0);
    expect(partSizes()).toEqual([0]);
  });

  it('aborts the multipart upload with a separate bounded signal when a part fails', async () => {
    state.failOnPart = 2;
    const controller = new AbortController();

    await expect(
      uploadStreamToVideoBucket(
        'asset-1/source.mp4',
        chunks([MULTIPART_PART_BYTES * 2 + 1]),
        'video/mp4',
        controller.signal
      )
    ).rejects.toThrow('part failed');

    const create = state.sent[0];
    const abort = state.sent.at(-1)!;
    expect(abort).toMatchObject({
      command: 'AbortMultipartUploadCommand',
      input: { UploadId: 'upload-1' }
    });
    expect(create.abortSignal).toBe(controller.signal);
    expect(abort.abortSignal).toBeInstanceOf(AbortSignal);
    expect(abort.abortSignal).not.toBe(controller.signal);
    expect(abort.abortSignal?.aborted).toBe(false);
  });

  it('aborts the multipart upload when the body fails', async () => {
    async function* broken() {
      yield Buffer.alloc(10);
      throw new Error('source dropped');
    }

    await expect(uploadStreamToVideoBucket('asset-1/source.mp4', broken(), 'video/mp4')).rejects.toThrow(
      'source dropped'
    );
    expect(state.sent.map((entry) => entry.command)).toEqual([
      'CreateMultipartUploadCommand',
      'AbortMultipartUploadCommand'
    ]);
  });

  it('handles a body error that arrives while multipart creation is pending', async () => {
    let resolveCreate!: (value: { UploadId: string }) => void;
    state.createPending = new Promise((resolve) => {
      resolveCreate = resolve;
    });
    const body = new PassThrough();
    const upload = uploadStreamToVideoBucket('asset-1/source.mp4', body, 'video/mp4');

    body.destroy(new Error('source dropped'));
    await new Promise((resolve) => setImmediate(resolve));
    resolveCreate({ UploadId: 'upload-1' });

    await expect(upload).rejects.toThrow('source dropped');
    expect(state.sent.map((entry) => entry.command)).toEqual([
      'CreateMultipartUploadCommand',
      'AbortMultipartUploadCommand'
    ]);
  });

  it('releases the body when multipart creation fails', async () => {
    state.createError = new Error('storage down');
    const body = new PassThrough();
    const upload = uploadStreamToVideoBucket('asset-1/source.mp4', body, 'video/mp4');

    await expect(upload).rejects.toThrow('storage down');
    expect(body.destroyed).toBe(true);
    expect(state.sent.map((entry) => entry.command)).toEqual(['CreateMultipartUploadCommand']);
  });
});

describe('abortUnfinishedVideoUploads', () => {
  it("aborts every upload under the asset's prefix, across pages", async () => {
    await abortUnfinishedVideoUploads('asset-1/');

    const listed = state.sent.filter((entry) => entry.command === 'ListMultipartUploadsCommand');
    const aborted = state.sent.filter((entry) => entry.command === 'AbortMultipartUploadCommand');

    expect(listed.map((entry) => entry.input)).toEqual([
      { Bucket: 'videos', Prefix: 'asset-1/', KeyMarker: undefined, UploadIdMarker: undefined },
      { Bucket: 'videos', Prefix: 'asset-1/', KeyMarker: 'asset-1/source.mp4', UploadIdMarker: 'old-1' }
    ]);
    expect(aborted.map((entry) => entry.input.UploadId)).toEqual(['old-1', 'old-2']);
    expect(state.sent.every((entry) => entry.abortSignal instanceof AbortSignal && !entry.abortSignal.aborted)).toBe(
      true
    );
  });
});
