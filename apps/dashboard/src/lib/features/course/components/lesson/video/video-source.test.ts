import { EncodedPacketSink, UnsupportedInputFormatError } from 'mediabunny';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  buildAudioOnlyFile,
  buildPngFile,
  buildVideoFile,
  CHROME_CHANGED_FILE_ERRORS,
  makeVanishingFile
} from './video-source.fixture';
import {
  fileBecameUnreadable,
  hasAviSignature,
  openVideoSource,
  resolveVideoSourceError,
  toVideoSourceError,
  VideoSourceError,
  type VideoSourceProblem
} from './video-source';

async function rejectionProblem(promise: Promise<unknown>): Promise<VideoSourceProblem | null> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught
  );

  return error instanceof VideoSourceError ? error.problem : null;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('openVideoSource', () => {
  it('rejects an empty file before reading it', async () => {
    const file = new File([], 'lecture.mp4', { type: 'video/mp4' });

    expect(await rejectionProblem(openVideoSource(file))).toBe('empty');
  });

  it('rejects an image as not a video', async () => {
    expect(await rejectionProblem(openVideoSource(buildPngFile()))).toBe('not_video');
  });

  it('rejects a container without a video track', async () => {
    const file = await buildAudioOnlyFile();

    expect(await rejectionProblem(openVideoSource(file))).toBe('not_video');
  });

  it('rejects a file that cannot be read', async () => {
    const { file } = makeVanishingFile(await buildVideoFile({ width: 1280, height: 720 }), 0);

    expect(await rejectionProblem(openVideoSource(file))).toBe('unreadable');
  });

  it('rejects a file that Chrome can no longer stream as unreadable', async () => {
    const video = await buildVideoFile({ width: 1280, height: 720 });
    const { file } = makeVanishingFile(video, 0, CHROME_CHANGED_FILE_ERRORS);

    expect(await rejectionProblem(openVideoSource(file))).toBe('unreadable');
  });

  it('opens a video and reports its size and duration', async () => {
    const source = await openVideoSource(await buildVideoFile({ width: 1920, height: 1080, seconds: 4 }));

    expect(source.videoTrack.displayHeight).toBe(1080);
    expect(source.durationSeconds).toBeGreaterThan(3);
    expect(source.audioTrack).toBeNull();
    source.dispose();
  });

  describe('when the file disappears while it is being read', () => {
    const unhandled: unknown[] = [];
    const recordUnhandled = (reason: unknown) => unhandled.push(reason);

    beforeEach(() => {
      unhandled.length = 0;
      process.on('unhandledRejection', recordUnhandled);
    });

    afterEach(() => {
      process.off('unhandledRejection', recordUnhandled);
    });

    it('keeps read-ahead failures out of unhandled rejections and exposes them', async () => {
      const video = await buildVideoFile({ width: 1920, height: 1080, seconds: 60, packetBytes: 20_000 });
      const vanishing = makeVanishingFile(video);
      const source = await openVideoSource(vanishing.file);
      vanishing.vanishAfter(Math.floor(video.size / 2));
      const sink = new EncodedPacketSink(source.videoTrack);

      let packetsRead = 0;
      const readError = await (async () => {
        for await (const _packet of sink.packets()) {
          packetsRead += 1;
          if (packetsRead % 20 === 0) await wait(5);
        }
      })().then(
        () => null,
        (caught: unknown) => caught
      );
      await wait(100);
      source.dispose();

      expect(packetsRead).toBeGreaterThan(0);
      expect(toVideoSourceError(readError, source.backgroundReadError())?.problem).toBe('unreadable');
      expect((source.backgroundReadError() as Error | null)?.name).toBe('NotFoundError');
      expect(unhandled).toEqual([]);
    });
  });
});

describe('hasAviSignature', () => {
  function riffFile(formType: string): File {
    const headerBytes = new TextEncoder().encode(`RIFF\x00\x00\x00\x00${formType}`);
    const bodyBytes = new TextEncoder().encode('movie-data');

    return new File([headerBytes, bodyBytes], `clip.${formType.trim().toLowerCase()}`, { type: 'video/x-msvideo' });
  }

  it('recognises an AVI container', async () => {
    expect(await hasAviSignature(riffFile('AVI '))).toBe(true);
  });

  it('does not recognise a WAVE container or a PNG image', async () => {
    expect(await hasAviSignature(riffFile('WAVE'))).toBe(false);
    expect(await hasAviSignature(await buildPngFile())).toBe(false);
  });
});

describe('toVideoSourceError', () => {
  it('maps an unrecognised format to not_video', () => {
    expect(toVideoSourceError(new UnsupportedInputFormatError())?.problem).toBe('not_video');
  });

  it.each(['NotFoundError', 'NotReadableError'])('maps a %s DOMException to unreadable', (name) => {
    expect(toVideoSourceError(new DOMException('gone', name))?.problem).toBe('unreadable');
  });

  it('maps an unrelated failure to unreadable when the file failed in the background', () => {
    const backgroundError = new DOMException('gone', 'NotFoundError');

    expect(toVideoSourceError(new Error('decoder stalled'), backgroundError)?.problem).toBe('unreadable');
  });

  it('returns null when the file is not at fault', () => {
    expect(toVideoSourceError(new Error('PUT p1080/seg-00001.ts → 500'))).toBeNull();
  });

  it('returns an existing VideoSourceError unchanged', () => {
    const error = new VideoSourceError('below_1080');

    expect(toVideoSourceError(error)).toBe(error);
  });
});

describe('resolveVideoSourceError', () => {
  it('blames a file that can no longer be read for a bare TypeError', async () => {
    const video = await buildVideoFile({ width: 1280, height: 720 });
    const { file } = makeVanishingFile(video, 0, CHROME_CHANGED_FILE_ERRORS);

    const error = await resolveVideoSourceError(new TypeError('network error'), file);

    expect(error?.problem).toBe('unreadable');
  });

  it('returns null when the file still reads', async () => {
    const file = await buildVideoFile({ width: 1280, height: 720 });

    expect(await resolveVideoSourceError(new TypeError('Failed to fetch'), file)).toBeNull();
  });

  it('keeps the classification of an error it already recognises', async () => {
    const { file } = makeVanishingFile(await buildVideoFile({ width: 1280, height: 720 }), 0);

    const error = await resolveVideoSourceError(new UnsupportedInputFormatError(), file);

    expect(error?.problem).toBe('not_video');
  });
});

describe('fileBecameUnreadable', () => {
  it('is false for a readable file and true once reads fail', async () => {
    const vanishing = makeVanishingFile(await buildVideoFile({ width: 1280, height: 720 }));

    expect(await fileBecameUnreadable(vanishing.file)).toBe(false);
    vanishing.vanishAfter(0);
    expect(await fileBecameUnreadable(vanishing.file)).toBe(true);
  });
});
