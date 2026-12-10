import { sql } from 'drizzle-orm';

import { DATA_QUERY_ROLE, DATA_QUERY_SCHEMA } from './catalog';
import type { DataQueryDb } from './client';

type Executor = Pick<DataQueryDb, 'execute'>;

/**
 * What makes `cio_query` unsafe or unusable for customer queries, read from the catalogs: the checks migration 0065 makes,
 * repeated at runtime because a role can be changed after the migration ran. An empty list means it is safe.
 */
export async function findDataQueryRoleProblems(executor: Executor): Promise<string[]> {
  const result = await executor.execute(sql`
    WITH target AS (SELECT * FROM pg_roles WHERE rolname = ${DATA_QUERY_ROLE}),
    this_database AS (SELECT oid FROM pg_database WHERE datname = current_database())
    SELECT problem FROM (
      SELECT 'does not exist' AS problem
      WHERE NOT EXISTS (SELECT 1 FROM target)

      -- A new database login, e.g. after a password rotation, does not inherit the grant migration 0065 made.
      UNION ALL
      SELECT format('cannot be used by the database user %1$s (run GRANT %2$I TO %1$s)', quote_ident(current_user), rolname)
      FROM target
      WHERE NOT pg_has_role(
        current_user,
        target.oid,
        CASE WHEN current_setting('server_version_num')::int >= 160000 THEN 'SET' ELSE 'MEMBER' END
      )

      UNION ALL
      SELECT 'has ' || concat_ws(', ',
        CASE WHEN rolsuper THEN 'SUPERUSER' END,
        CASE WHEN rolcanlogin THEN 'LOGIN' END,
        CASE WHEN rolcreaterole THEN 'CREATEROLE' END,
        CASE WHEN rolcreatedb THEN 'CREATEDB' END,
        CASE WHEN rolreplication THEN 'REPLICATION' END,
        CASE WHEN rolbypassrls THEN 'BYPASSRLS' END
      )
      FROM target
      WHERE rolsuper OR rolcanlogin OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls

      UNION ALL
      SELECT 'is a member of ' || m.roleid::regrole::text
      FROM pg_auth_members m JOIN target t ON t.oid = m.member

      UNION ALL
      SELECT CASE d.deptype WHEN 'o' THEN 'owns ' WHEN 'r' THEN 'is named in ' ELSE 'has privileges on ' END
        || o.type || ' ' || o.identity
      FROM pg_shdepend d
      JOIN target t ON t.oid = d.refobjid
      CROSS JOIN this_database db
      CROSS JOIN LATERAL pg_identify_object(d.classid, d.objid, d.objsubid) o
      WHERE d.refclassid = 'pg_authid'::regclass
        AND (d.dbid = db.oid OR (d.classid = 'pg_database'::regclass AND d.objid = db.oid))
        AND NOT (
          d.deptype = 'a'
          AND (
            (d.classid = 'pg_namespace'::regclass AND d.objid = (SELECT oid FROM pg_namespace WHERE nspname = ${DATA_QUERY_SCHEMA}))
            OR (
              d.classid = 'pg_class'::regclass
              AND EXISTS (
                SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE c.oid = d.objid AND c.relkind = 'v' AND n.nspname = ${DATA_QUERY_SCHEMA}
              )
            )
          )
        )
    ) problems
    ORDER BY problem
  `);

  return Array.from(result).map((row) => String((row as { problem: string }).problem));
}

export const DATA_QUERY_ROLE_CHECK_TTL_MS = 5 * 60_000;

type RoleCheck = { checkedAt: number; problems: string[] };

const checks = new WeakMap<object, RoleCheck>();
const inFlight = new WeakMap<object, Promise<RoleCheck>>();

/**
 * The problems found on `client`'s database, checked the first time the pool is used and then at most every
 * five minutes. A check that cannot run is not cached, so the next query tries again.
 */
export async function getDataQueryRoleProblems(client: DataQueryDb, now = Date.now()): Promise<string[]> {
  const cached = checks.get(client);
  if (cached && now - cached.checkedAt < DATA_QUERY_ROLE_CHECK_TTL_MS) return cached.problems;

  let pending = inFlight.get(client);
  if (!pending) {
    pending = findDataQueryRoleProblems(client)
      .then((problems) => {
        const check = { checkedAt: now, problems };
        checks.set(client, check);

        if (problems.length > 0) {
          console.error(
            `DATA QUERY DISABLED: the database role ${DATA_QUERY_ROLE} ` +
              `${problems.join('; ')}. Every data query fails until it is fixed; see migration 0065 for what the role may hold.`
          );
        }

        return check;
      })
      .finally(() => inFlight.delete(client));
    inFlight.set(client, pending);
  }

  return (await pending).problems;
}
