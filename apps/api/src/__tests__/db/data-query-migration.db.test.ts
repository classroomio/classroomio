import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';

import { assertSuperuserTestDatabase, rejectionOf } from './data-query-helpers';

/**
 * The Data Query roles are server-wide, so they may exist before the migration runs: created by hand, by another
 * database on the server, or by an earlier install. These tests replay the migration over the migrated test database
 * after giving `cio_query` or `cio_query_owner` something it must not have. Each runs in a transaction that is always
 * rolled back, so no role change outlives the test.
 */

const MIGRATIONS_DIR = join(__dirname, '../../../../../packages/db/src/migrations');

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

class RolledBack extends Error {}

function migrationStatements(): string[] {
  const file = readdirSync(MIGRATIONS_DIR).find((name) => name.endsWith('_data_query.sql'));
  if (!file) throw new Error('The data query migration is missing');

  return readFileSync(join(MIGRATIONS_DIR, file), 'utf8')
    .split('--> statement-breakpoint')
    .filter((statement) => statement.trim() !== '');
}

async function runMigration(tx: Transaction): Promise<void> {
  for (const statement of migrationStatements()) {
    await tx.execute(sql.raw(statement));
  }
}

/** Runs `work`, then rolls back. Returns what `work` threw, or undefined if it finished. */
async function inRolledBackTransaction(work: (tx: Transaction) => Promise<void>): Promise<unknown> {
  const error = await rejectionOf(
    db.transaction(async (tx) => {
      await work(tx);
      throw new RolledBack();
    })
  );

  return error instanceof RolledBack ? undefined : error;
}

function postgresError(error: unknown): { code?: string; message: string } {
  let current: unknown = error;

  while (current instanceof Error) {
    if (typeof (current as Error & { code?: unknown }).code === 'string') return current as Error & { code: string };
    current = current.cause;
  }

  throw new Error(`Expected a Postgres error, got: ${String(error)}`);
}

/** Every object in this database that either role has a privilege on, owns, or is named in. */
async function roleDependencies(tx: Transaction | typeof db = db): Promise<string[]> {
  const result = await tx.execute(sql`
    SELECT format('%s %s %s %s', d.refobjid::regrole, d.deptype, o.type, o.identity) AS dependency
    FROM pg_shdepend d
    CROSS JOIN LATERAL pg_identify_object(d.classid, d.objid, d.objsubid) o
    WHERE d.refclassid = 'pg_authid'::regclass
      AND d.refobjid IN ('cio_query'::regrole, 'cio_query_owner'::regrole)
      AND (
        d.dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
        OR (d.classid = 'pg_database'::regclass AND d.objid = (SELECT oid FROM pg_database WHERE datname = current_database()))
      )
    ORDER BY 1
  `);

  return Array.from(result).map((row) => String((row as { dependency: string }).dependency));
}

async function privilege(tx: Transaction, check: ReturnType<typeof sql>): Promise<boolean> {
  const [row] = Array.from(await tx.execute(sql`SELECT ${check} AS allowed`));
  return (row as { allowed: boolean }).allowed;
}

