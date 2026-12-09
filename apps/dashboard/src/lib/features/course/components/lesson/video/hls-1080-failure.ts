import { HlsEncoderError } from './hls-upload-put';
import type { Hls1080Status } from './video-card-utils';
import { VIDEO_SOURCE_PROBLEM_MESSAGE_KEYS, VideoSourceError } from './video-source';

/** Translation key for the snackbar shown when generating the 1080p rendition fails. */
export function getHls1080FailureMessageKey(error: unknown): string {
  if (error instanceof VideoSourceError) return VIDEO_SOURCE_PROBLEM_MESSAGE_KEYS[error.problem];
  if (error instanceof HlsEncoderError && error.code === 'webcodecs_unsupported') {
    return 'hls_upload.error.webcodecs_unsupported';
  }

  return 'snackbar.lesson_video.generate_1080_failed';
}

/**
 * The 1080p status to store after a failed run, or null to leave the stored status alone.
 * A run whose file was never accepted changed nothing, and a file problem restores the status from before the run.
 */
export function getHls1080StatusAfterFailure(
  error: unknown,
  run: { sourceAccepted: boolean; statusBeforeRun: Hls1080Status | undefined }
): Hls1080Status | null {
  if (!run.sourceAccepted) return null;
  if (error instanceof VideoSourceError) return run.statusBeforeRun ?? 'none';

  return 'failed';
}
