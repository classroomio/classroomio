import { sql } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  createDataQueryDb,
  DATA_QUERY_ROLE_CHECK_TTL_MS,
  DataQueryError,
  findDataQueryRoleProblems,
  getDataQueryRoleProblems,
  runDataQuery
} from '@cio/db/queries/data-query';

import { assertSuperuserTestDatabase, rejectionOf } from './data-query-helpers';

/**
 * Before running data queries, the run layer checks that `cio_query` still has only what migration 0065 gave it.
 * Role changes run in rolled-back transactions, except where a separate pool must see them: those grant a privilege
 * in this database only, and revoke it afterwards.
 */

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

class RolledBack extends Error {}

async function problemsAfter(change: (tx: Transaction) => Promise<void>): Promise<string[]> {
  let problems: string[] = [];

  const error = await rejectionOf(
    db.transaction(async (tx) => {
      await change(tx);
      problems = await findDataQueryRoleProblems(tx);
      throw new RolledBack();
    })
  );
  if (!(error instanceof RolledBack)) throw error;

  return problems;
}

const LEAKED_GRANT = sql`GRANT SELECT ON public.oauth_access_token TO cio_query`;
const REVOKE_LEAKED_GRANT = sql`REVOKE SELECT ON public.oauth_access_token FROM cio_query`;

describe('data query role check (database)', () => {
  beforeAll(async () => {
    await assertSuperuserTestDatabase();
  });

  afterEach(async () => {
    await db.execute(REVOKE_LEAKED_GRANT);
    vi.restoreAllMocks();
  });

  it('finds nothing wrong with the role the migration made', async () => {
    expect(await findDataQueryRoleProblems(db)).toEqual([]);
  });

  it.each(['SUPERUSER', 'LOGIN', 'BYPASSRLS', 'CREATEROLE', 'CREATEDB', 'REPLICATION'])(
    'finds %s',
    async (attribute) => {
      expect(
        await problemsAfter(async (tx) => {
          await tx.execute(sql.raw(`ALTER ROLE cio_query ${attribute}`));
        })
      ).toEqual([`has ${attribute}`]);
    }
  );

  it('finds membership of another role', async () => {
    expect(
      await problemsAfter(async (tx) => {
        await tx.execute(sql`GRANT pg_read_all_data TO cio_query`);
      })
    ).toEqual(['is a member of pg_read_all_data']);
  });

  it('finds a privilege on a base table, on a base-table column, and on the public schema', async () => {
    const problems = await problemsAfter(async (tx) => {
      await tx.execute(LEAKED_GRANT);
      await tx.execute(sql`GRANT SELECT (username) ON public.profile TO cio_query`);
      await tx.execute(sql`GRANT USAGE ON SCHEMA public TO cio_query`);
    });

    expect(problems).toEqual([
      'has privileges on schema public',
      'has privileges on table column public.profile.username',
      'has privileges on table public.oauth_access_token'
    ]);
  });

  it('finds an object the role owns', async () => {
    const problems = await problemsAfter(async (tx) => {
      await tx.execute(sql`CREATE TABLE public.data_query_role_probe (id int)`);
      await tx.execute(sql`ALTER TABLE public.data_query_role_probe OWNER TO cio_query`);
    });

    expect(problems).toEqual(['owns table public.data_query_role_probe']);
  });

  it('finds a database user that cannot switch to the role, such as a new login after a password rotation', async () => {
    const problems = await problemsAfter(async (tx) => {
      await tx.execute(sql`CREATE ROLE data_query_new_login NOLOGIN`);
      await tx.execute(sql`SET LOCAL ROLE data_query_new_login`);
    });

    expect(problems).toEqual([
      'cannot be used by the database user data_query_new_login (run GRANT cio_query TO data_query_new_login)'
    ]);
  });

  it('runs data queries while the role is safe', async () => {
    const client = createDataQueryDb(process.env.TEST_DATABASE_URL!, { max: 1 });

    try {
      const result = await runDataQuery('00000000-0000-0000-0000-000000000000', sql`SELECT 1 AS one`, {}, client);
      expect(result.rows).toEqual([{ one: 1 }]);
    } finally {
      await client.$client.end();
    }
  });

  it('fails only data queries, with a typed error and a server log, when the role is not safe', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = createDataQueryDb(process.env.TEST_DATABASE_URL!, { max: 1 });
    await db.execute(LEAKED_GRANT);

    try {
      const error = await rejectionOf(
        runDataQuery('00000000-0000-0000-0000-000000000000', sql`SELECT 1 AS one`, {}, client)
      );

      expect(error).toBeInstanceOf(DataQueryError);
      expect(error).toMatchObject({
        code: 'QUERY_UNAVAILABLE',
        message: 'Data queries are unavailable right now. Try again later.'
      });
      expect(log).toHaveBeenCalledOnce();
      expect(String(log.mock.calls[0]?.[0])).toContain(
        'DATA QUERY DISABLED: the database role cio_query has privileges on table public.oauth_access_token.'
      );

      const [row] = Array.from(await db.execute(sql`SELECT count(*)::int AS organizations FROM public.organization`));
      expect(row).toHaveProperty('organizations');
    } finally {
      await client.$client.end();
    }
  });

  it('checks once on first use, then again after five minutes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = createDataQueryDb(process.env.TEST_DATABASE_URL!, { max: 1 });
    const start = Date.now();
    const run = () => runDataQuery('00000000-0000-0000-0000-000000000000', sql`SELECT 1 AS one`, {}, client);

    try {
      expect(await getDataQueryRoleProblems(client, start)).toEqual([]);

      await db.execute(LEAKED_GRANT);
      expect(await getDataQueryRoleProblems(client, start + DATA_QUERY_ROLE_CHECK_TTL_MS - 1)).toEqual([]);

      expect(await getDataQueryRoleProblems(client, start + DATA_QUERY_ROLE_CHECK_TTL_MS)).toEqual([
        'has privileges on table public.oauth_access_token'
      ]);
      expect(await rejectionOf(run())).toMatchObject({ code: 'QUERY_UNAVAILABLE' });

      await db.execute(REVOKE_LEAKED_GRANT);
      expect(await rejectionOf(run())).toMatchObject({ code: 'QUERY_UNAVAILABLE' });

      expect(await getDataQueryRoleProblems(client, start + 2 * DATA_QUERY_ROLE_CHECK_TTL_MS)).toEqual([]);
      expect((await run()).rows).toEqual([{ one: 1 }]);
    } finally {
      await client.$client.end();
    }
  });
});
