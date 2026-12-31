import * as Sentry from '@sentry/node';

const dsn = process.env.SENTRY_DSN?.trim();
const isProd = process.env.NODE_ENV === 'production';
const isSelfHosted = process.env.PUBLIC_IS_SELFHOSTED === 'true';

if (dsn && isProd && !isSelfHosted) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || 'production',
    tracesSampleRate: 0,
    sendDefaultPii: false,
    // Sentry's default uncaught-exception integration exits the process; bootstrap.ts logs and keeps workers running.
    integrations(integrations) {
      return integrations.filter(
        (integration) => integration.name !== 'OnUncaughtException' && integration.name !== 'OnUnhandledRejection'
      );
    }
  });
}
