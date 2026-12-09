import * as Sentry from '@sentry/sveltekit';
import type { ClientInit, HandleClientError } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/public';
import { handleErrorWithSentry } from '@sentry/sveltekit';
import { setVideoPlaybackErrorReporter } from '@cio/ui/custom/media-player/playback-error-reporter';
import { dropStaleBuildChunkErrors, watchChunkLoadFailures } from '$features/app/utils/stale-build';
import { getLoadErrorStatus } from '$lib/utils/functions/load-error-status';
import { reportVideoPlaybackError } from '$lib/utils/services/sentry';

const dsn = env.PUBLIC_SENTRY_DSN?.trim();
const isSelfHosted = env.PUBLIC_IS_SELFHOSTED === 'true';

if (dsn && !dev && !isSelfHosted) {
  Sentry.init({
    dsn,
    environment: env.PUBLIC_SENTRY_ENVIRONMENT?.trim() || 'production',
    tracesSampleRate: Number(env.PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0),
    replaysSessionSampleRate: Number(env.PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE ?? 0),
    replaysOnErrorSampleRate: Number(env.PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE ?? 1),
    integrations: [Sentry.replayIntegration()],
    beforeSend: dropStaleBuildChunkErrors
  });
}

setVideoPlaybackErrorReporter(reportVideoPlaybackError);

export const init: ClientInit = () => {
  watchChunkLoadFailures();
};

const sentryHandleError = handleErrorWithSentry<HandleClientError>();

export const handleError: HandleClientError = (input) => {
  const status = getLoadErrorStatus(input.error, input.status);

  return sentryHandleError({ ...input, status });
};
