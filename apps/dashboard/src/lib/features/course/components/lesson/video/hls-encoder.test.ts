import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { api, captureException } = vi.hoisted(() => ({
  api: {
    init: vi.fn(),
    presign1080: vi.fn(),
    abort1080: vi.fn()
  },
  captureException: vi.fn()
}));

vi.mock('$lib/utils/services/api', () => ({
  classroomio: {
    organization: {
      assets: {
        hls: { init: { $post: api.init } },
        ':assetId': {
          hls: { '1080': { presign: { $post: api.presign1080 }, $delete: api.abort1080 } }
        }
      }
    }
  }
}));

vi.mock('@sentry/sveltekit', () => ({
  withScope: (callback: (scope: { setContext: () => void; setTag: () => void }) => void) =>
    callback({ setContext: () => {}, setTag: () => {} }),
  captureException
}));

import { ALL_HLS_RUNGS, encodeAndUploadHls, encodeAndUploadHls1080, selectRungsForSource } from './hls-encoder';
import { HlsEncoderError } from './hls-upload-put';
import { buildPngFile, buildVideoFile, CHROME_CHANGED_FILE_ERRORS, makeVanishingFile } from './video-source.fixture';
import { VideoSourceError } from './video-source';

function mockTrack(height: number) {
  return { displayHeight: height, displayWidth: Math.round(height * (16 / 9)) };
}

describe('selectRungsForSource', () => {
  it('returns 360p and 720p for HD sources under 100MB', () => {
    const rungs = selectRungsForSource(mockTrack(1080) as never, 720, 50 * 1024 * 1024);

    expect(rungs.map((rung) => rung.name)).toEqual(['p360', 'p720']);
  });

  it('returns only the highest rung for large HD sources', () => {
    const rungs = selectRungsForSource(mockTrack(1080) as never, 720, 195 * 1024 * 1024);

    expect(rungs).toEqual([ALL_HLS_RUNGS.find((rung) => rung.name === 'p720')]);
  });

  it('returns a single 360p rung for low-resolution sources', () => {
    const rungs = selectRungsForSource(mockTrack(480) as never, 720, 200 * 1024 * 1024);

    expect(rungs.map((rung) => rung.name)).toEqual(['p360']);
  });
});

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the encoder to reject');
    },
    (error: unknown) => error
  );
}

describe('source checks before encoding', () => {
  beforeEach(() => {
    vi.stubGlobal('VideoEncoder', class {});
    api.init.mockReset();
    api.presign1080.mockReset().mockRejectedValue(new Error('presign unavailable'));
    api.abort1080.mockReset().mockResolvedValue({ ok: true, status: 200 });
    captureException.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('encodeAndUploadHls1080', () => {
    it.each([
      ['an empty file', async () => new File([], 'lecture.mp4', { type: 'video/mp4' }), 'empty'],
      ['an image', async () => buildPngFile(), 'not_video'],
      ['a 720p video', async () => buildVideoFile({ width: 1280, height: 720 }), 'below_1080']
    ])('rejects %s without marking the run, calling the server or reporting it', async (_label, buildFile, problem) => {
      const onSourceAccepted = vi.fn();

      const error = await rejection(
        encodeAndUploadHls1080({ file: await buildFile(), assetId: 'asset-1', onSourceAccepted })
      );

      expect(error).toBeInstanceOf(VideoSourceError);
      expect((error as VideoSourceError).problem).toBe(problem);
      expect(onSourceAccepted).not.toHaveBeenCalled();
      expect(api.presign1080).not.toHaveBeenCalled();
      expect(api.abort1080).not.toHaveBeenCalled();
      expect(captureException).not.toHaveBeenCalled();
    });

    it('accepts a 1080p video, then cleans up and reports a server failure', async () => {
      const onSourceAccepted = vi.fn();

      const error = await rejection(
        encodeAndUploadHls1080({
          file: await buildVideoFile({ width: 1920, height: 1080 }),
          assetId: 'asset-1',
          onSourceAccepted
        })
      );

      expect((error as Error).message).toBe('presign unavailable');
      expect(onSourceAccepted).toHaveBeenCalledTimes(1);
      expect(api.abort1080).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(error);
    });

    it('reports a file that stops reading mid-run as unreadable and cleans up', async () => {
      const vanishing = makeVanishingFile(
        await buildVideoFile({ width: 1920, height: 1080 }),
        Number.POSITIVE_INFINITY,
        CHROME_CHANGED_FILE_ERRORS
      );
      api.presign1080.mockImplementation(async () => {
        vanishing.vanishAfter(0);
        throw new TypeError('network error');
      });

      const error = await rejection(encodeAndUploadHls1080({ file: vanishing.file, assetId: 'asset-1' }));

      expect(error).toBeInstanceOf(VideoSourceError);
      expect((error as VideoSourceError).problem).toBe('unreadable');
      expect(api.abort1080).toHaveBeenCalledTimes(1);
      expect(captureException).not.toHaveBeenCalled();
    });

    it('fails without WebCodecs before accepting the file or calling the server', async () => {
      vi.stubGlobal('VideoEncoder', undefined);
      const onSourceAccepted = vi.fn();

      const error = await rejection(
        encodeAndUploadHls1080({
          file: await buildVideoFile({ width: 1920, height: 1080 }),
          assetId: 'asset-1',
          onSourceAccepted
        })
      );

      expect(error).toBeInstanceOf(HlsEncoderError);
      expect((error as HlsEncoderError).code).toBe('webcodecs_unsupported');
      expect(onSourceAccepted).not.toHaveBeenCalled();
      expect(api.abort1080).not.toHaveBeenCalled();
    });
  });

  describe('encodeAndUploadHls', () => {
    it.each([
      ['an empty file', async () => new File([], 'lecture.mp4', { type: 'video/mp4' }), 'empty'],
      ['an image', async () => buildPngFile(), 'not_video'],
      ['a video under 360p', async () => buildVideoFile({ width: 320, height: 180 }), 'too_low_resolution']
    ])('rejects %s before reserving an asset or reporting it', async (_label, buildFile, problem) => {
      const error = await rejection(encodeAndUploadHls({ file: await buildFile() }));

      expect(error).toBeInstanceOf(VideoSourceError);
      expect((error as VideoSourceError).problem).toBe(problem);
      expect(api.init).not.toHaveBeenCalled();
      expect(captureException).not.toHaveBeenCalled();
    });
  });
});
