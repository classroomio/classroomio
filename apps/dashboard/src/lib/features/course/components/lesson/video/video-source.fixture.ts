import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat
} from 'mediabunny';

const FIXTURE_FPS = 10;

/** Builds a fast-start MP4 of placeholder VP9 packets: real container metadata, no decodable frames. */
export async function buildVideoFile(options: {
  width: number;
  height: number;
  seconds?: number;
  packetBytes?: number;
}): Promise<File> {
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new EncodedVideoPacketSource('vp9');
  output.addVideoTrack(source);
  await output.start();

  const packetCount = (options.seconds ?? 4) * FIXTURE_FPS;
  for (let index = 0; index < packetCount; index += 1) {
    const packet = new EncodedPacket(
      new Uint8Array(options.packetBytes ?? 2000).fill(index % 255),
      index % FIXTURE_FPS === 0 ? 'key' : 'delta',
      index / FIXTURE_FPS,
      1 / FIXTURE_FPS
    );
    const meta =
      index === 0
        ? { decoderConfig: { codec: 'vp09.00.10.08', codedWidth: options.width, codedHeight: options.height } }
        : undefined;
    await source.add(packet, meta);
  }

  await output.finalize();

  return new File([output.target.buffer!], 'lecture.mp4', { type: 'video/mp4' });
}

/** Builds a WebM file with a single Opus track and no video. */
export async function buildAudioOnlyFile(): Promise<File> {
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const source = new EncodedAudioPacketSource('opus');
  output.addAudioTrack(source);
  await output.start();

  for (let index = 0; index < 20; index += 1) {
    const packet = new EncodedPacket(new Uint8Array(200), 'key', index / FIXTURE_FPS, 1 / FIXTURE_FPS);
    const meta = index === 0 ? { decoderConfig: { codec: 'opus', numberOfChannels: 2, sampleRate: 48000 } } : undefined;
    await source.add(packet, meta);
  }

  await output.finalize();

  return new File([output.target.buffer!], 'podcast.webm', { type: 'audio/webm' });
}

export function buildPngFile(): File {
  const pngSignatureAndHeader = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
  ]);

  return new File([pngSignatureAndHeader], 'slide.png', { type: 'image/png' });
}

function notFoundError(): DOMException {
  return new DOMException(
    'A requested file or directory could not be found at the time an operation was processed.',
    'NotFoundError'
  );
}

export interface VanishingFileErrors {
  stream: () => Error;
  read: () => Error;
}

/** A browser that names the failure on both read paths, as in the `NotFoundError` reports. */
export const NOT_FOUND_READ_ERRORS: VanishingFileErrors = { stream: notFoundError, read: notFoundError };

/** Chrome, after the file changed on disk: `arrayBuffer()` names it, `stream()` fails with a bare TypeError. */
export const CHROME_CHANGED_FILE_ERRORS: VanishingFileErrors = {
  stream: () => new TypeError('network error'),
  read: () =>
    new DOMException(
      'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.',
      'NotReadableError'
    )
};

const FILE_STREAM_CHUNK_BYTES = 64 * 1024;

function streamUntilLimit(
  inner: Blob,
  offset: number,
  readableLimit: () => number,
  streamError: () => Error
): ReadableStream<Uint8Array<ArrayBuffer>> {
  const reader = inner.stream().getReader();
  let position = offset;
  let buffered: Uint8Array<ArrayBuffer> = new Uint8Array(0);

  return new ReadableStream({
    async pull(controller) {
      if (position >= readableLimit()) {
        controller.error(streamError());
        return;
      }

      if (buffered.byteLength === 0) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }

        buffered = value;
      }

      const chunk = buffered.subarray(0, FILE_STREAM_CHUNK_BYTES);
      buffered = buffered.subarray(chunk.byteLength);
      position += chunk.byteLength;
      controller.enqueue(chunk);
    }
  });
}

class VanishingSlice extends Blob {
  constructor(
    private readonly inner: Blob,
    private readonly offset: number,
    private readonly readableLimit: () => number,
    private readonly errors: VanishingFileErrors
  ) {
    super();
  }

  stream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    return streamUntilLimit(this.inner, this.offset, this.readableLimit, this.errors.stream);
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    if (this.offset + this.inner.size > this.readableLimit()) throw this.errors.read();

    return this.inner.arrayBuffer();
  }
}

/**
 * Wraps `file` so that bytes past a limit fail to read with `errors`, as when a picked file is moved, deleted,
 * changed or evicted from cloud storage. The file starts with `readableBytes`; `vanishAfter(bytes)` moves the
 * limit, which also fails reads already in progress.
 */
export function makeVanishingFile(
  file: File,
  readableBytes = Number.POSITIVE_INFINITY,
  errors: VanishingFileErrors = NOT_FOUND_READ_ERRORS
): { file: File; vanishAfter: (bytes: number) => void } {
  let readableLimit = readableBytes;
  const vanishingFile = Object.assign(new File([file], file.name, { type: file.type }), {
    slice(start = 0, end = file.size): Blob {
      return new VanishingSlice(file.slice(start, end), start, () => readableLimit, errors);
    }
  });

  return {
    file: vanishingFile,
    vanishAfter: (bytes) => {
      readableLimit = bytes;
    }
  };
}
