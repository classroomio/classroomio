import { randomUUID } from 'node:crypto';
import { inArray, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  DATA_QUERY_CATALOG,
  anchoredDataset,
  createDataQueryDb,
  DataQueryError,
  getDataQueryDataset,
  runDataQuery,
  type DataQueryDataset
} from '@cio/db/queries/data-query';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

import { postgresErrorCode, rejectionOf, seededRandom } from './data-query-helpers';
import { insertStandardSeedRows } from './seed-rows';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type OrgKey = 'A' | 'B' | 'child';
type DatasetName = 'courses' | 'people' | 'submissions';

const SENTINEL_TEXT = '__ORG_';
const SENTINEL_NUMBER_MIN = 1_900_000_000;
const SENTINEL_NUMBER_MAX = SENTINEL_NUMBER_MIN + 1_000_000;
const SENTINEL_YEAR_BEFORE = 1910;
const GENERATED_QUERIES_PER_DATASET = 1_000;

/** The column that identifies a row of each dataset. */
const ROW_KEY: Record<DatasetName, string> = {
  courses: 'course_id',
  people: 'person_id',
  submissions: 'submission_id'
};

const dataset = (name: DatasetName): DataQueryDataset => getDataQueryDataset(name)!;
const anchored = (name: DatasetName) => anchoredDataset(dataset(name));
const rawView = (name: DatasetName) => sql`query_api.${sql.identifier(dataset(name).view)}`;

