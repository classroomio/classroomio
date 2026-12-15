import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

export type DataQueryDb = ReturnType<typeof drizzle>;

export function createDataQueryDb(
  connectionString: string,
  options: { max?: number; prepare?: boolean } = {}
): DataQueryDb {
  return drizzle(
    postgres(connectionString, {
      max: options.max ?? 10,
      idle_timeout: 20,
      connect_timeout: 10,
      max_lifetime: 60 * 30,
      prepare: options.prepare ?? true
    })
  );
}

let sharedDb: DataQueryDb | undefined;

/** The pool data queries run on, kept apart from the main pool so they cannot exhaust it. Opened on first use. */
export function getDataQueryDb(): DataQueryDb {
  if (!sharedDb) {
    const pgbouncerUrl = process.env.PGBOUNCER_DATABASE_URL?.trim() || undefined;
    const connectionString = pgbouncerUrl ?? process.env.DATABASE_URL ?? process.env.PRIVATE_DATABASE_URL ?? '';
    sharedDb = createDataQueryDb(connectionString, { prepare: !pgbouncerUrl });
  }

  return sharedDb;
}
