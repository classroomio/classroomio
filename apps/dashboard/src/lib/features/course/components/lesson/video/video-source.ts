import {
  ALL_FORMATS,
  BlobSource,
  Input,
  UnsupportedInputFormatError,
  type InputAudioTrack,
  type InputVideoTrack
} from 'mediabunny';

export type VideoSourceProblem = 'empty' | 'not_video' | 'unreadable' | 'too_low_resolution' | 'below_1080';

/** A picked file that cannot be encoded because of the file itself, not the app or the network. */
export class VideoSourceError extends Error {
  constructor(
    public readonly problem: VideoSourceProblem,
    options?: { cause?: unknown }
  ) {
    super(`Video source rejected: ${problem}`, options);
    this.name = 'VideoSourceError';
  }
}

export const VIDEO_SOURCE_PROBLEM_MESSAGE_KEYS: Record<VideoSourceProblem, string> = {
  empty: 'hls_upload.source_error.empty',
  not_video: 'hls_upload.source_error.not_video',
  unreadable: 'hls_upload.source_error.unreadable',
  too_low_resolution: 'hls_upload.source_error.too_low_resolution',
  below_1080: 'hls_upload.source_error.below_1080'
};

const UNREADABLE_FILE_ERROR_NAMES = new Set(['NotFoundError', 'NotReadableError']);

/** True for the errors browsers raise when a picked file was moved, deleted or changed after it was picked. */
export function isUnreadableFileError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) return false;

  return UNREADABLE_FILE_ERROR_NAMES.has(String(error.name));
}

/**
 * Maps an error raised while reading a picked file to the file problem it shows.
 * `backgroundReadError` is a read failure no caller was waiting on. Returns null when the file is not at fault.
 */
export function toVideoSourceError(error: unknown, backgroundReadError?: unknown): VideoSourceError | null {
  if (error instanceof VideoSourceError) return error;
  if (error instanceof UnsupportedInputFormatError) return new VideoSourceError('not_video', { cause: error });
  if (isUnreadableFileError(error)) return new VideoSourceError('unreadable', { cause: error });
  if (isUnreadableFileError(backgroundReadError)) {
    return new VideoSourceError('unreadable', { cause: backgroundReadError });
  }

  return null;
}

/** Resolves true when `file` can no longer be read, as after it was moved, deleted or changed on disk. */
export async function fileBecameUnreadable(file: Blob): Promise<boolean> {
  try {
    await file.slice(0, 1).arrayBuffer();

    return false;
  } catch (error) {
    return isUnreadableFileError(error);
  }
}

/**
 * Like `toVideoSourceError`, but also blames the file when it can no longer be read. Chrome fails a stream read of
 * a changed or deleted file with a bare `TypeError: network error`, so the original error alone cannot tell.
 */
export async function resolveVideoSourceError(
  error: unknown,
  file: Blob,
  backgroundReadError?: unknown
): Promise<VideoSourceError | null> {
  const classified = toVideoSourceError(error, backgroundReadError);
  if (classified) return classified;

  const unreadable = await fileBecameUnreadable(file);

  return unreadable ? new VideoSourceError('unreadable', { cause: error }) : null;
}

/**
 * True when `file` starts with an AVI container signature. Mediabunny's format list has no AVI
 * reader, so the raw upload path checks this itself before accepting a file the probe rejected.
 */
export async function hasAviSignature(file: Blob): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const marker = (start: number, length: number) => String.fromCharCode(...header.slice(start, start + length));

  return header.length === 12 && marker(0, 4) === 'RIFF' && marker(8, 4) === 'AVI ';
}

export interface VideoSource {
  input: Input;
  durationSeconds: number;
  videoTrack: InputVideoTrack;
  audioTrack: InputAudioTrack | null;
  backgroundReadError: () => unknown;
  dispose: () => void;
}

/**
 * Opens a picked file for encoding. Throws `VideoSourceError` when the file is empty, unreadable or has no video.
 * The caller owns the returned source and must call `dispose()`.
 */
export async function openVideoSource(file: File): Promise<VideoSource> {
  if (file.size === 0) throw new VideoSourceError('empty');

  let backgroundReadError: unknown = null;
  const blobSource = new BlobSource(file, {
    handleUnhandledError: (error) => {
      backgroundReadError ??= error;
    }
  });
  const input = new Input({ source: blobSource, formats: ALL_FORMATS });

  try {
    const durationSeconds = await input.computeDuration();
    const videoTrack = await input.getPrimaryVideoTrack();
    const audioTrack = await input.getPrimaryAudioTrack();
    if (!videoTrack || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new VideoSourceError('not_video');
    }

    return {
      input,
      durationSeconds,
      videoTrack,
      audioTrack,
      backgroundReadError: () => backgroundReadError,
      dispose: () => input.dispose()
    };
  } catch (error) {
    input.dispose();
    const sourceError = await resolveVideoSourceError(error, file, backgroundReadError);
    throw sourceError ?? error;
  }
}
