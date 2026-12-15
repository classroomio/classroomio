import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { compileDataQuery, DATA_QUERY_CATALOG, runDataQuery } from '@cio/db/queries/data-query';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { parseQuery, validateQuery } from '@cio/utils/query-language';

import { insertStandardSeedRows } from './seed-rows';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('data query compiler (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const titles = ['a_b one', 'aXb two', 'back\\slash', 'Sale 50% off', 'plain'];
  const created = { profile: '', group: '', courses: [] as string[] };

  /** Validates with the 1,000-row cap, then compiles with `maxRows`, so the compiler's own cap is tested. */
  function compile(text: string, maxRows = 1000) {
    const validated = validateQuery(parseQuery(text), {
      catalog: DATA_QUERY_CATALOG,
      scopes: ['data:read', 'data:read:pii'],
      maxRows: 1000
    });

    return compileDataQuery(validated, { maxRows });
  }

  async function run(text: string, maxRows = 1000) {
    const compiled = compile(text, maxRows);
    const result = await runDataQuery(orgId, compiled.query);

    return result.rows.map((row) => compiled.columns.map((_, index) => row[`c${index}`]));
  }

  beforeAll(async () => {
    await insertStandardSeedRows();
    await db
      .insert(schema.organization)
      .values({ id: orgId, name: `Compile ${suffix}`, siteName: `dq-compile-${suffix}` });

    const name = `dq-compile-${suffix}`;
    const [user] = await db
      .insert(schema.user)
      .values({ name, email: `${name}@data-query.test`, emailVerified: true })
      .returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: name, username: name, email: user.email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: user.id, roleId: ROLE.ADMIN, verified: true });
    created.profile = user.id;

    const [group] = await db.insert(schema.group).values({ name, organizationId: orgId }).returning();
    created.group = group.id;

    for (const [index, title] of titles.entries()) {
      const [course] = await db
        .insert(schema.course)
        .values({ title, description: '', groupId: group.id, slug: `dq-compile-${index}-${suffix}`, cost: index * 10 })
        .returning();
      created.courses.push(course.id);
    }
  }, 60_000);

  afterAll(async () => {
    await db.delete(schema.course).where(inArray(schema.course.id, created.courses));
    await db.delete(schema.group).where(eq(schema.group.id, created.group));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(eq(schema.profile.id, created.profile));
    await db.delete(schema.user).where(eq(schema.user.id, created.profile));
  });

  it.each([
    ["title LIKE 'a_b%'", ['a_b one']],
    ["title ILIKE 'A_B%'", ['a_b one']],
    ["title NOT LIKE 'a_b%'", ['aXb two', 'back\\slash', 'Sale 50% off', 'plain']],
    ["title LIKE 'back\\sl%'", ['back\\slash']],
    ["title LIKE '%50%'", ['Sale 50% off']],
    ["title ILIKE '%SLASH%'", ['back\\slash']]
  ])('matches %s literally, apart from the % at its ends', async (condition, expected) => {
    const rows = await run(`SELECT title FROM courses WHERE ${condition} ORDER BY title`);

    expect(rows.map(([title]) => title).sort()).toEqual([...expected].sort());
  });

  it('divides as decimals, and reads <> as !=', async () => {
    const rows = await run("SELECT cost / 4 AS quarter FROM courses WHERE title <> 'plain' AND cost = 10;");

    expect(rows).toEqual([['2.5000000000000000']]);
  });

  it('groups and orders by an expression with bound values', async () => {
    const rows = await run(
      "SELECT date_trunc('year', created_at) AS year, count(*) AS n, round(avg(cost) / 3, 2) AS a FROM courses GROUP BY year HAVING count(*) > 1 ORDER BY n DESC"
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]![1]).toBe('5');
    expect(rows[0]![2]).toBe('6.67');
  });

  it('caps rows at the surface limit and skips OFFSET rows', async () => {
    expect(await run('SELECT title FROM courses LIMIT 1000', 2)).toHaveLength(2);
    expect(await run('SELECT title FROM courses ORDER BY cost LIMIT 2 OFFSET 3')).toEqual([
      ['Sale 50% off'],
      ['plain']
    ]);
  });

  it('binds a whole number compared with an integer column as an integer, so an index on the column is used', async () => {
    const rollback = new Error('rollback');
    const index = `dq_compile_cost_${suffix}`;
    const plans: string[] = [];

    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`CREATE INDEX ${sql.identifier(index)} ON public.course (cost)`);
        await tx.execute(sql`
          SELECT set_config('role', 'cio_query', true), set_config('cio.org_id', ${orgId}, true),
            set_config('enable_seqscan', 'off', true)
        `);
        for (const text of [
          'SELECT title FROM courses WHERE cost = 10',
          'SELECT title FROM courses WHERE cost = 10.0'
        ]) {
          const plan = Array.from(await tx.execute(sql`EXPLAIN ${compile(text).query}`)) as Array<
            Record<string, string>
          >;
          plans.push(plan.map((row) => row['QUERY PLAN']).join('\n'));
        }
        throw rollback;
      })
    ).rejects.toBe(rollback);

    expect(plans[0]).toContain(index);
    expect(plans[1]).not.toContain(index);
  });

  it('runs every function, operator and literal kind in Postgres', async () => {
    const queries = [
      "SELECT lower(title) AS l, upper(slug) AS u, coalesce(currency, 'USD') AS c, now() AS t FROM courses",
      "SELECT extract(year FROM created_at) AS y, extract(dow FROM created_at) AS d, created_at + INTERVAL '2 hours' AS later, now() - created_at AS age FROM courses",
      'SELECT count(DISTINCT course_id) AS n, min(title) AS a, max(created_at) AS b, sum(cost) AS s FROM courses',
      'SELECT CASE WHEN is_private THEN 1 WHEN cost > 5 THEN 2 ELSE 3 END AS k, -cost AS m, cost * 2 - 1 AS x FROM courses',
      "SELECT title FROM courses WHERE cost BETWEEN 1 AND 30 AND created_at NOT BETWEEN '2000-01-01' AND '2000-01-02' AND status IN ('ACTIVE', 'x') AND course_id NOT IN ('7c1e0a52-1f2b-4c3d-8e9f-0a1b2c3d4e5f') AND slug IS NOT NULL AND NOT is_private = TRUE",
      "SELECT c.title, e.role FROM courses c LEFT JOIN enrollments e ON e.course_id = c.course_id WHERE e.access_revoked_at IS NULL OR e.enrolled_at > now() - INTERVAL '1 day'",
      'SELECT p.name, count(m.cohort_id) AS cohorts FROM people p LEFT JOIN cohort_members m ON m.person_id = p.person_id GROUP BY p.name ORDER BY cohorts DESC, p.name',
      "SELECT round(score, 1) AS r FROM submissions WHERE submitted_at > '2024-01-01T10:00:00Z' AND status != 'Submitted'"
    ];

    for (const query of queries) {
      await expect(run(query), query).resolves.toBeInstanceOf(Array);
    }
  });

  it('runs SELECT * on every dataset', async () => {
    for (const dataset of DATA_QUERY_CATALOG) {
      await expect(run(`SELECT * FROM ${dataset.name}`), dataset.name).resolves.toBeInstanceOf(Array);
    }
  });
});
