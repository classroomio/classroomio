import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  sent: [] as Array<{ command: string; input: Record<string, unknown> }>,
  failOnPart: 0
}));

vi.mock('@cio/core/config/storage', () => ({
  getStorageConfig: () => ({ bucketVideos: 'videos' }),
  getPresignS3Client: () => ({}),
  getS3Client: () => ({
    send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      state.sent.push({ command: command.constructor.name, input: command.input });

      if (command.constructor.name === 'CreateMultipartUploadCommand') return { UploadId: 'upload-1' };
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

  it('aborts the multipart upload when a part fails', async () => {
    state.failOnPart = 2;

    await expect(
      uploadStreamToVideoBucket('asset-1/source.mp4', chunks([MULTIPART_PART_BYTES * 2 + 1]), 'video/mp4')
    ).rejects.toThrow('part failed');
    expect(state.sent.at(-1)).toMatchObject({
      command: 'AbortMultipartUploadCommand',
      input: { UploadId: 'upload-1' }
    });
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
  });
});