describe('data query migration with roles that already exist (database)', () => {
  let migratedDependencies: string[];

  beforeAll(async () => {
    await assertSuperuserTestDatabase();
    migratedDependencies = await roleDependencies();
  });

  it('runs again and leaves the same privileges', async () => {
    let afterRerun: string[] = [];

    const error = await inRolledBackTransaction(async (tx) => {
      await runMigration(tx);
      afterRerun = await roleDependencies(tx);
    });

    expect(error).toBeUndefined();
    expect(afterRerun).toEqual(migratedDependencies);
  });

  it.each(['SUPERUSER', 'LOGIN', 'BYPASSRLS', 'CREATEROLE', 'CREATEDB', 'REPLICATION'])(
    'fails when cio_query already exists with %s',
    async (attribute) => {
      const error = await inRolledBackTransaction(async (tx) => {
        await tx.execute(sql.raw(`ALTER ROLE cio_query ${attribute}`));
        await runMigration(tx);
      });

      expect(postgresError(error).code).toBe('P0001');
      expect(postgresError(error).message).toBe(
        `The database role cio_query has ${attribute}. Data Query needs it NOLOGIN with no other attributes.`
      );
    }
  );

  it('fails when cio_query_owner already exists with an attribute', async () => {
    const error = await inRolledBackTransaction(async (tx) => {
      await tx.execute(sql`ALTER ROLE cio_query_owner BYPASSRLS`);
      await runMigration(tx);
    });

    expect(postgresError(error).message).toBe(
      'The database role cio_query_owner has BYPASSRLS. Data Query needs it NOLOGIN with no other attributes.'
    );
  });

  it('fails when cio_query is a member of another role', async () => {
    const error = await inRolledBackTransaction(async (tx) => {
      await tx.execute(sql`GRANT pg_read_all_data TO cio_query`);
      await runMigration(tx);
    });

    expect(postgresError(error).message).toBe(
      'The database role cio_query is a member of pg_read_all_data, so it would inherit their privileges.'
    );
  });

  it('removes every privilege the roles already held, then grants only what Data Query needs', async () => {
    let afterMigration: string[] = [];
    let kept: Record<string, boolean> = {};

    const error = await inRolledBackTransaction(async (tx) => {
      await tx.execute(sql.raw(`GRANT CREATE ON DATABASE "${await currentDatabase(tx)}" TO cio_query`));
      await tx.execute(sql`GRANT USAGE, CREATE ON SCHEMA public TO cio_query`);
      await tx.execute(sql`GRANT SELECT ON public.oauth_access_token TO cio_query`);
      await tx.execute(sql`CREATE SEQUENCE public.data_query_probe_seq`);
      await tx.execute(sql`GRANT USAGE ON SEQUENCE public.data_query_probe_seq TO cio_query`);
      await tx.execute(sql`CREATE FUNCTION public.data_query_probe() RETURNS int LANGUAGE sql AS 'SELECT 1'`);
      await tx.execute(sql`GRANT EXECUTE ON FUNCTION public.data_query_probe() TO cio_query`);
      await tx.execute(sql`GRANT SELECT ON query_api.courses TO cio_query_owner`);
      await tx.execute(sql`GRANT INSERT, UPDATE ON public.course TO cio_query_owner`);
      await tx.execute(sql`GRANT SELECT (username, metadata) ON public.profile TO cio_query_owner`);
      await tx.execute(sql`GRANT SELECT ON public.oauth_refresh_token TO cio_query_owner`);

      await runMigration(tx);

      afterMigration = await roleDependencies(tx);
      kept = {
        courseInsert: await privilege(tx, sql`has_table_privilege('cio_query_owner', 'public.course', 'INSERT')`),
        courseUpdate: await privilege(tx, sql`has_table_privilege('cio_query_owner', 'public.course', 'UPDATE')`),
        profileUsername: await privilege(
          tx,
          sql`has_column_privilege('cio_query_owner', 'public.profile', 'username', 'SELECT')`
        ),
        profileEmail: await privilege(
          tx,
          sql`has_column_privilege('cio_query_owner', 'public.profile', 'email', 'SELECT')`
        ),
        queryCourses: await privilege(tx, sql`has_table_privilege('cio_query', 'query_api.courses', 'SELECT')`)
      };
    });

    expect(error).toBeUndefined();
    expect(afterMigration).toEqual(migratedDependencies);
    expect(kept).toEqual({
      courseInsert: false,
      courseUpdate: false,
      profileUsername: false,
      profileEmail: true,
      queryCourses: true
    });
  });

  it('fails when a role owns an object in the database', async () => {
    const error = await inRolledBackTransaction(async (tx) => {
      await tx.execute(sql`CREATE TABLE public.data_query_probe (id int)`);
      await tx.execute(sql`ALTER TABLE public.data_query_probe OWNER TO cio_query`);
      await runMigration(tx);
    });

    expect(postgresError(error).message).toBe(
      'The Data Query roles hold privileges the migration could not remove: cio_query owns table public.data_query_probe.'
    );
  });

  it('fails when default privileges would grant a role future tables', async () => {
    const error = await inRolledBackTransaction(async (tx) => {
      await tx.execute(sql`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO cio_query`);
      await runMigration(tx);
    });

    expect(postgresError(error).message).toMatch(
      /^The Data Query roles hold privileges the migration could not remove: cio_query has privileges on default acl .+ in schema public on tables\.$/
    );
  });

  it('fails when a privilege was granted by a user the migration cannot revoke for', async () => {
    const error = await inRolledBackTransaction(async (tx) => {
      await tx.execute(sql`CREATE ROLE data_query_probe_grantor NOLOGIN`);
      await tx.execute(sql`GRANT SELECT ON public.oauth_access_token TO data_query_probe_grantor WITH GRANT OPTION`);
      await tx.execute(sql`SET LOCAL ROLE data_query_probe_grantor`);
      await tx.execute(sql`GRANT SELECT ON public.oauth_access_token TO cio_query`);
      await tx.execute(sql`RESET ROLE`);
      await runMigration(tx);
    });

    expect(postgresError(error).message).toBe(
      'The Data Query roles hold privileges the migration could not remove: cio_query has privileges on table public.oauth_access_token.'
    );
  });
});

async function currentDatabase(tx: Transaction): Promise<string> {
  const [row] = Array.from(await tx.execute(sql`SELECT current_database() AS name`));
  return (row as { name: string }).name;
}
