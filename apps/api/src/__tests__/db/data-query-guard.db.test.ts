import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  DATA_QUERY_ACCESS_VIEWS,
  DATA_QUERY_CATALOG,
  DATA_QUERY_PROFILE_COLUMNS,
  DATA_QUERY_ROLE,
  DATA_QUERY_SCHEMA,
  DATA_QUERY_VIEW_OWNER_ROLE,
  isDataQueryDeniedTable
} from '@cio/db/queries/data-query';

import { viewColumnDependencies, type ViewColumnDependency } from './data-query-helpers';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

/** Each access-set column and the base-table key it stands for. */
const ACCESS_KEYS: Record<string, string> = {
  'query_api.access_courses.id': 'public.course.id',
  'query_api.access_members.id': 'public.organizationmember.id',
  'query_api.access_members.profile_id': 'public.profile.id',
  'query_api.access_cohorts.id': 'public.cohort.id',
  'query_api.access_paths.id': 'public.learning_path.id'
};

type ViewRow = { name: string; definition: string; owner: string; options: string[] | null };
type JoinEdge = { left: string; right: string };
/** `(SELECT … FROM relation alias WHERE alias.column = outerAlias.outerColumn)` in the select list. */
type ScalarSubquery = { relation: string; alias: string; column: string; outerAlias: string; outerColumn: string };
type ParsedJoins = { relations: Map<string, string>; edges: JoinEdge[]; subqueries: ScalarSubquery[] };

async function rowsOf<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  return Array.from(await db.execute(query)) as T[];
}

/**
 * Takes the scalar subqueries out of a view's definition. Only one shape is understood: one relation, filtered by one
 * equality between its own column and a column of the view. Anything else throws.
 */
