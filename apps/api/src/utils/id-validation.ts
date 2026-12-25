import type { Context } from 'hono';

import { ErrorCodes } from '@api/utils/errors';

/** Answers 400 VALIDATION_ERROR naming the id that is malformed, e.g. "Invalid course ID". */
export const invalidIdResponse = (c: Context, label: string) =>
  c.json({ success: false, error: `Invalid ${label} ID`, code: ErrorCodes.VALIDATION_ERROR }, 400);

/** zValidator hook for a `courseId`-only param schema: answers 400 "Invalid course ID" on failure, otherwise lets the request through. */
export const invalidCourseIdHook = (result: { success: boolean }, c: Context) =>
  result.success ? undefined : invalidIdResponse(c, 'course');

/** zValidator hook for an `orgId`-only param schema: answers 400 "Invalid organization ID" on failure. */
export const invalidOrganizationIdHook = (result: { success: boolean }, c: Context) =>
  result.success ? undefined : invalidIdResponse(c, 'organization');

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

  if (!failingKey.endsWith('Id')) {
    return c.json({ success: false, error: 'Invalid path parameter', code: ErrorCodes.VALIDATION_ERROR }, 400);
  }

  return invalidIdResponse(c, failingKey.slice(0, -2));
};
