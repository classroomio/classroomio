import { sql, type SQL } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

/**
 * Hand-written migrations cannot be diffed by drizzle-kit, so this compares the migrated tables with schema.ts.
 * Indexes and constraints are rebuilt from schema.ts inside a rolled-back transaction, so Postgres prints both
 * definitions the same way.
 */
const TABLES: PgTable[] = [schema.migrationRun, schema.migrationUpload, schema.migrationSourceMap];

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}
const dialect = new PgDialect();
const render = (value: SQL) => dialect.sqlToQuery(value).sql;
const quote = (name: string) => `"${name}"`;

type TColumnRow = { name: string; type: string; not_null: boolean; default: string | null };
type TDefinitionRow = { name: string; definition: string };

class Rollback extends Error {}

async function withRollback<T>(run: (tx: typeof db) => Promise<T>): Promise<T> {
  let result: T | undefined;
  await db
    .transaction(async (tx) => {
      result = await run(tx as unknown as typeof db);
      throw new Rollback();
    })
    .catch((error) => {
      if (!(error instanceof Rollback)) throw error;
    });

  return result as T;
}

const rows = async <T>(query: SQL, client = db) => (await client.execute(query)) as unknown as T[];

const expectedType = (column: PgColumn) => {
  const type = column.getSQLType();

  return column.columnType === 'PgEnumColumn' ? type.replace(/^"|"$/g, '') : type;
};

const actualType = (type: string) => type.replace(/^character varying/, 'varchar').replace(/^"(.*)"$/, '$1');

const expectedDefault = (column: PgColumn) => {
  if (!column.hasDefault || column.default === undefined) return null;
  const value = column.default as unknown;
  if (value instanceof Object && 'queryChunks' in value) return render(value as SQL);
  if (column.columnType === 'PgEnumColumn') return `'${String(value)}'::${quote(column.getSQLType())}`;
  if (column.getSQLType() === 'jsonb') return `'${JSON.stringify(value)}'::jsonb`;

  return `'${String(value)}'::${column.getSQLType()}`;
};

const tableDefinitions = (tableName: string, contype: 'c' | 'f' | 'u', client = db) =>
  rows<TDefinitionRow>(
    sql`select conname as name, pg_get_constraintdef(oid) as definition from pg_constraint
        where conrelid = ${`public.${tableName}`}::regclass and contype = ${contype} order by conname`,
    client
  );

const indexDefinitions = (tableName: string, client = db) =>
  rows<TDefinitionRow>(
    sql`select c.relname as name, pg_get_indexdef(i.indexrelid) as definition from pg_index i
        join pg_class c on c.oid = i.indexrelid
        where i.indrelid = ${`public.${tableName}`}::regclass and not i.indisprimary order by c.relname`,
    client
  );

describe('hand-written migration matches schema.ts (database)', () => {
  for (const table of TABLES) {
    const config = getTableConfig(table);
    const name = config.name;

    describe(name, () => {
      it('has the same columns, types, nullability and defaults', async () => {
        const actual = await rows<TColumnRow>(sql`
          select a.attname as name, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as not_null,
                 pg_get_expr(d.adbin, d.adrelid) as default
          from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
          where a.attrelid = ${`public.${name}`}::regclass and a.attnum > 0 and not a.attisdropped
          order by a.attname`);

        const expected = [...config.columns]
          .sort((a, b) => (a.name < b.name ? -1 : 1))
          .map((column) => ({
            name: column.name,
            type: expectedType(column),
            not_null: column.notNull,
            default: expectedDefault(column)
          }));

        expect(actual.map((row) => ({ ...row, type: actualType(row.type) }))).toEqual(expected);
      });

      it('has the same enum values', async () => {
        for (const column of config.columns.filter((col) => col.columnType === 'PgEnumColumn')) {
          const values = await rows<{ value: string }>(
            sql`select unnest(enum_range(null::${sql.raw(quote(column.getSQLType().replace(/"/g, '')))}))::text as value`
          );
          expect(
            values.map((row) => row.value),
            column.name
          ).toEqual(column.enumValues);
        }
      });

      it('has the same indexes, including partial ones', async () => {
        const actual = await indexDefinitions(name);
        const expected = await withRollback(async (tx) => {
          const built: TDefinitionRow[] = [];
          for (const index of config.indexes) {
            const { name: indexName, unique, columns, where } = index.config;
            if (!indexName) throw new Error(`${name} has an unnamed index`);
            const temp = `tmp_${indexName}`.slice(0, 63);
            const list = columns.map((column) => quote((column as PgColumn).name)).join(', ');
            await tx.execute(
              sql.raw(
                `CREATE ${unique ? 'UNIQUE ' : ''}INDEX ${quote(temp)} ON ${quote(name)} USING btree (${list})` +
                  (where ? ` WHERE ${render(where)}` : '')
              )
            );
            const [row] = await rows<TDefinitionRow>(
              sql`select pg_get_indexdef(${`public.${temp}`}::regclass) as definition`,
              tx
            );
            built.push({
              name: indexName,
              definition: row!.definition.replace(quote(temp), indexName).replace(temp, indexName)
            });
          }

          return built.sort((a, b) => (a.name < b.name ? -1 : 1));
        });

        expect(actual).toEqual(expected);
      });

      it('has the same check, foreign key and unique constraints', async () => {
        const expected = await withRollback(async (tx) => {
          const temp = (constraint: string) => `tmp_${constraint}`.slice(0, 63);
          for (const constraint of config.checks) {
            await tx.execute(
              sql.raw(
                `ALTER TABLE ${quote(name)} ADD CONSTRAINT ${quote(temp(constraint.name))} CHECK (${render(constraint.value)})`
              )
            );
          }
          for (const foreignKey of config.foreignKeys) {
            const reference = foreignKey.reference();
            const target = getTableConfig(reference.foreignTable).name;
            const columns = reference.columns.map((column) => quote(column.name)).join(', ');
            const targetColumns = reference.foreignColumns.map((column) => quote(column.name)).join(', ');
            await tx.execute(
              sql.raw(
                `ALTER TABLE ${quote(name)} ADD CONSTRAINT ${quote(temp(foreignKey.getName()))} FOREIGN KEY (${columns}) ` +
                  `REFERENCES ${quote(target)} (${targetColumns}) ON DELETE ${foreignKey.onDelete ?? 'no action'} ` +
                  `ON UPDATE ${foreignKey.onUpdate ?? 'no action'}`
              )
            );
          }
          for (const constraint of config.uniqueConstraints) {
            const columns = constraint.columns.map((column) => quote(column.name)).join(', ');
            await tx.execute(
              sql.raw(
                `ALTER TABLE ${quote(name)} ADD CONSTRAINT ${quote(temp(constraint.getName() ?? 'unnamed'))} UNIQUE (${columns})`
              )
            );
          }

          const all = await Promise.all(
            (['c', 'f', 'u'] as const).map((contype) => tableDefinitions(name, contype, tx))
          );

          return all.map((list) =>
            list.filter((row) => row.name.startsWith('tmp_')).map((row) => ({ ...row, name: row.name.slice(4) }))
          );
        });
        const actual = await Promise.all((['c', 'f', 'u'] as const).map((contype) => tableDefinitions(name, contype)));

        expect(actual).toEqual(expected);
      });
    });
  }
});
