import type { Context } from 'hono';

import { ErrorCodes } from '@api/utils/errors';

/** Answers 400 VALIDATION_ERROR naming the id that is malformed, e.g. "Invalid course ID". */
export const invalidIdResponse = (c: Context, label: string) =>
  c.json({ success: false, error: `Invalid ${label} ID`, code: ErrorCodes.VALIDATION_ERROR }, 400);

/** zValidator hook for a `courseId`-only param schema: answers 400 "Invalid course ID" on failure, otherwise lets the request through. */
export const invalidCourseIdHook = (result: { success: boolean }, c: Context) =>
  result.success ? undefined : invalidIdResponse(c, 'course');

type ParamValidationResult = {
  success: boolean;
  error?: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey> }> };
};

/**
 * zValidator hook for param schemas: answers 400 "Invalid <name> ID" for the first failing `<name>Id` param.
 */
export const invalidIdParamHook = (result: ParamValidationResult, c: Context) => {
  if (result.success) return undefined;

  const failingKey = String(result.error?.issues[0]?.path[0] ?? '');
  const label = failingKey.endsWith('Id') ? failingKey.slice(0, -2) : 'request';

  return invalidIdResponse(c, label);
};
