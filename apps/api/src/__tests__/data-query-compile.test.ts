import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import {
  compileDataQuery,
  DATA_QUERY_ACCESS_VIEWS,
  DATA_QUERY_CATALOG,
  likePattern,
  type DataQueryDataset
} from '@cio/db/queries/data-query';
import type { DataQueryScope } from '@cio/utils/constants/data-query';
import { parseQuery, validateQuery } from '@cio/utils/query-language';

import { createQueryGenerator, type GeneratorValues } from './data-query-generator';

const dialect = new PgDialect();
const PII: DataQueryScope[] = ['data:read', 'data:read:pii'];

function compile(text: string, options: { maxRows?: number; requestedLimit?: number } = {}) {
  const validated = validateQuery(parseQuery(text), {
    catalog: DATA_QUERY_CATALOG,
    scopes: PII,
    maxRows: 1000,
    requestedLimit: options.requestedLimit
  });
  const compiled = compileDataQuery(validated, { maxRows: options.maxRows ?? 1000 });

  return { ...compiled, ...dialect.sqlToQuery(compiled.query) };
}

const anchored = (view: string, joins: string) => `(SELECT v.* FROM "query_api"."${view}" v${joins})`;
const COURSES = anchored(
  'courses',
  ' JOIN "query_api"."access_courses" "anchor_course" ON "anchor_course"."id" = v."course_id"'
);

