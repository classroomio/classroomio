import * as Sentry from '@sentry/node';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import { ErrorCodes, handlePublicApiError, invalidInputResponse } from '@api/utils/errors';
import { isInvalidTextRepresentation, toLogSafeError } from '@cio/utils/errors';

/**
 * Global Hono `onError` handler. Client HTTP exceptions (4xx, e.g. a malformed JSON body) keep their
 * status and are not reported to Sentry. Postgres "invalid input syntax" (22P02, e.g. a malformed id that
 * reached a query) is the caller's mistake, so it is answered with a 400 and not reported either. Every
 * other error is reported and answered with a 500.
 */
export function handleAppError(err: Error, c: Context) {
  if (err instanceof HTTPException && err.status < 500) {
    return c.json(
      { success: false, error: err.message, code: ErrorCodes.VALIDATION_ERROR },
      err.status as ContentfulStatusCode
    );
  }

  if (isInvalidTextRepresentation(err)) {
    console.warn('Invalid input syntax:', toLogSafeError(err));

    return invalidInputResponse(c);
  }

  Sentry.captureException(err);
  console.error('Error:', err);

  if (c.req.path.startsWith('/public-api/v1/')) {
    return handlePublicApiError(c, err, 'Internal Server Error', ErrorCodes.INTERNAL_ERROR);
  }

  return c.json({ error: 'Internal Server Error' }, 500);
}
