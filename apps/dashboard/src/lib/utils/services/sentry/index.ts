import * as Sentry from '@sentry/sveltekit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/public';
import type { VideoPlaybackError } from '@cio/ui/custom/media-player';
import { toVideoPlaybackSentryEvent } from './video-playback';

const isEnabled = () => Boolean(env.PUBLIC_SENTRY_DSN?.trim()) && !dev && env.PUBLIC_IS_SELFHOSTED !== 'true';

export type SentryUser = {
  id: string;
  email?: string | null;
  username?: string | null;
  fullname?: string | null;
};

export const setSentryUser = (user: SentryUser): void => {
  if (!isEnabled()) return;

  Sentry.setUser({
    id: user.id,
    ...(user.email && { email: user.email }),
    ...(user.username && { username: user.username }),
    ...(user.fullname && { fullname: user.fullname })
  });
};

export const clearSentryUser = (): void => {
  if (!isEnabled()) return;

  Sentry.setUser(null);
};

/**
 * Sends one grouped playback failure to Sentry, without breadcrumbs because those hold the media URLs the page requested.
 */
export const reportVideoPlaybackError = (error: VideoPlaybackError): void => {
  if (!isEnabled()) return;

  const event = toVideoPlaybackSentryEvent(error);

  Sentry.withScope((scope) => {
    scope.addEventProcessor((sentryEvent) => ({ ...sentryEvent, breadcrumbs: undefined }));
    scope.setLevel('error');
    scope.setTags(event.tags);
    scope.setContext('video_playback', event.context);
    scope.setFingerprint(event.fingerprint);
    Sentry.captureMessage(event.message);
  });
};
