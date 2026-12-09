import type { VideoPlaybackError } from '@cio/ui/custom/media-player';

export type VideoPlaybackSentryEvent = {
  message: string;
  tags: Record<string, string>;
  fingerprint: string[];
  context: Record<string, unknown>;
};

/**
 * Shapes a playback failure into one Sentry message grouped by source type and cause.
 */
export function toVideoPlaybackSentryEvent(error: VideoPlaybackError): VideoPlaybackSentryEvent {
  const reason = error.hlsErrorDetails ?? error.mediaErrorName;
  const extensionLabel = error.fileExtension ? `.${error.fileExtension}` : 'no file extension';

  return {
    message: `Video playback failed: ${reason} (${error.sourceType}, ${extensionLabel})`,
    tags: {
      'video.source_type': error.sourceType,
      'video.error': reason,
      'video.hls': String(error.hls)
    },
    fingerprint: ['video-playback-error', error.sourceType, reason],
    context: { ...error }
  };
}
