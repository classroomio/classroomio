import * as Sentry from '@sentry/node';

import { log } from './logger';

/**
 * Logs `event` at error level with `alert: true` and reports it to Sentry when
 * `SENTRY_DSN` is set. Sentry groups every alert of one `event` into one issue.
 */
export function raiseAlert(event: string, fields: Record<string, unknown>): void {
  log.error(event, { alert: true, ...fields });
  Sentry.captureMessage(event, { level: 'error', fingerprint: [event], extra: fields });
}