function extractScalarSubqueries(definition: string): { outer: string; subqueries: ScalarSubquery[] } {
  const subqueries: ScalarSubquery[] = [];
  let outer = definition;

  for (let start = outer.search(/\(\s*SELECT\b/); start >= 0; start = outer.search(/\(\s*SELECT\b/)) {
    let depth = 0;
    let end = start;
    for (; end < outer.length; end += 1) {
      if (outer[end] === '(') depth += 1;
      else if (outer[end] === ')' && --depth === 0) break;
    }

    const inner = outer
      .slice(start + 1, end)
      .replace(/[()]/g, ' ')
      .replace(/"/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if ((inner.match(/\bSELECT\b/g) ?? []).length !== 1) throw new Error('a subquery has a subquery');

    const match = inner.match(/ FROM (\w+\.\w+) (\w+) WHERE (\w+)\.(\w+) = (\w+)\.(\w+)$/);
    if (!match) throw new Error(`cannot read the subquery: ${inner}`);

    const [, relation, alias, firstAlias, firstColumn, secondAlias, secondColumn] = match;
    const own = firstAlias === alias ? 1 : secondAlias === alias ? 2 : 0;
    const [column, outerAlias, outerColumn] =
      own === 1 ? [firstColumn, secondAlias, secondColumn] : [secondColumn, firstAlias, firstColumn];
    if (own === 0 || outerAlias === alias) throw new Error(`the subquery is not tied to a row of the view: ${inner}`);

    subqueries.push({ relation, alias, column, outerAlias, outerColumn });
    outer = `${outer.slice(0, start)}NULL${outer.slice(end + 1)}`;
  }

  return { outer, subqueries };
}

/**
 * The relations and join conditions of a view, from its normalized definition. Only inner joins on one column
 * equality, and the scalar subqueries `extractScalarSubqueries` reads, are understood; anything else (outer joins,
 * other conditions or subqueries) throws, so the guard fails closed and a new shape has to be taught to it on purpose.
 */
function parseViewJoins(fullDefinition: string): ParsedJoins {
  const { outer: definition, subqueries } = extractScalarSubqueries(fullDefinition);
  if ((definition.match(/\bSELECT\b/gi) ?? []).length !== 1) throw new Error('the view has a subquery');

  const fromMatch = definition.match(/\sFROM\s([\s\S]*?)(?:\sWHERE\s|\sGROUP BY\s|\sHAVING\s|\sORDER BY\s|;|$)/);
  if (!fromMatch) throw new Error('the view has no FROM clause');

  const from = fromMatch[1].replace(/[()]/g, ' ').replace(/"/g, '').replace(/\s+/g, ' ').trim();
  const first = from.match(/^(\w+\.\w+) (\w+)/);
  if (!first) throw new Error(`cannot read the first relation of: ${from}`);

  const relations = new Map<string, string>([[first[2], first[1]]]);
  const edges: JoinEdge[] = [];
  const joinPattern =
    / (\w+(?: \w+)?) (\w+\.\w+) (\w+) ON (\w+)\.(\w+) = (\w+)\.(\w+)(?= \w+(?: \w+)? \w+\.\w+ \w+ ON |$)/g;
  let consumed = first[0].length;

  for (const match of from.slice(first[0].length).matchAll(joinPattern)) {
    const [text, joinType, relation, alias, leftAlias, leftColumn, rightAlias, rightColumn] = match;
    if (joinType !== 'JOIN') throw new Error(`only inner joins are allowed, found ${joinType}`);

    relations.set(alias, relation);
    edges.push({ left: `${leftAlias}.${leftColumn}`, right: `${rightAlias}.${rightColumn}` });
    consumed += text.length;
  }

  if (consumed !== from.length) throw new Error(`cannot read the joins of: ${from}`);

  return {
    relations,
    subqueries,
    edges: edges.map(({ left, right }) => {
      const qualify = (ref: string) => {
        const [alias, column] = ref.split('.');
        const relation = relations.get(alias);
        if (!relation) throw new Error(`unknown alias ${alias}`);

        return `${relation}.${column}`;
      };

      return { left: qualify(left), right: qualify(right) };
    })
  };
}

describe('data query guard: reading view definitions', () => {
  const view = (select: string, from = 'public.groupmember gm') => ` SELECT gm.id, ${select} AS x FROM ${from};`;

  it('reads a scalar subquery tied to a row of the view', () => {
    const parsed = parseViewJoins(
      view(
        '( SELECT max(ceg.revoked_at) AS max FROM public.course_enrollment_grant ceg WHERE (ceg.groupmember_id = gm.id))'
      )
    );

    expect(parsed.subqueries).toEqual([
      {
        relation: 'public.course_enrollment_grant',
        alias: 'ceg',
        column: 'groupmember_id',
        outerAlias: 'gm',
        outerColumn: 'id'
      }
    ]);
    expect([...parsed.relations.values()]).toEqual(['public.groupmember']);
  });

  it.each([
    [
      'a subquery with a join',
      '( SELECT max(c.revoked_at) FROM public.course_enrollment_grant c JOIN public.course co ON co.id = c.course_id WHERE c.groupmember_id = gm.id)',
      /cannot read the subquery/
    ],
    [
      'a subquery with two conditions',
      '( SELECT max(c.revoked_at) FROM public.course_enrollment_grant c WHERE c.groupmember_id = gm.id AND c.course_id = gm.group_id)',
      /cannot read the subquery/
    ],
    [
      'a subquery not tied to the view',
      '( SELECT max(c.revoked_at) FROM public.course_enrollment_grant c WHERE c.groupmember_id = c.id)',
      /not tied to a row of the view/
    ],
    [
      'a subquery inside a subquery',
      '( SELECT max(c.revoked_at) FROM public.course_enrollment_grant c WHERE c.groupmember_id = ( SELECT 1 ))',
      /a subquery has a subquery/
    ],
    [
      'a subquery without a condition',
      '( SELECT max(c.revoked_at) FROM public.course_enrollment_grant c)',
      /cannot read the subquery/
    ]
  ])('refuses %s', (_label, subquery, message) => {
    expect(() => parseViewJoins(view(subquery))).toThrow(message);
  });

  it('refuses a subquery in FROM', () => {
    expect(() => parseViewJoins(' SELECT x.id FROM ( SELECT gm.id FROM public.groupmember gm) x;')).toThrow();
  });
});

describe.skipIf(!shouldRun)('data query guard (database)', () => {
  let views: ViewRow[] = [];
  let dependencies: ViewColumnDependency[] = [];

  const datasetViews = () =>
    views.filter((view) => !(DATA_QUERY_ACCESS_VIEWS as readonly string[]).includes(view.name));

  beforeAll(async () => {
    views = await db.transaction(async (tx) => {
      // An empty search path makes Postgres print every relation with its schema.
      await tx.execute(sql`SELECT set_config('search_path', '', true)`);

      return Array.from(
        await tx.execute(sql`
          SELECT c.relname AS name, pg_get_viewdef(c.oid) AS definition, pg_get_userbyid(c.relowner) AS owner,
            c.reloptions AS options
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = ${DATA_QUERY_SCHEMA} AND c.relkind = 'v'
          ORDER BY c.relname
        `)
      ) as ViewRow[];
    });
    dependencies = await viewColumnDependencies();
  });

  it('holds only views in query_api, each a security barrier owned by the view owner', async () => {
    const others = await rowsOf<{ name: string; kind: string }>(sql`
      SELECT c.relname AS name, c.relkind::text AS kind
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${DATA_QUERY_SCHEMA} AND c.relkind <> 'v'
      UNION ALL
      SELECT p.proname, 'function' FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = ${DATA_QUERY_SCHEMA}
    `);

    expect(others).toEqual([]);
    expect(views.length).toBeGreaterThan(DATA_QUERY_ACCESS_VIEWS.length);

    for (const view of views) {
      expect(view.owner, view.name).toBe(DATA_QUERY_VIEW_OWNER_ROLE);
      expect(view.options ?? [], view.name).toContain('security_barrier=true');
      expect(view.options ?? [], view.name).not.toContain('security_invoker=true');
    }
  });

  it('has one view per catalog dataset', () => {
    expect(
      datasetViews()
        .map((view) => view.name)
        .sort()
    ).toEqual(DATA_QUERY_CATALOG.map((entry) => entry.view).sort());
  });

  it('gives every catalog column the type of its view column, so values are bound with the right type', async () => {
    const POSTGRES_TYPES: Record<string, string[]> = {
      uuid: ['uuid'],
      text: ['text', 'varchar', 'bpchar'],
      integer: ['int2', 'int4', 'int8'],
      numeric: ['numeric', 'float4', 'float8'],
      boolean: ['bool'],
      timestamp: ['timestamptz', 'timestamp', 'date']
    };
    const columns = await rowsOf<{ view: string; column: string; type: string }>(sql`
      SELECT c.relname AS "view", a.attname AS "column", t.typname AS "type"
      FROM pg_attribute a
      JOIN pg_type t ON t.oid = a.atttypid
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${DATA_QUERY_SCHEMA} AND c.relkind = 'v' AND a.attnum > 0 AND NOT a.attisdropped
    `);
    const mismatches = DATA_QUERY_CATALOG.flatMap((entry) =>
      entry.columns
        .map((column) => ({
          column,
          actual: columns.find((row) => row.view === entry.view && row.column === column.name)?.type
        }))
        .filter(({ column, actual }) => !actual || !POSTGRES_TYPES[column.type]!.includes(actual))
        .map(({ column, actual }) => `${entry.view}.${column.name}: catalog ${column.type}, view ${actual}`)
    );

    expect(mismatches).toEqual([]);
  });

  it('gives every view the columns the catalog lists, in the same order', async () => {
    const columns = await rowsOf<{ view: string; column: string }>(sql`
      SELECT c.relname AS "view", a.attname AS "column"
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${DATA_QUERY_SCHEMA} AND c.relkind = 'v' AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum
    `);

    for (const entry of DATA_QUERY_CATALOG) {
      const actual = columns.filter((column) => column.view === entry.view).map((column) => column.column);

      expect(actual, entry.view).toEqual(entry.columns.map((column) => column.name));
    }
  });

  it('anchors every view on an access set or on the org setting, which it never reads as optional', () => {
    for (const view of views) {
      const readsAccessSet = dependencies.some(
        (dependency) =>
          dependency.view === view.name &&
          dependency.schema === DATA_QUERY_SCHEMA &&
          (DATA_QUERY_ACCESS_VIEWS as readonly string[]).includes(dependency.table)
      );
      const readsOrgSetting = view.definition.includes("current_setting('cio.org_id'::text)");

      expect(readsAccessSet || readsOrgSetting, view.name).toBe(true);
      expect(view.definition, view.name).not.toMatch(/current_setting\('cio\.org_id'::text,\s*true\)/);
    }

    const accessViews = views.filter((view) => (DATA_QUERY_ACCESS_VIEWS as readonly string[]).includes(view.name));
    expect(accessViews.map((view) => view.name).sort()).toEqual([...DATA_QUERY_ACCESS_VIEWS].sort());
    for (const view of accessViews) {
      expect(view.definition, view.name).toContain("current_setting('cio.org_id'::text)");
    }
  });

  it('reads no deny-listed table and only the allowed profile columns', () => {
    const denied = dependencies.filter(
      (dependency) => dependency.schema === 'public' && isDataQueryDeniedTable(dependency.table)
    );
    const profileColumns = dependencies
      .filter((dependency) => dependency.schema === 'public' && dependency.table === 'profile')
      .map((dependency) => dependency.column);

    expect(denied).toEqual([]);
    expect(profileColumns.every((column) => (DATA_QUERY_PROFILE_COLUMNS as readonly string[]).includes(column))).toBe(
      true
    );
  });

  it('joins every base table to an access set, or to an anchored table by a foreign key to its primary key', async () => {
    const keys = await rowsOf<{ kind: string; source: string; target: string | null }>(sql`
      SELECT c.contype::text AS kind,
        n.nspname || '.' || t.relname || '.' || a.attname AS source,
        CASE WHEN c.contype = 'f' THEN fn.nspname || '.' || ft.relname || '.' || fa.attname END AS target
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      LEFT JOIN pg_class ft ON ft.oid = c.confrelid
      LEFT JOIN pg_namespace fn ON fn.oid = ft.relnamespace
      LEFT JOIN pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[1]
      WHERE c.contype IN ('p', 'f') AND cardinality(c.conkey) = 1 AND n.nspname = 'public'
    `);
    const primaryKeys = new Set(keys.filter((key) => key.kind === 'p').map((key) => key.source));
    const foreignKeys = new Map(keys.filter((key) => key.kind === 'f').map((key) => [key.source, key.target!]));
    const isKeyJoin = (from: string, to: string) => foreignKeys.get(from) === to && primaryKeys.has(to);
    const tableOf = (column: string) => column.split('.').slice(0, 2).join('.');
    const problems: string[] = [];

    for (const view of datasetViews()) {
      let parsed: ParsedJoins;
      try {
        parsed = parseViewJoins(view.definition);
      } catch (error) {
        problems.push(`${view.name}: ${(error as Error).message}`);
        continue;
      }

      const baseTables = new Set([...parsed.relations.values()].filter((relation) => relation.startsWith('public.')));
      const anchoredTables = new Set<string>();
      const keyJoins: JoinEdge[] = [];

      for (const edge of parsed.edges) {
        const access = ACCESS_KEYS[edge.left] ? edge.left : ACCESS_KEYS[edge.right] ? edge.right : undefined;

        if (access) {
          const other = access === edge.left ? edge.right : edge.left;
          const standsFor = ACCESS_KEYS[access];

          if (other === standsFor || foreignKeys.get(other) === standsFor) anchoredTables.add(tableOf(other));
          else problems.push(`${view.name}: ${other} is not the key ${standsFor} of ${access}`);
        } else if (isKeyJoin(edge.left, edge.right) || isKeyJoin(edge.right, edge.left)) {
          keyJoins.push(edge);
        } else {
          problems.push(`${view.name}: ${edge.left} = ${edge.right} is not a foreign key to a primary key`);
        }
      }

      let grew = true;
      while (grew) {
        grew = false;
        for (const { left, right } of keyJoins) {
          for (const [from, to] of [
            [left, right],
            [right, left]
          ]) {
            if (anchoredTables.has(tableOf(from)) && !anchoredTables.has(tableOf(to))) {
              anchoredTables.add(tableOf(to));
              grew = true;
            }
          }
        }
      }

      for (const table of baseTables) {
        if (!anchoredTables.has(table)) problems.push(`${view.name}: ${table} is not anchored`);
      }

      for (const subquery of parsed.subqueries) {
        const outerTable = parsed.relations.get(subquery.outerAlias);
        const from = `${subquery.relation}.${subquery.column}`;
        const to = `${outerTable}.${subquery.outerColumn}`;

        if (!outerTable || !anchoredTables.has(outerTable)) {
          problems.push(`${view.name}: the subquery on ${subquery.relation} is tied to an unanchored table`);
        } else if (!isKeyJoin(from, to)) {
          problems.push(`${view.name}: ${from} = ${to} is not a foreign key to a primary key`);
        }
      }

      const referenced = new Set(
        dependencies
          .filter((dependency) => dependency.view === view.name)
          .map((dependency) => `${dependency.schema}.${dependency.table}`)
      );
      const joined = new Set([...parsed.relations.values(), ...parsed.subqueries.map((subquery) => subquery.relation)]);
      for (const relation of referenced) {
        if (!joined.has(relation)) problems.push(`${view.name}: reads ${relation} outside its joins`);
      }
    }

    expect(problems).toEqual([]);
  });

  it('lets the view owner read exactly the base-table columns the views read, and no whole table', async () => {
    const readable = await rowsOf<{ name: string; whole: boolean }>(sql`
      SELECT c.relname AS name, has_table_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, c.oid, 'SELECT') AS whole
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND has_any_column_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, c.oid, 'SELECT')
    `);
    const readableColumns = await rowsOf<{ name: string }>(sql`
      SELECT c.relname || '.' || a.attname AS name
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND a.attnum > 0 AND NOT a.attisdropped
        AND has_column_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, a.attrelid, a.attnum, 'SELECT')
    `);
    const usedColumns = new Set(
      dependencies
        .filter((dependency) => dependency.schema === 'public')
        .map((dependency) => `${dependency.table}.${dependency.column}`)
    );

    const writable = await rowsOf<{ name: string }>(sql`
      SELECT c.relname AS name
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND (
          has_table_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          OR has_any_column_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, c.oid, 'INSERT, UPDATE, REFERENCES')
        )
    `);
    const profileColumns = await rowsOf<{ name: string }>(sql`
      SELECT a.attname AS name FROM pg_attribute a
      WHERE a.attrelid = 'public.profile'::regclass AND a.attnum > 0 AND NOT a.attisdropped
        AND has_column_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, a.attrelid, a.attnum, 'SELECT')
      ORDER BY a.attname
    `);
    const usedTables = new Set(
      dependencies.filter((dependency) => dependency.schema === 'public').map((dependency) => dependency.table)
    );

    expect(new Set(readable.map((table) => table.name))).toEqual(usedTables);
    expect(readable.filter((table) => table.whole).map((table) => table.name)).toEqual([]);
    expect(new Set(readableColumns.map((column) => column.name))).toEqual(usedColumns);
    expect(profileColumns.map((column) => column.name)).toEqual([...DATA_QUERY_PROFILE_COLUMNS].sort());
    expect(writable).toEqual([]);
  });

  it('keeps cio_query a plain NOLOGIN role that reads only the query_api views', async () => {
    const [role] = await rowsOf<Record<string, boolean>>(sql`
      SELECT rolsuper, rolcanlogin, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls,
        EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid) AS is_member
      FROM pg_roles r WHERE r.rolname = ${DATA_QUERY_ROLE}
    `);
    const privileges = await rowsOf<{
      schema: string;
      name: string;
      kind: string;
      can_select: boolean;
      can_write: boolean;
    }>(sql`
      SELECT n.nspname AS "schema", c.relname AS name, c.relkind::text AS kind,
        has_table_privilege(${DATA_QUERY_ROLE}, c.oid, 'SELECT') OR has_any_column_privilege(${DATA_QUERY_ROLE}, c.oid, 'SELECT') AS can_select,
        has_table_privilege(${DATA_QUERY_ROLE}, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          OR has_any_column_privilege(${DATA_QUERY_ROLE}, c.oid, 'INSERT, UPDATE, REFERENCES') AS can_write
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND n.nspname NOT LIKE 'pg_toast%'
    `);
    const [schemas] = await rowsOf<Record<string, boolean>>(sql`
      SELECT
        has_schema_privilege(${DATA_QUERY_ROLE}, ${DATA_QUERY_SCHEMA}, 'USAGE') AS query_api_usage,
        has_schema_privilege(${DATA_QUERY_ROLE}, ${DATA_QUERY_SCHEMA}, 'CREATE') AS query_api_create,
        has_schema_privilege(${DATA_QUERY_ROLE}, 'public', 'CREATE') AS public_create
    `);

    expect(role).toEqual({
      rolsuper: false,
      rolcanlogin: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolreplication: false,
      rolbypassrls: false,
      is_member: false
    });
    expect(privileges.filter((relation) => relation.can_write)).toEqual([]);
    expect(
      privileges
        .filter((relation) => relation.can_select)
        .map((relation) => `${relation.schema}.${relation.name}`)
        .sort()
    ).toEqual(views.map((view) => `${DATA_QUERY_SCHEMA}.${view.name}`).sort());
    expect(schemas).toEqual({ query_api_usage: true, query_api_create: false, public_create: false });
  });

  it('keeps the dashboard export audit deny-listed and unreadable by both data query roles', async () => {
    const [access] = await rowsOf<Record<string, boolean>>(sql`
      SELECT
        has_table_privilege(${DATA_QUERY_ROLE}, 'public.dashboard_data_export_audit', 'SELECT')
          OR has_any_column_privilege(${DATA_QUERY_ROLE}, 'public.dashboard_data_export_audit', 'SELECT') AS query_role,
        has_table_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, 'public.dashboard_data_export_audit', 'SELECT')
          OR has_any_column_privilege(${DATA_QUERY_VIEW_OWNER_ROLE}, 'public.dashboard_data_export_audit', 'SELECT') AS view_owner
    `);

    expect(isDataQueryDeniedTable('dashboard_data_export_audit')).toBe(true);
    expect(access).toEqual({ query_role: false, view_owner: false });
  });

  it('grants nothing on any table, column or sequence to PUBLIC', async () => {
    const grants = await rowsOf<{ name: string }>(sql`
      SELECT n.nspname || '.' || c.relname AS name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      CROSS JOIN LATERAL aclexplode(c.relacl) acl
      WHERE acl.grantee = 0 AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      UNION
      SELECT n.nspname || '.' || c.relname || '.' || a.attname
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      CROSS JOIN LATERAL aclexplode(a.attacl) acl
      WHERE acl.grantee = 0 AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      UNION
      SELECT 'default privileges in ' || coalesce(d.defaclnamespace::regnamespace::text, 'every schema')
      FROM pg_default_acl d
      CROSS JOIN LATERAL aclexplode(d.defaclacl) acl
      WHERE acl.grantee = 0 AND d.defaclobjtype IN ('r', 'S')
    `);

    expect(grants).toEqual([]);
  });
});
