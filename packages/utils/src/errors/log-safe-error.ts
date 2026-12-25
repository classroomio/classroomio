import { getPostgresError } from './postgres-error';

export type LogSafeError = {
  name: string;
  message: string;
  code?: string;
  statusCode?: number;
  postgresCode?: string;
  constraint?: string;
  table?: string;
  stackFrames?: string;
  cause?: LogSafeError;
};

const QUERY_PARAMS_SUFFIX = /\nparams:[\s\S]*$/;
const MAX_CAUSE_DEPTH = 3;

function readStackFrames(error: Error): string | undefined {
  const frames = error.stack
    ?.split('\n')
    .filter((line) => /^\s+at /.test(line))
    .join('\n');

  return frames || undefined;
}

function readString(error: object, key: string): string | undefined {
  const value = (error as Record<string, unknown>)[key];

  return typeof value === 'string' ? value : undefined;
}

function readNumber(error: object, key: string): number | undefined {
  const value = (error as Record<string, unknown>)[key];

  return typeof value === 'number' ? value : undefined;
}

function describe(error: unknown, depth: number): LogSafeError {
  if (typeof error === 'string') {
    return { name: 'StringError', message: error.replace(QUERY_PARAMS_SUFFIX, '') };
  }

  if (!(error instanceof Error)) {
    return { name: 'UnknownError', message: typeof error };
  }

  const postgres = getPostgresError(error);
  const cause = (error as { cause?: unknown }).cause;
  const safeCause = cause !== undefined && depth < MAX_CAUSE_DEPTH ? describe(cause, depth + 1) : undefined;

  return {
    name: error.name,
    message: error.message.replace(QUERY_PARAMS_SUFFIX, ''),
    code: readString(error, 'code'),
    statusCode: readNumber(error, 'statusCode'),
    postgresCode: postgres?.code,
    constraint: postgres?.constraint,
    table: postgres?.table,
    stackFrames: readStackFrames(error),
    cause: safeCause
  };
}

/**
 * Describes an error for logging without its query parameters. A failed Drizzle query carries every bound value
 * in its message, `params` and stack, and Postgres puts the offending key values in `detail`, so a billing
 * failure would otherwise write customer emails and Polar payloads to the logs. Only the name, message
 * (minus params), codes, constraint, table and stack frames are kept.
 */
export function toLogSafeError(error: unknown): LogSafeError {
  return describe(error, 0);
}
