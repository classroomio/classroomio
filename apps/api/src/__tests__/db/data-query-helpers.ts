import { sql } from 'drizzle-orm';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

/**
 * The lookup rows the fixtures reference, as the seed writes them. A freshly migrated database (CI) has none, and
 * test files run in no fixed order, so each file that needs them inserts them.
 */
export async function insertLookupRows() {
  await db
    .insert(schema.role)
    .values([
      { id: 1, type: 'ADMIN' },
      { id: 2, type: 'TUTOR' },
      { id: 3, type: 'STUDENT' }
    ])
    .onConflictDoNothing();
  await db
    .insert(schema.submissionstatus)
    .values([
      { id: 1, label: 'Submitted' },
      { id: 2, label: 'In Progress' },
      { id: 3, label: 'Graded' }
    ])
    .onConflictDoNothing();
}

export type ViewColumnDependency = { view: string; schema: string; table: string; column: string };

async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  return Array.from(await db.execute(query)) as T[];
}

/** Every base-table or view column each `query_api` view reads, from the view's recorded dependencies. */
export function viewColumnDependencies(): Promise<ViewColumnDependency[]> {
  return rows<ViewColumnDependency>(sql`
    SELECT DISTINCT v.relname AS "view", rn.nspname AS "schema", rc.relname AS "table", a.attname AS "column"
    FROM pg_class v
    JOIN pg_namespace vn ON vn.oid = v.relnamespace
    JOIN pg_rewrite r ON r.ev_class = v.oid
    JOIN pg_depend d ON d.objid = r.oid AND d.classid = 'pg_rewrite'::regclass AND d.refclassid = 'pg_class'::regclass
    JOIN pg_class rc ON rc.oid = d.refobjid
    JOIN pg_namespace rn ON rn.oid = rc.relnamespace
    JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
    WHERE vn.nspname = 'query_api' AND v.relkind = 'v' AND d.refobjid <> v.oid
  `);
}

/** Postgres error code anywhere in the error's cause chain. */
export function postgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;

  while (current instanceof Error) {
    const code = (current as Error & { code?: unknown }).code;
    if (typeof code === 'string') return code;

    current = current.cause;
  }

  return undefined;
}

export async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  throw new Error('Expected the promise to reject');
}

/** A seeded pseudo-random generator, so a failing generated query can be replayed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
