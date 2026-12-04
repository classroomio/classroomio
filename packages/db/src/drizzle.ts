import 'dotenv/config';

import { SQL, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';

// import * as schema from './schema';

const pgbouncerUrl = process.env.PGBOUNCER_DATABASE_URL?.trim() || undefined;
const connectionString = pgbouncerUrl ?? process.env.DATABASE_URL ?? process.env.PRIVATE_DATABASE_URL ?? '';

type DatabaseClient = ReturnType<typeof drizzle>;

const globalDatabase = globalThis as typeof globalThis & {
  __cioDatabaseClient?: Sql;
  __cioDb?: DatabaseClient;
  __cioLockDatabaseClient?: Sql;
  __cioLockDb?: DatabaseClient;
};

function createDatabaseClient(max: number) {
  return postgres(connectionString, {
    max,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
    // PgBouncer transaction pooling cannot keep named prepared statements on a backend.
    prepare: !pgbouncerUrl
  });
}

const databaseClient =
  globalDatabase.__cioDatabaseClient ??
  createDatabaseClient(Number.parseInt(process.env.DATABASE_POOL_MAX ?? '10', 10) || 5);

if (process.env.NODE_ENV !== 'production') {
  globalDatabase.__cioDatabaseClient = databaseClient;
}

export const db = globalDatabase.__cioDb ?? drizzle(databaseClient);

if (process.env.NODE_ENV !== 'production') {
  globalDatabase.__cioDb = db;
}

/**
 * Advisory-lock transactions run on their own single-connection pool, because each holds its connection for the whole
 * lock transaction while the work under the lock queries through `db`. Sharing one pool would let lock holders take
 * every connection, leaving the work waiting on a connection its own lock never frees.
 */
const lockDatabaseClient = globalDatabase.__cioLockDatabaseClient ?? createDatabaseClient(1);

if (process.env.NODE_ENV !== 'production') {
  globalDatabase.__cioLockDatabaseClient = lockDatabaseClient;
}

export const lockDb = globalDatabase.__cioLockDb ?? drizzle(lockDatabaseClient);

if (process.env.NODE_ENV !== 'production') {
  globalDatabase.__cioLockDb = lockDb;
}

export type DbClient = typeof db;
export type TxClient = Parameters<typeof db.transaction>[0] extends (tx: infer T) => any ? T : never;
export type DbOrTxClient = DbClient | TxClient;

export * from 'drizzle-orm';
export * from './schema';

/**
 * Creates a SQL expression that returns the length of a JSON array column
 *
 * @param column The column containing the JSON array
 * @returns A SQL expression that can be used in where clauses
 */
function jsonArrayLength(column: any) {
  // Create a SQL expression using Drizzle's sql template literal
  const sqlExpression = sql`jsonb_array_length(${column})`;

  // Return an object with utility methods for comparison operations
  return {
    // Check if array length equals a specific value
    equals: (length: number): SQL<unknown> => {
      return sql`${sqlExpression} = ${length}`;
    },
    // Check if array length is greater than a specific value
    gt: (length: number): SQL<unknown> => {
      return sql`${sqlExpression} > ${length}`;
    },
    // Check if array length is less than a specific value
    lt: (length: number): SQL<unknown> => {
      return sql`${sqlExpression} < ${length}`;
    },
    // Check if array length is greater than or equal to a specific value
    gte: (length: number): SQL<unknown> => {
      return sql`${sqlExpression} >= ${length}`;
    },
    // Check if array length is less than or equal to a specific value
    lte: (length: number): SQL<unknown> => {
      return sql`${sqlExpression} <= ${length}`;
    }
  };
}

const explainAnalyze = async (d: typeof db, query: any) => {
  console.log(query.sql);
  const debugResult = await d.execute(sql`EXPLAIN ANALYZE ${query}`);
  console.debug(debugResult);
  return query;
};

export { explainAnalyze, jsonArrayLength };
