import { randomUUID } from 'node:crypto';
import { inArray, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { compileDataQuery, DATA_QUERY_CATALOG, runDataQuery } from '@cio/db/queries/data-query';
import * as schema from '@cio/db/schema';
import type { DataQueryScope } from '@cio/utils/constants/data-query';
import { parseQuery, validateQuery } from '@cio/utils/query-language';

import { insertStandardSeedRows } from './seed-rows';

const enabled = Boolean(process.env.TEST_DATABASE_URL) && process.env.DATA_QUERY_BENCHMARK === '1';

const LEARNERS = 5_000;
const COURSES = 20;
const COURSES_PER_LEARNER = 4;
const SECTIONS_PER_COURSE = 2;
const LESSONS_PER_COURSE = 10;
const EXERCISES_PER_COURSE = 10;
const SUBMISSIONS_PER_ENROLMENT = 5;
const COMPLETED_LESSONS = 6;
const VIDEO_LESSONS = 3;
const ATTENDED_LESSONS = 4;
const COHORTS = 10;
const PATHS = 5;
const RUNS = 30;
const P95_LIMIT_MS = 2_000;
const PII: DataQueryScope[] = ['data:read', 'data:read:pii'];

/** Seeds one org with learners, courses and every per-learner row the views read, in a few set-based statements. */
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

  const courses = sql`(SELECT c.id FROM course c JOIN "group" g ON g.id = c.group_id WHERE g.organization_id = ${orgId})`;

  await db.execute(sql`
    INSERT INTO course_section (title, "order", course_id)
    SELECT 'Section ' || i, i, c.id FROM ${courses} c CROSS JOIN generate_series(1, ${SECTIONS_PER_COURSE}) i
  `);

  await db.execute(sql`
    INSERT INTO lesson (title, slug, "order", course_id, section_id)
    SELECT 'Lesson ' || i, 'dq-bench-' || c.id || '-' || i, i, c.id,
      (SELECT s.id FROM course_section s WHERE s.course_id = c.id ORDER BY s."order" LIMIT 1)
    FROM ${courses} c CROSS JOIN generate_series(1, ${LESSONS_PER_COURSE}) i
  `);

  await db.execute(sql`
    INSERT INTO exercise (title, course_id, "order", slug)
    SELECT 'Exercise ' || i, c.id, i, 'dq-bench-' || c.id || '-' || i
    FROM ${courses} c CROSS JOIN generate_series(1, ${EXERCISES_PER_COURSE}) i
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

  const enrolments = sql`(
    SELECT gm.id AS member_id, gm.profile_id, c.id AS course_id
    FROM groupmember gm JOIN course c ON c.group_id = gm.group_id JOIN "group" g ON g.id = gm.group_id
    WHERE g.organization_id = ${orgId}
  )`;

  await db.execute(sql`
    INSERT INTO course_enrollment_grant (groupmember_id, course_id, profile_id, source, revoked_at)
    SELECT e.member_id, e.course_id, e.profile_id, 'ADMIN_ADD',
      CASE WHEN random() < 0.1 THEN now() - random() * interval '90 days' END
    FROM ${enrolments} e
  `);

  await db.execute(sql`
    INSERT INTO submission (exercise_id, course_id, submitted_by, status_id, total, created_at)
    SELECT x.id, e.course_id, e.member_id, 1 + floor(random() * 3)::int, floor(random() * 100)::int,
      now() - random() * interval '180 days'
    FROM ${enrolments} e JOIN exercise x ON x.course_id = e.course_id AND x."order" <= ${SUBMISSIONS_PER_ENROLMENT}
  `);

  await db.execute(sql`
    INSERT INTO lesson_completion (lesson_id, profile_id, is_complete, updated_at)
    SELECT l.id, e.profile_id, random() < 0.9, now() - random() * interval '180 days'
    FROM ${enrolments} e JOIN lesson l ON l.course_id = e.course_id AND l."order" <= ${COMPLETED_LESSONS}
  `);

  await db.execute(sql`
    INSERT INTO lesson_video_progress (lesson_id, profile_id, asset_id, duration_seconds, watched_seconds, is_complete)
    SELECT l.id, e.profile_id, 'asset-' || l.id, 600, floor(random() * 600)::int, random() < 0.5
    FROM ${enrolments} e JOIN lesson l ON l.course_id = e.course_id AND l."order" <= ${VIDEO_LESSONS}
  `);

  await db.execute(sql`
    INSERT INTO group_attendance (course_id, lesson_id, student_id, is_present)
    SELECT e.course_id, l.id, e.member_id, random() < 0.8
    FROM ${enrolments} e JOIN lesson l ON l.course_id = e.course_id AND l."order" <= ${ATTENDED_LESSONS}
  `);

  await db.execute(sql`
    INSERT INTO course_completion_record (course_id, group_member_id, profile_id, due_date, status, score, completed_at)
    SELECT e.course_id, e.member_id, e.profile_id, now() + interval '90 days',
      CASE WHEN random() < 0.5 THEN 'completed' ELSE 'in_progress' END, floor(random() * 100)::int,
      now() - random() * interval '90 days'
    FROM ${enrolments} e
  `);

  await db.execute(sql`
    INSERT INTO course_certificate_issue (course_id, profile_id, course_completion_record_id, cycle_number)
    SELECT r.course_id, r.profile_id, r.id, 1
    FROM course_completion_record r
    WHERE r.status = 'completed' AND r.course_id IN ${courses}
  `);

  await db.execute(sql`
    WITH cohorts AS (
      INSERT INTO cohort (organization_id, name)
      SELECT ${orgId}::uuid, 'dq-bench-' || ${tag} || '-' || i FROM generate_series(1, ${COHORTS}) i
      RETURNING id
    ), numbered AS (
      SELECT id, row_number() OVER (ORDER BY id) - 1 AS position FROM cohorts
    ), course_rows AS (
      SELECT id, row_number() OVER (ORDER BY id) - 1 AS position FROM ${courses} c
    )
    INSERT INTO cohort_course (cohort_id, course_id)
    SELECT n.id, c.id FROM numbered n JOIN course_rows c ON c.position % ${COHORTS} = n.position
  `);

  await db.execute(sql`
    INSERT INTO cohort_member (cohort_id, profile_id, role_id)
    SELECT cohorts.id, members.profile_id, 3
    FROM (
      SELECT profile_id, row_number() OVER (ORDER BY profile_id) AS position
      FROM organizationmember WHERE organization_id = ${orgId}
    ) members
    JOIN (
      SELECT id, row_number() OVER (ORDER BY id) - 1 AS position FROM cohort WHERE organization_id = ${orgId}
    ) cohorts ON cohorts.position = members.position % ${COHORTS}
  `);

  await db.execute(sql`
    INSERT INTO learning_path (organization_id, name, public_id, slug, description)
    SELECT ${orgId}::uuid, 'Path ' || i, left(md5(random()::text), 8), 'dq-bench-' || ${tag} || '-' || i, ''
    FROM generate_series(1, ${PATHS}) i
  `);

  await db.execute(sql`
    INSERT INTO learning_path_member (learning_path_id, profile_id, role_id, progress_percent)
    SELECT paths.id, members.profile_id, 3, floor(random() * 100)::int
    FROM (
      SELECT profile_id, row_number() OVER (ORDER BY profile_id) AS position
      FROM organizationmember WHERE organization_id = ${orgId}
    ) members
    JOIN (
      SELECT id, row_number() OVER (ORDER BY id) - 1 AS position FROM learning_path WHERE organization_id = ${orgId}
    ) paths ON paths.position = members.position % ${PATHS}
  `);
}

async function removeOrg(orgId: string, tag: string) {
  const groups = db
    .select({ id: schema.group.id })
    .from(schema.group)
    .where(inArray(schema.group.organizationId, [orgId]));
  const courses = db.select({ id: schema.course.id }).from(schema.course).where(inArray(schema.course.groupId, groups));
  const lessons = db
    .select({ id: schema.lesson.id })
    .from(schema.lesson)
    .where(inArray(schema.lesson.courseId, courses));

  await db.delete(schema.learningPath).where(inArray(schema.learningPath.organizationId, [orgId]));
  await db.delete(schema.cohort).where(inArray(schema.cohort.organizationId, [orgId]));
  await db.delete(schema.courseCertificateIssue).where(inArray(schema.courseCertificateIssue.courseId, courses));
  await db.delete(schema.courseCompletionRecord).where(inArray(schema.courseCompletionRecord.courseId, courses));
  await db.delete(schema.courseEnrollmentGrant).where(inArray(schema.courseEnrollmentGrant.courseId, courses));
  await db.delete(schema.groupAttendance).where(inArray(schema.groupAttendance.courseId, courses));
  await db.delete(schema.lessonVideoProgress).where(inArray(schema.lessonVideoProgress.lessonId, lessons));
  await db.delete(schema.lessonCompletion).where(inArray(schema.lessonCompletion.lessonId, lessons));
  await db.delete(schema.submission).where(inArray(schema.submission.courseId, courses));
  await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courses));
  await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courses));
  await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courses));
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

function compile(text: string): SQL {
  const validated = validateQuery(parseQuery(text), { catalog: DATA_QUERY_CATALOG, scopes: PII, maxRows: 1000 });

  return compileDataQuery(validated, { maxRows: 1000 }).query;
}

/**
 * Times compiled CIOQL on every view through `runDataQuery`, on a seeded org of 5,000 learners next to a second org of
 * the same size, and prints the plan of each. Opt in with `DATA_QUERY_BENCHMARK=1`.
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
    // Vacuumed as well: right after a bulk insert, autovacuum and hint-bit writes make timings swing by seconds.
    await db.execute(sql`VACUUM ANALYZE`);

    const [course] = Array.from(
      await db.execute(
        sql`SELECT c.id FROM course c JOIN "group" g ON g.id = c.group_id WHERE g.organization_id = ${orgId} LIMIT 1`
      )
    ) as Array<{ id: string }>;
    courseId = course.id;
  }, 900_000);

  afterAll(async () => {
    await removeOrg(orgId, tag);
    await removeOrg(neighbourId, neighbourTag);
  }, 900_000);

  it(`keeps every view under a p95 of ${P95_LIMIT_MS} ms`, async () => {
    const queries: Array<[string, string]> = [
      ...DATA_QUERY_CATALOG.flatMap(
        ({ name }): Array<[string, string]> => [
          [`${name}: first 1,000 rows`, `SELECT * FROM ${name} LIMIT 1000`],
          [`${name}: count`, `SELECT count(*) AS n FROM ${name}`]
        ]
      ),
      ['people: count active', `SELECT count(*) AS n FROM people WHERE status = 'ACTIVE'`],
      [
        'submissions: score by course',
        'SELECT course_id, count(*) AS n, avg(score) AS score FROM submissions GROUP BY course_id'
      ],
      [
        'submissions: one course, latest 100',
        `SELECT * FROM submissions WHERE course_id = '${courseId}' ORDER BY submitted_at DESC LIMIT 100`
      ],
      [
        'submissions joined to people: top 50',
        `SELECT p.email, count(*) AS total FROM submissions s JOIN people p ON p.person_id = s.person_id
         GROUP BY p.email ORDER BY total DESC LIMIT 50`
      ],
      [
        'enrollments joined to courses: revoked by course',
        `SELECT c.title, count(*) AS revoked FROM enrollments e JOIN courses c ON c.course_id = e.course_id
         WHERE e.access_revoked_at IS NOT NULL GROUP BY c.title`
      ],
      [
        'lesson_completions: completed by course',
        'SELECT course_id, count(*) AS done FROM lesson_completions WHERE is_complete = true GROUP BY course_id'
      ],
      [
        'video_progress: average watch by lesson',
        'SELECT lesson_id, avg(watched_seconds / duration_seconds) AS watched FROM video_progress GROUP BY lesson_id'
      ],
      [
        'attendance joined to lessons: present by lesson',
        `SELECT l.title, count(*) AS present FROM attendance a JOIN lessons l ON l.lesson_id = a.lesson_id
         WHERE a.is_present = true GROUP BY l.title`
      ],
      [
        'course_completions joined to people: completed, latest 100',
        `SELECT p.email, cc.completed_at FROM course_completions cc JOIN people p ON p.person_id = cc.person_id
         WHERE cc.status = 'completed' ORDER BY cc.completed_at DESC LIMIT 100`
      ],
      [
        'cohort_members joined to cohorts and people',
        `SELECT c.name, count(*) AS members FROM cohort_members m JOIN cohorts c ON c.cohort_id = m.cohort_id
         JOIN people p ON p.person_id = m.person_id GROUP BY c.name`
      ],
      [
        'path_members joined to learning_paths: average progress',
        `SELECT lp.name, avg(m.progress_percent) AS progress FROM path_members m
         JOIN learning_paths lp ON lp.path_id = m.path_id GROUP BY lp.name`
      ]
    ];
    const report: Array<{ query: string; rows: number; p50: number; p95: number }> = [];

    for (const [label, text] of queries) {
      const query = compile(text);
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

    expect(report.filter((entry) => entry.rows === 0).map((entry) => entry.query)).toEqual([]);
    expect(report.filter((entry) => entry.p95 > P95_LIMIT_MS)).toEqual([]);
  }, 1_800_000);
});