describe.skipIf(!shouldRun)('data query isolation (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: Record<OrgKey, string> = { A: randomUUID(), B: randomUUID(), child: randomUUID() };

  const created = {
    profiles: [] as string[],
    groups: [] as string[],
    courses: [] as string[],
    exercises: [] as string[],
    submissions: [] as string[]
  };

  /** Rows that belong to org B or to A's child org; every column they have is filled with a sentinel. */
  const foreignRows: Array<{ table: string; idColumn: string; id: string | number; prefix: string }> = [];
  const foreignUuids = new Set<string>();
  const sentinelColumns = new Set<string>();

  /** What org A must see, by dataset. */
  const expected: Record<DatasetName, Set<string>> = {
    courses: new Set(),
    people: new Set(),
    submissions: new Set()
  };

  const ids = {
    shared: '',
    studentA: '',
    courseA: '',
    courseB: '',
    courseChild: '',
    submissionSharedInB: ''
  };

  function own(org: OrgKey, table: string, idColumn: string, id: string | number) {
    if (org === 'A') return;

    foreignRows.push({ table, idColumn, id, prefix: org === 'B' ? 'B' : 'CHILD' });
    if (typeof id === 'string') foreignUuids.add(id);
  }

  async function createProfile(label: string, org: OrgKey | 'shared') {
    const name = `dq-${label}-${suffix}`;
    const email = `${name}@data-query.test`;
    const [userRow] = await db.insert(schema.user).values({ name, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: name, username: name, email });
    created.profiles.push(userRow.id);
    if (org !== 'shared') own(org, 'profile', 'id', userRow.id);

    return userRow.id;
  }

  async function addMember(
    org: OrgKey,
    profileId: string,
    roleId: number,
    status: 'ACTIVE' | 'DEACTIVATED' = 'ACTIVE'
  ) {
    const [member] = await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgIds[org], profileId, roleId, verified: true, status })
      .returning();
    own(org, 'organizationmember', 'id', member.id);
  }

  async function createCourse(org: OrgKey, title: string, options: { isPrivate?: boolean; isTemplate?: boolean } = {}) {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId: orgIds[org] }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({
        title,
        description: '',
        groupId: group.id,
        slug: `dq-${created.courses.length}-${suffix}`,
        status: 'ACTIVE',
        isPrivate: options.isPrivate ?? false,
        isTemplate: options.isTemplate ?? false
      })
      .returning();
    const [exercise] = await db
      .insert(schema.exercise)
      .values({ title: `${title} exercise`, courseId: course.id, order: 1, slug: `dq-exercise-${course.id}` })
      .returning();

    created.groups.push(group.id);
    created.courses.push(course.id);
    created.exercises.push(exercise.id);
    own(org, 'group', 'id', group.id);
    own(org, 'course', 'id', course.id);
    own(org, 'exercise', 'id', exercise.id);

    return { org, groupId: group.id, courseId: course.id, exerciseId: exercise.id };
  }

  type Course = Awaited<ReturnType<typeof createCourse>>;

  async function enrolAndSubmit(course: Course, profileId: string) {
    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId: course.groupId, profileId, roleId: ROLE.STUDENT })
      .returning();
    const [submission] = await db
      .insert(schema.submission)
      .values({
        exerciseId: course.exerciseId,
        courseId: course.courseId,
        submittedBy: member.id,
        statusId: 1,
        total: 7,
        feedback: 'Well done'
      })
      .returning();

    own(course.org, 'groupmember', 'id', member.id);
    own(course.org, 'submission', 'id', submission.id);
    created.submissions.push(submission.id);

    return submission.id;
  }

  async function columnsOf(table: string) {
    const result = await db.execute(sql`
      SELECT
        a.attname AS name,
        t.typname AS type,
        t.typcategory AS category,
        CASE WHEN t.typcategory = 'S' AND a.atttypmod > 4 THEN a.atttypmod - 4 END AS max_length,
        a.attgenerated <> '' OR a.attidentity <> '' OR EXISTS (
          SELECT 1 FROM pg_constraint c
          WHERE c.conrelid = a.attrelid AND c.contype IN ('p', 'f') AND a.attnum = ANY (c.conkey)
        ) AS is_key
      FROM pg_attribute a
      JOIN pg_type t ON t.oid = a.atttypid
      WHERE a.attrelid = format('%I.%I', 'public', ${table}::text)::regclass
        AND a.attnum > 0
        AND NOT a.attisdropped
    `);

    return Array.from(result) as Array<{
      name: string;
      type: string;
      category: string;
      max_length: number | null;
      is_key: boolean;
    }>;
  }

  /** Writes a unique sentinel into every column of every foreign row that can hold one. */
  async function fillForeignRowsWithSentinels() {
    let counter = 0;

    for (const row of foreignRows) {
      for (const column of await columnsOf(row.table)) {
        if (column.is_key) continue;

        counter += 1;
        const text = `${SENTINEL_TEXT}${row.prefix}_${row.table}_${column.name}_${counter}__`;
        let value: string | number | undefined;

        if (column.category === 'S') {
          value = column.max_length && text.length > column.max_length ? `${SENTINEL_TEXT}${counter}__` : text;
        } else if (column.category === 'N' && column.type !== 'int2') {
          value = SENTINEL_NUMBER_MIN + counter;
        } else if (column.category === 'D') {
          value = new Date(Date.UTC(1901, 0, 1) + counter * 60_000).toISOString();
        } else if (column.type === 'uuid') {
          value = randomUUID();
          foreignUuids.add(value);
        } else if (column.type === 'json' || column.type === 'jsonb') {
          value = JSON.stringify({ sentinel: text });
        }

        if (value === undefined) continue;

        try {
          await db.execute(sql`
            UPDATE ${sql.identifier('public')}.${sql.identifier(row.table)}
            SET ${sql.identifier(column.name)} = ${value}
            WHERE ${sql.identifier(row.idColumn)} = ${row.id}
          `);
          sentinelColumns.add(`${row.table}.${column.name}#${row.id}`);
        } catch {
          // A column whose type or constraint rejects the sentinel is reported by the coverage test.
        }
      }
    }
  }

  /** Every sentinel or foreign id found anywhere in `value`. */
  function foreignValuesIn(value: unknown, found: unknown[] = []): unknown[] {
    if (value === null || value === undefined || typeof value === 'boolean') return found;

    if (Array.isArray(value)) {
      for (const item of value) foreignValuesIn(item, found);
    } else if (typeof value === 'object' && !(value instanceof Date)) {
      for (const item of Object.values(value)) foreignValuesIn(item, found);
    } else {
      const text = value instanceof Date ? value.toISOString() : String(value);
      const number = Number(text);
      const year = /^\d{4}-\d{2}-\d{2}/.test(text) ? Number(text.slice(0, 4)) : undefined;

      if (
        text.includes(SENTINEL_TEXT) ||
        foreignUuids.has(text) ||
        (Number.isFinite(number) && number >= SENTINEL_NUMBER_MIN && number < SENTINEL_NUMBER_MAX) ||
        (year !== undefined && year < SENTINEL_YEAR_BEFORE)
      ) {
        found.push(value);
      }
    }

    return found;
  }

  async function asOrg(org: OrgKey, query: SQL) {
    return runDataQuery(orgIds[org], query);
  }

  async function keysOf(org: OrgKey, name: DatasetName, relation: SQL) {
    const result = await asOrg(org, sql`SELECT t.${sql.identifier(ROW_KEY[name])} AS key FROM ${relation} t`);

    return new Set(result.rows.map((row) => String(row.key)));
  }

  beforeAll(async () => {
    await insertStandardSeedRows();
    await db.insert(schema.organization).values([
      { id: orgIds.A, name: `Data query A ${suffix}`, siteName: `dq-a-${suffix}` },
      { id: orgIds.B, name: `Data query B ${suffix}`, siteName: `dq-b-${suffix}` }
    ]);
    await db.insert(schema.organization).values({
      id: orgIds.child,
      name: `Data query child ${suffix}`,
      siteName: `dq-child-${suffix}`,
      parentOrganizationId: orgIds.A
    });
    own('B', 'organization', 'id', orgIds.B);
    own('child', 'organization', 'id', orgIds.child);

    const adminA = await createProfile('admin-a', 'A');
    const studentA = await createProfile('student-a', 'A');
    const deactivatedA = await createProfile('deactivated-a', 'A');
    const shared = await createProfile('shared', 'shared');
    const studentB = await createProfile('student-b', 'B');
    const adminB = await createProfile('admin-b', 'B');
    const studentChild = await createProfile('student-child', 'child');
    ids.shared = shared;
    ids.studentA = studentA;

    await addMember('A', adminA, ROLE.ADMIN);
    await addMember('A', studentA, ROLE.STUDENT);
    await addMember('A', deactivatedA, ROLE.STUDENT, 'DEACTIVATED');
    await addMember('A', shared, ROLE.STUDENT);
    await addMember('B', shared, ROLE.STUDENT);
    await addMember('B', studentB, ROLE.STUDENT);
    await addMember('B', adminB, ROLE.ADMIN);
    await addMember('child', studentChild, ROLE.STUDENT);

    const sameTitle = `Data query shared title ${suffix}`;
    const courseA = await createCourse('A', sameTitle);
    const privateA = await createCourse('A', `Data query private ${suffix}`, { isPrivate: true });
    const templateA = await createCourse('A', `Data query template ${suffix}`, { isTemplate: true });
    const courseB = await createCourse('B', sameTitle);
    const courseChild = await createCourse('child', `Data query child ${suffix}`);
    ids.courseA = courseA.courseId;
    ids.courseB = courseB.courseId;
    ids.courseChild = courseChild.courseId;

    const sharedInA = await enrolAndSubmit(courseA, shared);
    const studentAInA = await enrolAndSubmit(courseA, studentA);
    const deactivatedInA = await enrolAndSubmit(courseA, deactivatedA);
    await enrolAndSubmit(courseA, studentB);
    await enrolAndSubmit(templateA, studentA);
    ids.submissionSharedInB = await enrolAndSubmit(courseB, shared);
    await enrolAndSubmit(courseB, studentB);
    await enrolAndSubmit(courseChild, studentChild);

    expected.courses = new Set([courseA.courseId, privateA.courseId]);
    expected.people = new Set([adminA, studentA, deactivatedA, shared]);
    expected.submissions = new Set([sharedInA, studentAInA, deactivatedInA]);

    await fillForeignRowsWithSentinels();
  }, 120_000);

  afterAll(async () => {
    await db.delete(schema.submission).where(inArray(schema.submission.id, created.submissions));
    await db.delete(schema.exercise).where(inArray(schema.exercise.id, created.exercises));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, created.groups));
    await db.delete(schema.course).where(inArray(schema.course.id, created.courses));
    await db.delete(schema.group).where(inArray(schema.group.id, created.groups));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, Object.values(orgIds)));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgIds.child]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgIds.A, orgIds.B]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, created.profiles));
    await db.delete(schema.user).where(inArray(schema.user.id, created.profiles));
  });

  it('gives every column of every org B and child-org row a unique sentinel, except booleans, enums and keys', async () => {
    const uncovered: string[] = [];
    let filled = 0;

    for (const row of foreignRows) {
      for (const column of await columnsOf(row.table)) {
        if (sentinelColumns.has(`${row.table}.${column.name}#${row.id}`)) filled += 1;
        else if (!column.is_key && column.category !== 'B' && column.category !== 'E') {
          uncovered.push(`${row.table}.${column.name} (${column.type})`);
        }
      }
    }

    expect(filled).toBeGreaterThan(100);
    expect([...new Set(uncovered)]).toEqual([]);
  });

  describe.each(['courses', 'people', 'submissions'] as const)('%s', (name) => {
    it.each([
      ['the view', () => rawView(name)],
      ['the anchored dataset', () => anchored(name)]
    ])('returns only org A rows from %s, with no foreign value', async (_label, relation) => {
      const result = await asOrg('A', sql`SELECT to_jsonb(t) AS row FROM ${relation()} t`);
      const keys = new Set(result.rows.map((row) => String((row.row as Record<string, unknown>)[ROW_KEY[name]])));

      expect(keys).toEqual(expected[name]);
      expect(foreignValuesIn(result.rows)).toEqual([]);
    });

    it('returns the same empty result for a foreign id as for an id that does not exist', async () => {
      const idColumns = dataset(name).columns.filter((column) => column.class === 'id');
      const missing = await asOrg(
        'A',
        sql`SELECT * FROM ${anchored(name)} t WHERE t.${sql.identifier(idColumns[0].name)} = ${randomUUID()}`
      );
      expect(missing.rows).toEqual([]);

      for (const column of idColumns) {
        for (const foreignId of foreignUuids) {
          const probe = await asOrg(
            'A',
            sql`SELECT * FROM ${anchored(name)} t WHERE t.${sql.identifier(column.name)} = ${foreignId}`
          );

          expect(probe).toEqual(missing);
        }
      }
    });
  });

  it.each([
    ['submissions with people', 'submissions', 'people', 'person_id'],
    ['submissions with courses', 'submissions', 'courses', 'course_id'],
    ['people left-joined to submissions', 'people', 'submissions', 'person_id'],
    ['courses left-joined to submissions', 'courses', 'submissions', 'course_id']
  ] as const)('joins %s without a foreign value', async (_label, left, right, key) => {
    const join = left === 'submissions' ? sql`JOIN` : sql`LEFT JOIN`;
    const result = await asOrg(
      'A',
      sql`
        SELECT to_jsonb(t) AS left_row, to_jsonb(u) AS right_row
        FROM ${anchored(left)} t
        ${join} ${anchored(right)} u ON u.${sql.identifier(key)} = t.${sql.identifier(key)}
      `
    );

    expect(result.rows.length).toBeGreaterThan(0);
    expect(foreignValuesIn(result.rows)).toEqual([]);
  });

  it(`never returns a foreign row from ${GENERATED_QUERIES_PER_DATASET} generated queries per dataset`, async () => {
    const random = seededRandom(1711);
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
    const foreignIds = [...foreignUuids];
    const valuesByType: Record<string, unknown[]> = {
      uuid: [...expected.courses, ...expected.people, ...expected.submissions, ...foreignIds, randomUUID()],
      text: ['ACTIVE', 'STUDENT', 'Submitted', `${SENTINEL_TEXT}B_course_title_1__`, ''],
      number: [0, 7, SENTINEL_NUMBER_MIN + 1],
      boolean: [true, false],
      timestamp: ['2000-01-01T00:00:00Z', '1901-01-01T00:01:00Z', new Date().toISOString()]
    };
    const failures: string[] = [];

    function predicate(alias: string, target: DataQueryDataset, depth: number): SQL {
      const column = pick(target.columns);
      const ref = sql`${sql.identifier(alias)}.${sql.identifier(column.name)}`;
      const value = () => pick(valuesByType[column.type]);
      const roll = random();

      if (depth > 0 && roll < 0.15) return sql`NOT (${predicate(alias, target, depth - 1)})`;
      if (depth > 0 && roll < 0.35) {
        return sql`(${predicate(alias, target, depth - 1)} OR ${predicate(alias, target, depth - 1)})`;
      }
      if (depth > 0 && roll < 0.5) {
        return sql`(${predicate(alias, target, depth - 1)} AND ${predicate(alias, target, depth - 1)})`;
      }
      if (roll < 0.62) return sql`${ref} IS NULL`;
      if (roll < 0.74) return sql`${ref} IS NOT NULL`;
      if (roll < 0.84) return sql`${ref} <> ${value()}`;
      if (roll < 0.92) return sql`${ref} IN (${value()}, ${value()})`;

      return sql`${ref} = ${value()}`;
    }

    for (const name of ['courses', 'people', 'submissions'] as const) {
      const target = dataset(name);
      const partners = DATA_QUERY_CATALOG.filter(
        (other) =>
          other.name !== name &&
          other.columns.some(
            (column) => column.class === 'id' && target.columns.some((own) => own.name === column.name)
          )
      );

      for (let index = 0; index < GENERATED_QUERIES_PER_DATASET; index += 1) {
        const partner = random() < 0.4 ? pick(partners) : undefined;
        const sharedKey = partner?.columns.find(
          (column) => column.class === 'id' && target.columns.some((own) => own.name === column.name)
        )?.name;
        const join =
          partner && sharedKey
            ? sql` LEFT JOIN ${anchoredDataset(partner)} u ON u.${sql.identifier(sharedKey)} = t.${sql.identifier(sharedKey)}`
            : sql``;
        let where = predicate('t', target, 3);
        if (partner) where = sql`(${where} ${random() < 0.5 ? sql`OR` : sql`AND`} ${predicate('u', partner, 2)})`;

        const query = sql`
            SELECT to_jsonb(t) AS left_row, ${partner ? sql`to_jsonb(u)` : sql`NULL::jsonb`} AS right_row
            FROM ${anchored(name)} t${join}
            WHERE ${where}
          `;
        const result = await asOrg('A', query);
        const leaked = foreignValuesIn(result.rows);
        const strayKeys = result.rows
          .map((row) => String((row.left_row as Record<string, unknown>)[ROW_KEY[name]]))
          .filter((key) => !expected[name].has(key));

        if (leaked.length > 0 || strayKeys.length > 0) failures.push(`${name} #${index}`);
      }
    }

    expect(failures).toEqual([]);
  }, 300_000);

  describe('database backstop', () => {
    it('cannot read any base table as cio_query', async () => {
      const silence = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const tables = Array.from(
        await db.execute(sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)
      ) as Array<{ name: string }>;
      const readable: string[] = [];

      try {
        for (const table of tables) {
          const error = await rejectionOf(
            asOrg('A', sql`SELECT 1 FROM ${sql.identifier('public')}.${sql.identifier(table.name)} LIMIT 1`)
          ).catch(() => undefined);

          if (postgresErrorCode(error) !== '42501') readable.push(table.name);
        }
      } finally {
        silence.mockRestore();
      }

      expect(tables.length).toBeGreaterThan(100);
      expect(readable).toEqual([]);
    });

    it("shows none of org A's rows from any view when the org is set to B", async () => {
      const keysAsB = async (query: SQL) => new Set((await asOrg('B', query)).rows.map((row) => String(row.key)));
      const visible = {
        courses: await keysOf('B', 'courses', rawView('courses')),
        people: await keysOf('B', 'people', rawView('people')),
        submissions: await keysOf('B', 'submissions', rawView('submissions')),
        access_courses: await keysAsB(sql`SELECT id AS key FROM query_api.access_courses`),
        access_members: await keysAsB(sql`SELECT profile_id AS key FROM query_api.access_members`)
      };
      const ownedByA = {
        courses: expected.courses,
        people: expected.people,
        submissions: expected.submissions,
        access_courses: expected.courses,
        access_members: expected.people
      };

      for (const [view, keys] of Object.entries(visible)) {
        const fromA = [...ownedByA[view as keyof typeof ownedByA]].filter((key) => keys.has(key) && key !== ids.shared);

        expect(fromA, view).toEqual([]);
      }
    });

    it("shows none of org A's data to its child org, and none of the child's to A", async () => {
      expect(await keysOf('child', 'courses', rawView('courses'))).toEqual(new Set([ids.courseChild]));
      expect((await keysOf('A', 'courses', rawView('courses'))).has(ids.courseChild)).toBe(false);
    });

    it('raises from every view when the org is not set, on a new and on a reused connection', async () => {
      const client = createDataQueryDb(process.env.TEST_DATABASE_URL!, { max: 1 });
      const views = [...DATA_QUERY_CATALOG.map((entry) => entry.view), 'access_courses', 'access_members'];

      async function errorCodeWithoutOrg(view: string) {
        const error = await rejectionOf(
          client.transaction(async (tx) => {
            await tx.execute(sql`SELECT set_config('role', 'cio_query', true)`);
            await tx.execute(sql`SELECT * FROM query_api.${sql.identifier(view)}`);
          })
        );

        return postgresErrorCode(error);
      }

      try {
        const onNewConnection: Array<string | undefined> = [];
        for (const view of views) onNewConnection.push(await errorCodeWithoutOrg(view));
        await runDataQuery(orgIds.A, sql`SELECT 1`, {}, client);
        const onReusedConnection: Array<string | undefined> = [];
        for (const view of views) onReusedConnection.push(await errorCodeWithoutOrg(view));

        // Never set on this connection: "unrecognized configuration parameter". Set once, then reset: "" is not a uuid.
        expect(onNewConnection).toEqual(views.map(() => '42704'));
        expect(onReusedConnection).toEqual(views.map(() => '22P02'));
      } finally {
        await client.$client.end();
      }
    });
  });

  describe('transaction', () => {
    async function sessionState(client: ReturnType<typeof createDataQueryDb>) {
      const result = await client.execute(sql`
        SELECT
          current_user AS "user",
          current_setting('cio.org_id', true) AS org_id,
          current_setting('statement_timeout') AS statement_timeout,
          current_setting('idle_in_transaction_session_timeout') AS idle_timeout,
          current_setting('work_mem') AS work_mem,
          current_setting('jit') AS jit,
          current_setting('transaction_read_only') AS read_only
      `);

      return Array.from(result)[0] as Record<string, string | null>;
    }

    it('runs read-only as cio_query with the org and limits set', async () => {
      const result = await asOrg(
        'A',
        sql`
          SELECT
            current_user AS "user",
            current_setting('transaction_read_only') AS read_only,
            current_setting('cio.org_id') AS org_id,
            current_setting('statement_timeout') AS statement_timeout,
            current_setting('work_mem') AS work_mem,
            current_setting('jit') AS jit
        `
      );

      expect(result).toEqual({
        columns: ['user', 'read_only', 'org_id', 'statement_timeout', 'work_mem', 'jit'],
        rows: [
          {
            user: 'cio_query',
            read_only: 'on',
            org_id: orgIds.A,
            statement_timeout: '5s',
            work_mem: '32MB',
            jit: 'off'
          }
        ]
      });
    });

    it('leaves nothing behind on the pooled connection, after success or failure', async () => {
      const silence = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const client = createDataQueryDb(process.env.TEST_DATABASE_URL!, { max: 1 });

      try {
        const before = await sessionState(client);
        await runDataQuery(orgIds.A, sql`SELECT * FROM query_api.courses`, {}, client);
        const afterSuccess = await sessionState(client);
        await rejectionOf(runDataQuery(orgIds.A, sql`SELECT 1 / 0`, {}, client));
        const afterFailure = await sessionState(client);

        expect(before.org_id).toBeNull();
        expect(afterSuccess).toEqual({ ...before, org_id: '' });
        expect(afterFailure).toEqual({ ...before, org_id: '' });
      } finally {
        silence.mockRestore();
        await client.$client.end();
      }
    });

    it('rejects a write: no write grant on the views, and a read-only transaction', async () => {
      const silence = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      try {
        const deleteError = await rejectionOf(asOrg('A', sql`DELETE FROM query_api.access_members`));
        const createError = await rejectionOf(asOrg('A', sql`CREATE TEMP TABLE data_query_write (id int)`));

        expect(postgresErrorCode(deleteError)).toBe('42501');
        expect(postgresErrorCode(createError)).toBe('25006');
      } finally {
        silence.mockRestore();
      }
    });

    it('hides Postgres error text from the message', async () => {
      const silence = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      try {
        const error = await rejectionOf(asOrg('A', sql`SELECT * FROM public.organization_api_key`));

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe('Data query failed');
        expect(postgresErrorCode(error)).toBe('42501');
      } finally {
        silence.mockRestore();
      }
    });

    it('cancels a slow query with QUERY_TIMEOUT and leaves no open transaction', async () => {
      let releaseLock!: () => void;
      let reportPid!: (pid: number) => void;
      const lockReleased = new Promise<void>((resolve) => (releaseLock = resolve));
      const lockHeld = new Promise<number>((resolve) => (reportPid = resolve));
      const holder = db.transaction(async (tx) => {
        await tx.execute(sql`LOCK TABLE course IN ACCESS EXCLUSIVE MODE`);
        const [row] = Array.from(await tx.execute(sql`SELECT pg_backend_pid() AS pid`)) as Array<{ pid: number }>;
        reportPid(Number(row.pid));
        await lockReleased;
      });
      const holderEndedEarly = holder.then(() => {
        throw new Error('The lock holder ended before taking the lock');
      });

      try {
        const holderPid = await Promise.race([lockHeld, holderEndedEarly]);
        const error = await rejectionOf(
          runDataQuery(orgIds.A, sql`SELECT * FROM query_api.courses`, { statementTimeoutMs: 200 })
        );

        expect(error).toBeInstanceOf(DataQueryError);
        expect((error as DataQueryError).code).toBe('QUERY_TIMEOUT');

        const [open] = Array.from(
          await db.execute(sql`
            SELECT count(*)::int AS count
            FROM pg_stat_activity
            WHERE datname = current_database()
              AND pid <> ${holderPid}
              AND state IN ('idle in transaction', 'idle in transaction (aborted)')
          `)
        ) as Array<{ count: number }>;
        expect(open.count).toBe(0);
      } finally {
        releaseLock();
        await holder;
      }
    });
  });

  it('drops the rows of a view that leaks them, through the anchor join', async () => {
    const rollback = new Error('rollback');
    const leaky: DataQueryDataset = { ...dataset('submissions'), view: 'leaky_submissions' };
    let outcome: { rawLeaks: number; anchoredKeys: Set<string>; anchoredLeaks: unknown[] } | undefined;

    const error = await rejectionOf(
      db.transaction(async (tx) => {
        await tx.execute(sql`
          CREATE VIEW query_api.leaky_submissions AS
          SELECT s.id AS submission_id, s.course_id, gm.profile_id AS person_id, s.total AS score
          FROM public.submission s
          JOIN public.groupmember gm ON gm.id = s.submitted_by
        `);
        await tx.execute(sql`GRANT SELECT ON query_api.leaky_submissions TO cio_query`);
        await tx.execute(
          sql`SELECT set_config('role', 'cio_query', true), set_config('cio.org_id', ${orgIds.A}, true)`
        );

        const raw = Array.from(
          await tx.execute(sql`SELECT to_jsonb(t) AS row FROM query_api.leaky_submissions t`)
        ) as Array<{ row: Record<string, unknown> }>;
        const kept = Array.from(
          await tx.execute(sql`SELECT to_jsonb(t) AS row FROM ${anchoredDataset(leaky)} t`)
        ) as Array<{ row: Record<string, unknown> }>;

        outcome = {
          rawLeaks: foreignValuesIn(raw).length,
          anchoredKeys: new Set(kept.map(({ row }) => String(row.submission_id))),
          anchoredLeaks: foreignValuesIn(kept)
        };
        throw rollback;
      })
    );

    expect(error).toBe(rollback);
    expect(outcome!.rawLeaks).toBeGreaterThan(0);
    expect(outcome!.anchoredKeys).toEqual(expected.submissions);
    expect(outcome!.anchoredLeaks).toEqual([]);
  });

  it("keeps the shared student's org B submission out of org A", async () => {
    const keys = await keysOf('A', 'submissions', anchored('submissions'));

    expect(keys.has(ids.submissionSharedInB)).toBe(false);
    expect((await keysOf('A', 'people', anchored('people'))).has(ids.shared)).toBe(true);
    expect((await keysOf('A', 'courses', anchored('courses'))).has(ids.courseB)).toBe(false);
  });
});
