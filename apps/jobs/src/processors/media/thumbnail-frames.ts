import { remoteMediaInputArgs } from '../../utils/ffmpeg';

/** Slot order used for ranking; middle is preferred, then start, then end. */
export const SLOT_ORDER = ['middle', 'start', 'end'] as const;
export type Slot = (typeof SLOT_ORDER)[number];

const SLOT_POSITION: Record<Slot, number> = { start: 0.3, middle: 0.5, end: 0.7 };
/** Share of the duration a slot moves, back then forward, when its frame is black. */
const BLACK_FRAME_SHIFT = 0.05;
const SCALE_FILTER = "scale='min(1280,iw)':-2";

/** mjpeg `-q:v` values: 2 is the best and largest, 31 the worst and smallest. */
export const BEST_QSCALE = 2;
export const SMALLER_QSCALES = [5, 9, 15] as const;

/**
 * `keyframe` decodes only the keyframe at or before the requested time, so ffmpeg reads the container index
 * and that one frame. `exact` decodes forward from that keyframe to the requested time, for streams whose
 * keyframes are not flagged.
 */
export type FrameMode = 'keyframe' | 'exact';

export interface FrameRequest {
  url: string;
  /** Seconds into the input; null takes its first frame. */
  atSeconds: number | null;
  outputPath: string;
}

function clampToDuration(seconds: number, durationSeconds: number): number {
  const upper = Math.max(0, durationSeconds - 0.1);
  if (upper <= 0) return 0;

  return Math.min(Math.max(seconds, 0), upper);
}

/** The times to try for a slot, best first, clamped inside the video and without repeats. */
export function slotCandidateTimes(slot: Slot, durationSeconds: number): number[] {
  const target = durationSeconds * SLOT_POSITION[slot];
  const shift = durationSeconds * BLACK_FRAME_SHIFT;
  const times = [target, target - shift, target + shift].map((seconds) => clampToDuration(seconds, durationSeconds));

  return [...new Set(times)];
}

/** ffmpeg argv that writes one frame of a remote input as a JPEG of at most 1280px wide. */
export function frameExtractArgs(request: FrameRequest, mode: FrameMode): string[] {
  const decodeArgs = mode === 'keyframe' ? ['-skip_frame', 'nokey'] : [];
  const seekPrecision = mode === 'keyframe' ? ['-noaccurate_seek'] : [];
  const seekArgs = request.atSeconds === null ? [] : [...seekPrecision, '-ss', request.atSeconds.toFixed(3)];

  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    ...remoteMediaInputArgs(request.url),
    ...decodeArgs,
    ...seekArgs,
    '-i',
    request.url,
    '-an',
    '-sn',
    '-dn',
    '-frames:v',
    '1',
    '-vf',
    SCALE_FILTER,
    '-q:v',
    String(BEST_QSCALE),
    request.outputPath
  ];
}

/** ffmpeg argv that re-encodes a local JPEG at a lower quality. */
export function jpegRequalityArgs(inputPath: string, outputPath: string, qscale: number): string[] {
  return ['-hide_banner', '-nostdin', '-y', '-i', inputPath, '-q:v', String(qscale), outputPath];
}
