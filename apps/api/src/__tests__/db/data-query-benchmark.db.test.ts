import { randomUUID } from 'node:crypto';
import { inArray, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { anchoredDataset, getDataQueryDataset, runDataQuery } from '@cio/db/queries/data-query';
import * as schema from '@cio/db/schema';

import { insertStandardSeedRows } from './seed-rows';

const enabled = Boolean(process.env.TEST_DATABASE_URL) && process.env.DATA_QUERY_BENCHMARK === '1';

const LEARNERS = 5_000;
const COURSES = 20;
const COURSES_PER_LEARNER = 4;
const EXERCISES_PER_COURSE = 10;
const SUBMISSIONS_PER_ENROLMENT = 5;
const RUNS = 30;
const P95_LIMIT_MS = 2_000;

const anchored = (name: string) => anchoredDataset(getDataQueryDataset(name)!);

/** Seeds one org with learners, courses, enrolments and submissions in a few set-based statements. */
async function seedOrg(orgId: string, tag: string) {
  await db.insert(schema.organization).values({ id: orgId, name: `Benchmark ${tag}`, siteName: `dq-bench-${tag}` });

  await db.execute(sql`
    WITH users AS (
      INSERT INTO "user" (name, email, email_verified)
      SELECT 'dq-bench-' || ${tag} || '-' || i, 'dq-bench-' || ${tag} || '-' || i || '@bench.test', true
      FROM generate_series(1, ${LEARNERS}) i
      RETURNING id, name, email
    ), profiles AS (
      INSERT INTO profile (id, fullname, username, email)
      SELECT id, name, name, email FROM users
      RETURNING id
    )
    INSERT INTO organizationmember (organization_id, profile_id, role_id, verified, status, created_at, last_active_at)
    SELECT ${orgId}, id, 3, true, 'ACTIVE', now() - random() * interval '365 days', now() - random() * interval '30 days'
    FROM profiles
  `);

  await db.execute(sql`
    WITH groups AS (
      INSERT INTO "group" (name, organization_id)
      SELECT 'dq-bench-' || ${tag} || '-' || i, ${orgId}::uuid FROM generate_series(1, ${COURSES}) i
      RETURNING id, name
    )
    INSERT INTO course (title, description, group_id, slug, status)
    SELECT name, '', id, name, 'ACTIVE' FROM groups
  `);

  await db.execute(sql`
    INSERT INTO exercise (title, course_id, "order", slug)
    SELECT 'Exercise ' || i, c.id, i, 'dq-bench-' || c.id || '-' || i
    FROM course c
    JOIN "group" g ON g.id = c.group_id
    CROSS JOIN generate_series(1, ${EXERCISES_PER_COURSE}) i
    WHERE g.organization_id = ${orgId}
  `);

  await db.execute(sql`
    INSERT INTO groupmember (group_id, profile_id, role_id)
    SELECT courses.group_id, members.profile_id, 3
    FROM (
      SELECT profile_id, row_number() OVER (ORDER BY profile_id) AS position
      FROM organizationmember WHERE organization_id = ${orgId}
    ) members
    CROSS JOIN generate_series(0, ${COURSES_PER_LEARNER - 1}) k
    JOIN (
      SELECT c.group_id, row_number() OVER (ORDER BY c.id) - 1 AS position
      FROM course c JOIN "group" g ON g.id = c.group_id WHERE g.organization_id = ${orgId}
    ) courses ON courses.position = (members.position + k * 5) % ${COURSES}
  `);

  await db.execute(sql`
    INSERT INTO submission (exercise_id, course_id, submitted_by, status_id, total, created_at)
    SELECT e.id, c.id, gm.id, 1 + floor(random() * 3)::int, floor(random() * 100)::int,
      now() - random() * interval '180 days'
    FROM groupmember gm
    JOIN "group" g ON g.id = gm.group_id
    JOIN course c ON c.group_id = gm.group_id
    JOIN exercise e ON e.course_id = c.id AND e."order" <= ${SUBMISSIONS_PER_ENROLMENT}
    WHERE g.organization_id = ${orgId}
  `);
}

async function removeOrg(orgId: string, tag: string) {
  const groups = db
    .select({ id: schema.group.id })
    .from(schema.group)
    .where(inArray(schema.group.organizationId, [orgId]));
  const courses = db.select({ id: schema.course.id }).from(schema.course).where(inArray(schema.course.groupId, groups));

  await db.delete(schema.submission).where(inArray(schema.submission.courseId, courses));
  await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courses));
  await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groups));
  await db.delete(schema.course).where(inArray(schema.course.groupId, groups));
  await db.delete(schema.group).where(inArray(schema.group.organizationId, [orgId]));
  await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, [orgId]));
  await db.delete(schema.organization).where(inArray(schema.organization.id, [orgId]));
  await db.execute(sql`DELETE FROM profile WHERE username LIKE ${`dq-bench-${tag}-%`}`);
  await db.execute(sql`DELETE FROM "user" WHERE name LIKE ${`dq-bench-${tag}-%`}`);
}

