import type { VideoPlaybackError } from './types';

type VideoPlaybackErrorReporter = (error: VideoPlaybackError) => void;

// Vite dev serves this module under two URLs (the `@cio/ui` alias adds `?v=`, relative imports don't), so the reporter is kept on globalThis to reach every copy.
const REPORTER_KEY = Symbol.for('cio.media-player.playback-error-reporter');

type ReporterHost = typeof globalThis & { [REPORTER_KEY]?: VideoPlaybackErrorReporter | null };

/**
 * Registers the app-wide handler every media player calls when playback fails. Pass null to remove it.
 */
export function setVideoPlaybackErrorReporter(nextReporter: VideoPlaybackErrorReporter | null): void {
  (globalThis as ReporterHost)[REPORTER_KEY] = nextReporter;
}

/**
 * Hands a playback failure to the registered reporter. A reporter that throws never breaks playback UI.
 */
export function reportVideoPlaybackError(error: VideoPlaybackError): void {
  const reporter = (globalThis as ReporterHost)[REPORTER_KEY];
  if (!reporter) return;

  try {
    reporter(error);
  } catch (reporterError) {
    console.warn('Video playback error reporter failed', reporterError);
  }
}