describe('data query compiler', () => {
  it('reads each dataset through its anchored subquery and binds every value', () => {
    expect(compile("SELECT title FROM courses WHERE status = 'ACTIVE' LIMIT 5")).toMatchObject({
      sql: `SELECT "t0"."title" AS "c0" FROM ${COURSES} AS "t0" WHERE ("t0"."status" = CAST($1 AS text)) LIMIT $2 OFFSET $3`,
      params: ['ACTIVE', 5, 0],
      columns: [{ name: 'title', type: 'text' }],
      limit: 5,
      offset: 0
    });
  });

  it('joins anchored subqueries on the ON keys, with generated aliases', () => {
    const { sql } = compile(
      'SELECT c.title, count(*) AS n FROM submissions s LEFT OUTER JOIN courses c ON c.course_id = s.course_id GROUP BY c.title'
    );

    expect(sql).toBe(
      `SELECT "t1"."title" AS "c0", count(*) AS "c1" FROM ${anchored(
        'submissions',
        ' JOIN "query_api"."access_courses" "anchor_course" ON "anchor_course"."id" = v."course_id"' +
          ' JOIN "query_api"."access_members" "anchor_member" ON "anchor_member"."profile_id" = v."person_id"'
      )} AS "t0" LEFT JOIN ${COURSES} AS "t1" ON ("t1"."course_id" = "t0"."course_id") GROUP BY "t1"."title" LIMIT $1 OFFSET $2`
    );
  });

  it('casts each string to the type it stands for', () => {
    const id = '7c1e0a52-1f2b-4c3d-8e9f-0a1b2c3d4e5f';
    const { sql, params } = compile(
      `SELECT course_id FROM enrollments WHERE person_id = '${id}' AND enrolled_at > '2024-01-01' AND role != 'STUDENT'`
    );

    expect(sql).toContain('("t0"."person_id" = CAST($1 AS uuid))');
    expect(sql).toContain('("t0"."enrolled_at" > CAST($2 AS timestamptz))');
    expect(sql).toContain('("t0"."role" <> CAST($3 AS text))');
    expect(params.slice(0, 3)).toEqual([id, '2024-01-01', 'STUDENT']);
  });

  it('casts numbers (whole numbers compared with whole numbers as bigint), booleans and intervals, and divides as decimals', () => {
    const { sql, params } = compile(
      "SELECT score / 4 AS quarter, -score AS negative FROM submissions WHERE score >= 2.5 AND submitted_at > now() - INTERVAL '30 days'"
    );

    expect(sql).toContain('(CAST("t0"."score" AS numeric) / CAST(CAST($1 AS numeric) AS numeric)) AS "c0"');
    expect(sql).toContain('(- "t0"."score") AS "c1"');
    expect(sql).toContain('("t0"."score" >= CAST($2 AS numeric))');
    expect(sql).toContain('("t0"."submitted_at" > (now() - CAST($3 AS interval)))');
    expect(params.slice(0, 3)).toEqual(['4', '2.5', '30 days']);
    expect(compile('SELECT * FROM submissions WHERE score = 7 OR score IN (8, 9.5) OR score > -2').sql).toContain(
      '(("t0"."score" = CAST($1 AS bigint)) OR ("t0"."score" IN (CAST($2 AS bigint), CAST($3 AS numeric)))) OR ("t0"."score" > (- CAST($4 AS bigint)))'
    );
    expect(
      compile(
        'SELECT title FROM lessons l JOIN video_progress v ON v.lesson_id = l.lesson_id WHERE v.is_complete = TRUE'
      ).params[0]
    ).toBe(true);
  });

  it('binds function arguments: date_trunc units, extract fields and round places', () => {
    const { sql, params } = compile(
      "SELECT date_trunc('month', created_at) AS m, extract(year FROM created_at) AS y, round(cost / 3, 2) AS r FROM courses"
    );

    expect(sql).toContain('date_trunc(CAST($1 AS text), "t0"."created_at") AS "c0"');
    expect(sql).toContain('date_part(CAST($2 AS text), "t0"."created_at") AS "c1"');
    expect(sql).toContain(
      'round(CAST((CAST("t0"."cost" AS numeric) / CAST(CAST($3 AS numeric) AS numeric)) AS numeric), CAST($4 AS integer)) AS "c2"'
    );
    expect(params.slice(0, 4)).toEqual(['month', 'year', '3', '2']);
  });

  it('groups and orders by a select alias through its position, so a bound value is never repeated', () => {
    const { sql } = compile(
      "SELECT date_trunc('month', enrolled_at) AS month, count(*) AS n FROM enrollments GROUP BY month HAVING count(*) > 1 ORDER BY n DESC, month"
    );

    expect(sql).toContain(' GROUP BY 1 HAVING (count(*) > CAST($2 AS bigint)) ORDER BY 2 DESC, 1 ASC LIMIT');
  });

  it.each([
    ['abc%', 'abc%'],
    ['%abc%', '%abc%'],
    ['a_b%', 'a\\_b%'],
    ['%50\\off%', '%50\\\\off%'],
    ['%_%', '%\\_%'],
    ['\\%', '\\\\%']
  ])('reads the LIKE pattern %j as the Postgres pattern %j', (pattern, expected) => {
    expect(likePattern(pattern)).toBe(expected);
  });

  it('binds the escaped LIKE pattern and names the escape character', () => {
    const { sql, params } = compile("SELECT title FROM courses WHERE title NOT ILIKE '%a_b%' AND slug LIKE 'x\\%'");

    expect(sql).toContain(`("t0"."title" NOT ILIKE CAST($1 AS text) ESCAPE '\\')`);
    expect(sql).toContain(`("t0"."slug" LIKE CAST($2 AS text) ESCAPE '\\')`);
    expect(params.slice(0, 2)).toEqual(['%a\\_b%', 'x\\\\%']);
  });

  it.each([
    ['the query limit', 'SELECT title FROM courses LIMIT 40', {}, 40],
    ['the surface cap', 'SELECT title FROM courses LIMIT 500', { maxRows: 100 }, 100],
    ['the requested limit', 'SELECT title FROM courses LIMIT 500', { requestedLimit: 20 }, 20],
    ['the default', 'SELECT title FROM courses', {}, 100]
  ])('limits rows to %s', (_label, text, options, limit) => {
    const compiled = compile(text, options);

    expect(compiled.limit).toBe(limit);
    expect(compiled.params.at(-2)).toBe(limit);
  });

  it('fetches one row past the limit when asked, so the caller can tell the result was cut short', () => {
    const validated = validateQuery(parseQuery('SELECT title FROM courses LIMIT 40'), {
      catalog: DATA_QUERY_CATALOG,
      scopes: PII,
      maxRows: 1000
    });
    const compiled = compileDataQuery(validated, { maxRows: 1000, fetchOneMore: true });

    expect(compiled.limit).toBe(40);
    expect(dialect.sqlToQuery(compiled.query).params.at(-2)).toBe(41);
  });

  it('refuses a dataset that is not in the catalog', () => {
    const things: DataQueryDataset = {
      name: 'things',
      view: 'organization_api_key',
      anchors: { course: 'course_id' },
      columns: [{ name: 'course_id', type: 'uuid', class: 'id' }]
    };
    const validated = validateQuery(parseQuery('SELECT course_id FROM things'), {
      catalog: [things],
      scopes: PII,
      maxRows: 1000
    });

    expect(() => compileDataQuery(validated, { maxRows: 1000 })).toThrow(/things is not a catalog dataset/);
  });

  it('refuses a dataset whose view differs from the catalog', () => {
    const courses = DATA_QUERY_CATALOG.find((dataset) => dataset.name === 'courses')!;
    const validated = validateQuery(parseQuery('SELECT title FROM courses'), {
      catalog: [{ ...courses, view: 'organization_api_key' }],
      scopes: PII,
      maxRows: 1000
    });

    expect(() => compileDataQuery(validated, { maxRows: 1000 })).toThrow(/courses is not a catalog dataset/);
  });

  it('never writes query text into SQL: 3,000 generated queries name only catalog identifiers and bind every value', () => {
    const generator = createQueryGenerator(2026);
    const values: GeneratorValues = {
      uuid: ['7c1e0a52-1f2b-4c3d-8e9f-0a1b2c3d4e5f'],
      text: ["O'Brien", 'Robert"); DROP TABLE course; --', '%_\\', 'ACTIVE', '$1', 'é😀'],
      number: [0, 7, 2.5, 1_900_000_001],
      timestamp: ['2024-01-01', '1901-01-01T00:01:00Z']
    };
    const allowed = new Set([
      'query_api',
      ...DATA_QUERY_CATALOG.flatMap((dataset) => [dataset.view, ...dataset.columns.map((column) => column.name)]),
      ...DATA_QUERY_ACCESS_VIEWS,
      'id',
      'profile_id',
      'anchor_course',
      'anchor_member',
      'anchor_cohort',
      'anchor_path',
      ...Array.from({ length: 3 }, (_, index) => `t${index}`),
      ...Array.from({ length: 60 }, (_, index) => `c${index}`)
    ]);

    for (let run = 0; run < 3_000; run += 1) {
      const text = generator.generate({ catalog: DATA_QUERY_CATALOG, scopes: PII, values });
      let compiled: ReturnType<typeof compile>;
      try {
        compiled = compile(text);
      } catch (error) {
        throw new Error(`${text}\n${(error as Error).message}`);
      }

      const identifiers = [...compiled.sql.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
      const unquoted = compiled.sql.replace(/"[^"]*"/g, '""').replaceAll(` ESCAPE '\\'`, '');
      const relations = [...compiled.sql.matchAll(/(?:FROM|JOIN) (?!\()("[^"]+"\."[^"]+")/g)].map((match) => match[1]);

      expect(
        identifiers.filter((name) => !allowed.has(name)),
        text
      ).toEqual([]);
      expect(unquoted, text).not.toContain("'");
      expect(unquoted.match(/\$(\d+)/g)?.length ?? 0, text).toBe(compiled.params.length);
      expect(
        relations.every((relation) => relation.startsWith('"query_api".')),
        text
      ).toBe(true);
    }
  });
});