function percentile(sorted: number[], fraction: number) {
  return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
}

/**
 * Times each v1 view through `runDataQuery` on a seeded org of 5,000 learners, next to a second org of the same size,
 * and prints the plan of each. Opt in with `DATA_QUERY_BENCHMARK=1`.
 */
describe.skipIf(!enabled)('data query benchmark (database)', () => {
  const tag = randomUUID().slice(0, 8);
  const neighbourTag = randomUUID().slice(0, 8);
  const orgId = randomUUID();
  const neighbourId = randomUUID();
  let courseId = '';

  beforeAll(async () => {
    await insertStandardSeedRows();
    await seedOrg(orgId, tag);
    await seedOrg(neighbourId, neighbourTag);
    await db.execute(sql`ANALYZE organizationmember, profile, "group", course, exercise, groupmember, submission`);

    const [course] = Array.from(
      await db.execute(
        sql`SELECT c.id FROM course c JOIN "group" g ON g.id = c.group_id WHERE g.organization_id = ${orgId} LIMIT 1`
      )
    ) as Array<{ id: string }>;
    courseId = course.id;
  }, 600_000);

  afterAll(async () => {
    await removeOrg(orgId, tag);
    await removeOrg(neighbourId, neighbourTag);
  }, 600_000);

  it(`keeps every view under a p95 of ${P95_LIMIT_MS} ms`, async () => {
    const queries: Array<[string, SQL]> = [
      ['courses: first 1,000 rows', sql`SELECT * FROM ${anchored('courses')} t LIMIT 1000`],
      ['people: first 1,000 rows', sql`SELECT * FROM ${anchored('people')} t LIMIT 1000`],
      ['people: count active', sql`SELECT count(*) FROM ${anchored('people')} t WHERE t.status = 'ACTIVE'`],
      ['submissions: first 1,000 rows', sql`SELECT * FROM ${anchored('submissions')} t LIMIT 1000`],
      ['submissions: count all', sql`SELECT count(*) FROM ${anchored('submissions')} t`],
      [
        'submissions: score by course',
        sql`SELECT t.course_id, count(*), avg(t.score) FROM ${anchored('submissions')} t GROUP BY t.course_id`
      ],
      [
        'submissions: one course, latest 100',
        sql`SELECT * FROM ${anchored('submissions')} t WHERE t.course_id = ${courseId} ORDER BY t.submitted_at DESC LIMIT 100`
      ],
      [
        'submissions joined to people: top 50',
        sql`
          SELECT p.email, count(*) AS submissions
          FROM ${anchored('submissions')} s
          JOIN ${anchored('people')} p ON p.person_id = s.person_id
          GROUP BY p.email ORDER BY submissions DESC LIMIT 50
        `
      ]
    ];
    const report: Array<{ query: string; rows: number; p50: number; p95: number }> = [];

    for (const [label, query] of queries) {
      for (let warmup = 0; warmup < 3; warmup += 1) await runDataQuery(orgId, query);

      const timings: number[] = [];
      let rows = 0;
      for (let run = 0; run < RUNS; run += 1) {
        const startedAt = performance.now();
        rows = (await runDataQuery(orgId, query)).rows.length;
        timings.push(performance.now() - startedAt);
      }

      timings.sort((a, b) => a - b);
      report.push({
        query: label,
        rows,
        p50: Math.round(percentile(timings, 0.5)),
        p95: Math.round(percentile(timings, 0.95))
      });

      const plan = await runDataQuery(orgId, sql`EXPLAIN (ANALYZE, BUFFERS) ${query}`);
      console.log(`\n--- ${label}\n${plan.rows.map((row) => row['QUERY PLAN']).join('\n')}`);
    }

    console.table(report);

    expect(report.filter((entry) => entry.p95 > P95_LIMIT_MS)).toEqual([]);
  }, 600_000);
});
