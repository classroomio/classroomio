import { randomUUID } from 'node:crypto';
import { inArray, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import {
  DATA_QUERY_ACCESS_VIEWS,
  DATA_QUERY_CATALOG,
  anchoredDataset,
  compileDataQuery,
  createDataQueryDb,
  DataQueryError,
  getDataQueryDataset,
  runDataQuery,
  type DataQueryDataset
} from '@cio/db/queries/data-query';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import type { DataQueryScope } from '@cio/utils/constants/data-query';
import { parseQuery, validateQuery, type ValidatedQuery } from '@cio/utils/query-language';

import { createQueryGenerator, type GeneratorValues } from '../data-query-generator';
import { postgresErrorCode, rejectionOf } from './data-query-helpers';
import { insertStandardSeedRows } from './seed-rows';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type OrgKey = 'A' | 'B' | 'child';
type Anchors = { course?: string; member?: string; cohort?: string; path?: string };

const SENTINEL_TEXT = '__ORG_';
const SENTINEL_NUMBER_MIN = 1_900_000_000;
const SENTINEL_NUMBER_MAX = SENTINEL_NUMBER_MIN + 1_000_000;
const SENTINEL_YEAR_BEFORE = 1910;
const GENERATED_QUERIES_PER_DATASET = 1_000;
const CONCURRENT_QUERIES = 8;
const PII: DataQueryScope[] = ['data:read', 'data:read:pii'];

/** The columns that identify a row of each dataset. */
const ROW_KEY: Record<string, string[]> = {
  courses: ['course_id'],
  sections: ['section_id'],
  lessons: ['lesson_id'],
  exercises: ['exercise_id'],
  people: ['person_id'],
  enrollments: ['course_id', 'person_id'],
  lesson_completions: ['lesson_id', 'person_id'],
  video_progress: ['lesson_id', 'person_id', 'video_id'],
  submissions: ['submission_id'],
  attendance: ['lesson_id', 'person_id'],
  certificates: ['certificate_id'],
  course_completions: ['course_id', 'person_id'],
  cohorts: ['cohort_id'],
  cohort_courses: ['cohort_id', 'course_id'],
  cohort_members: ['cohort_id', 'person_id'],
  learning_paths: ['path_id'],
  path_members: ['path_id', 'person_id']
};
const DATASETS = DATA_QUERY_CATALOG.map((entry) => entry.name);

const dataset = (name: string): DataQueryDataset => getDataQueryDataset(name)!;
const anchored = (name: string) => anchoredDataset(dataset(name));
const rawView = (name: string) => sql`query_api.${sql.identifier(dataset(name).view)}`;
const keyOf = (name: string, row: Record<string, unknown>) =>
  ROW_KEY[name]!.map((column) => String(row[column])).join('|');

describe.skipIf(!shouldRun)('data query isolation (database)', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgIds: Record<OrgKey, string> = { A: randomUUID(), B: randomUUID(), child: randomUUID() };

  const created = {
    profiles: [] as string[],
    groups: [] as string[],
    courses: [] as string[],
    cohorts: [] as string[],
    paths: [] as string[]
  };

  /** Rows org A must not see; every column they have is filled with a sentinel. */
  const foreignRows: Array<{ table: string; idColumn: string; id: string | number; prefix: string }> = [];
  const foreignUuids = new Set<string>();
  /** Sentinels too short for the prefix, for columns such as varchar(8). */
  const foreignTexts = new Set<string>();
  const sentinelColumns = new Set<string>();

  /** What org A may see: the access sets, and the rows of each dataset. */
  const visibleToA = {
    course: new Set<string>(),
    member: new Set<string>(),
    cohort: new Set<string>(),
    path: new Set<string>()
  };
  const expected: Record<string, Set<string>> = Object.fromEntries(DATASETS.map((name) => [name, new Set<string>()]));

  const ids = {
    shared: '',
    studentA: '',
    deactivatedA: '',
    adminA: '',
    courseA: '',
    courseB: '',
    courseChild: '',
    cohortChild: '',
    pathChild: '',
    submissionSharedInB: ''
  };

  const isVisible = (anchors: Anchors) =>
    (Object.entries(anchors) as Array<[keyof Anchors, string]>).every(([kind, id]) => visibleToA[kind].has(id));

  /** Records a row: org A expects it if it is A's and every anchor is visible to A; otherwise it gets sentinels. */
  function place(
    org: OrgKey,
    row: { dataset?: string; key?: string; anchors: Anchors },
    table: string,
    id: string | number
  ) {
    if (org === 'A' && isVisible(row.anchors)) {
      if (row.dataset) expected[row.dataset]!.add(row.key!);
      return;
    }

    foreignRows.push({ table, idColumn: 'id', id, prefix: org === 'A' ? 'X' : org === 'B' ? 'B' : 'CHILD' });
    if (typeof id === 'string') foreignUuids.add(id);
  }

  async function createProfile(label: string, org: OrgKey | 'shared') {
    const name = `dq-${label}-${suffix}`;
    const email = `${name}@data-query.test`;
    const [userRow] = await db.insert(schema.user).values({ name, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: name, username: name, email });
    created.profiles.push(userRow.id);
    if (org !== 'shared' && org !== 'A') place(org, { anchors: {} }, 'profile', userRow.id);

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
    if (org === 'A') visibleToA.member.add(profileId);
    place(org, { dataset: 'people', key: profileId, anchors: { member: profileId } }, 'organizationmember', member.id);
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
    created.groups.push(group.id);
    created.courses.push(course.id);
    if (org === 'A' && !options.isTemplate) visibleToA.course.add(course.id);

    const [section] = await db
      .insert(schema.courseSection)
      .values({ title: `${title} section`, order: 1, courseId: course.id })
      .returning();
    const [lesson] = await db
      .insert(schema.lesson)
      .values({
        title: `${title} lesson`,
        slug: `dq-lesson-${course.id}`,
        order: 1,
        courseId: course.id,
        sectionId: section.id
      })
      .returning();
    const [exercise] = await db
      .insert(schema.exercise)
      .values({
        title: `${title} exercise`,
        courseId: course.id,
        sectionId: section.id,
        order: 1,
        slug: `dq-exercise-${course.id}`
      })
      .returning();

    const anchors = { course: course.id };
    if (org !== 'A') place(org, { anchors: {} }, 'group', group.id);
    place(org, { dataset: 'courses', key: course.id, anchors }, 'course', course.id);
    place(org, { dataset: 'sections', key: section.id, anchors }, 'course_section', section.id);
    place(org, { dataset: 'lessons', key: lesson.id, anchors }, 'lesson', lesson.id);
    place(org, { dataset: 'exercises', key: exercise.id, anchors }, 'exercise', exercise.id);

    return { org, groupId: group.id, courseId: course.id, lessonId: lesson.id, exerciseId: exercise.id };
  }

  type Course = Awaited<ReturnType<typeof createCourse>>;

  /** Enrols a person with every kind of per-learner row: grant, submission, progress, attendance, completion, certificate. */
  async function enrol(course: Course, profileId: string, options: { roleId?: number; revokedAt?: string } = {}) {
    const org = course.org;
    const roleId = options.roleId ?? ROLE.STUDENT;
    const anchors = { course: course.courseId, member: profileId };
    const personKey = `${course.courseId}|${profileId}`;
    const lessonKey = `${course.lessonId}|${profileId}`;

    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId: course.groupId, profileId, roleId })
      .returning();
    place(org, { dataset: 'enrollments', key: personKey, anchors }, 'groupmember', member.id);
    if (roleId !== ROLE.STUDENT) return { member: member.id };

    const [grant] = await db
      .insert(schema.courseEnrollmentGrant)
      .values({
        groupmemberId: member.id,
        courseId: course.courseId,
        profileId,
        source: 'ADMIN_ADD',
        revokedAt: options.revokedAt ?? null
      })
      .returning();
    place(org, { anchors }, 'course_enrollment_grant', grant.id);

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
    place(org, { dataset: 'submissions', key: submission.id, anchors }, 'submission', submission.id);

    const [completion] = await db
      .insert(schema.lessonCompletion)
      .values({ lessonId: course.lessonId, profileId, isComplete: true })
      .returning();
    place(org, { dataset: 'lesson_completions', key: lessonKey, anchors }, 'lesson_completion', completion.id);

    const [progress] = await db
      .insert(schema.lessonVideoProgress)
      .values({
        lessonId: course.lessonId,
        profileId,
        assetId: `asset-${suffix}`,
        durationSeconds: 60,
        watchedSeconds: 30
      })
      .returning();
    place(
      org,
      { dataset: 'video_progress', key: `${lessonKey}|asset-${suffix}`, anchors },
      'lesson_video_progress',
      progress.id
    );

    const [attendance] = await db
      .insert(schema.groupAttendance)
      .values({ courseId: course.courseId, lessonId: course.lessonId, studentId: member.id, isPresent: true })
      .returning();
    place(org, { dataset: 'attendance', key: lessonKey, anchors }, 'group_attendance', attendance.id);

    const [record] = await db
      .insert(schema.courseCompletionRecord)
      .values({
        courseId: course.courseId,
        groupMemberId: member.id,
        profileId,
        dueDate: '2030-01-01T00:00:00Z',
        status: 'completed',
        score: 90
      })
      .returning();
    place(org, { dataset: 'course_completions', key: personKey, anchors }, 'course_completion_record', record.id);

    const [certificate] = await db
      .insert(schema.courseCertificateIssue)
      .values({ courseId: course.courseId, profileId, courseCompletionRecordId: record.id, cycleNumber: 1 })
      .returning();
    place(org, { dataset: 'certificates', key: certificate.id, anchors }, 'course_certificate_issue', certificate.id);

    return { member: member.id, submission: submission.id };
  }

  async function createCohort(org: OrgKey, courses: Course[], members: string[]) {
    const [cohort] = await db
      .insert(schema.cohort)
      .values({ organizationId: orgIds[org], name: `Cohort ${org} ${suffix}` })
      .returning();
    created.cohorts.push(cohort.id);
    if (org === 'A') visibleToA.cohort.add(cohort.id);
    place(org, { dataset: 'cohorts', key: cohort.id, anchors: { cohort: cohort.id } }, 'cohort', cohort.id);

    for (const course of courses) {
      const [row] = await db
        .insert(schema.cohortCourse)
        .values({ cohortId: cohort.id, courseId: course.courseId })
        .returning();
      const anchors = { cohort: cohort.id, course: course.courseId };
      place(
        org,
        { dataset: 'cohort_courses', key: `${cohort.id}|${course.courseId}`, anchors },
        'cohort_course',
        row.id
      );
    }
    for (const profileId of members) {
      const [row] = await db
        .insert(schema.cohortMember)
        .values({ cohortId: cohort.id, profileId, roleId: ROLE.STUDENT })
        .returning();
      const anchors = { cohort: cohort.id, member: profileId };
      place(org, { dataset: 'cohort_members', key: `${cohort.id}|${profileId}`, anchors }, 'cohort_member', row.id);
    }

    return cohort.id;
  }

  async function createPath(org: OrgKey, members: string[]) {
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        organizationId: orgIds[org],
        name: `Path ${org} ${suffix}`,
        publicId: randomUUID().slice(0, 8),
        slug: `dq-path-${org}-${suffix}`,
        description: ''
      })
      .returning();
    created.paths.push(path.id);
    if (org === 'A') visibleToA.path.add(path.id);
    place(org, { dataset: 'learning_paths', key: path.id, anchors: { path: path.id } }, 'learning_path', path.id);

    for (const profileId of members) {
      const [row] = await db
        .insert(schema.learningPathMember)
        .values({ learningPathId: path.id, profileId, roleId: ROLE.STUDENT, progressPercent: 50 })
        .returning();
      const anchors = { path: path.id, member: profileId };
      place(org, { dataset: 'path_members', key: `${path.id}|${profileId}`, anchors }, 'learning_path_member', row.id);
    }

    return path.id;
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
          const short = `${SENTINEL_TEXT}${counter}__`;
          if (!column.max_length || text.length <= column.max_length) value = text;
          else if (short.length <= column.max_length) value = short;
          else {
            value = `~${counter.toString(36)}`.slice(0, column.max_length);
            foreignTexts.add(value);
          }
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
        foreignTexts.has(text) ||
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

  async function keysOf(org: OrgKey, name: string, relation: SQL) {
    const result = await asOrg(org, sql`SELECT to_jsonb(t) AS row FROM ${relation} t`);

    return new Set(result.rows.map((row) => keyOf(name, row.row as Record<string, unknown>)));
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
    place('B', { anchors: {} }, 'organization', orgIds.B);
    place('child', { anchors: {} }, 'organization', orgIds.child);

    const adminA = await createProfile('admin-a', 'A');
    const studentA = await createProfile('student-a', 'A');
    const deactivatedA = await createProfile('deactivated-a', 'A');
    const shared = await createProfile('shared', 'shared');
    const studentB = await createProfile('student-b', 'B');
    const adminB = await createProfile('admin-b', 'B');
    const studentChild = await createProfile('student-child', 'child');
    Object.assign(ids, { shared, studentA, deactivatedA, adminA });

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
    Object.assign(ids, { courseA: courseA.courseId, courseB: courseB.courseId, courseChild: courseChild.courseId });

    await enrol(courseA, shared);
    await enrol(courseA, studentA);
    await enrol(courseA, deactivatedA, { revokedAt: '2026-03-01T10:00:00Z' });
    await enrol(courseA, adminA, { roleId: ROLE.TUTOR });
    await enrol(courseA, studentB);
    await enrol(privateA, studentA);
    await enrol(templateA, studentA);
    ids.submissionSharedInB = (await enrol(courseB, shared)).submission!;
    await enrol(courseB, studentB);
    await enrol(courseChild, studentChild);

    // A's cohort and path also hold B's course and B's student, which A must never see through them.
    await createCohort('A', [courseA, courseB], [studentA, shared, studentB]);
    await createCohort('B', [courseB], [shared, studentB]);
    ids.cohortChild = await createCohort('child', [courseChild], [studentChild]);
    await createPath('A', [studentA, studentB]);
    await createPath('B', [shared]);
    ids.pathChild = await createPath('child', [studentChild]);

    await fillForeignRowsWithSentinels();
  }, 180_000);

  afterAll(async () => {
    await db.delete(schema.learningPath).where(inArray(schema.learningPath.id, created.paths));
    await db.delete(schema.cohort).where(inArray(schema.cohort.id, created.cohorts));
    await db.delete(schema.groupAttendance).where(inArray(schema.groupAttendance.courseId, created.courses));
    await db.delete(schema.submission).where(inArray(schema.submission.courseId, created.courses));
    await db.delete(schema.lessonCompletion).where(inArray(schema.lessonCompletion.profileId, created.profiles));
    await db.delete(schema.lessonVideoProgress).where(inArray(schema.lessonVideoProgress.profileId, created.profiles));
    await db
      .delete(schema.courseCertificateIssue)
      .where(inArray(schema.courseCertificateIssue.courseId, created.courses));
    await db
      .delete(schema.courseCompletionRecord)
      .where(inArray(schema.courseCompletionRecord.courseId, created.courses));
    await db
      .delete(schema.courseEnrollmentGrant)
      .where(inArray(schema.courseEnrollmentGrant.courseId, created.courses));
    await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, created.courses));
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, created.courses));
    await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, created.courses));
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

  it('knows the row key of every dataset', () => {
    expect(Object.keys(ROW_KEY).sort()).toEqual([...DATASETS].sort());
  });

  it('gives every column of every row A must not see a unique sentinel, except booleans, enums and keys', async () => {
    const uncovered: string[] = [];
    const tables = new Set<string>();
    let filled = 0;

    for (const row of foreignRows) {
      tables.add(row.table);
      for (const column of await columnsOf(row.table)) {
        if (sentinelColumns.has(`${row.table}.${column.name}#${row.id}`)) filled += 1;
        else if (!column.is_key && column.category !== 'B' && column.category !== 'E') {
          uncovered.push(`${row.table}.${column.name} (${column.type})`);
        }
      }
    }

    expect(filled).toBeGreaterThan(500);
    expect([...new Set(uncovered)]).toEqual([]);
    expect([...tables].sort()).toEqual(
      expect.arrayContaining([
        'cohort',
        'cohort_course',
        'cohort_member',
        'course',
        'course_certificate_issue',
        'course_completion_record',
        'course_enrollment_grant',
        'course_section',
        'exercise',
        'group_attendance',
        'groupmember',
        'learning_path',
        'learning_path_member',
        'lesson',
        'lesson_completion',
        'lesson_video_progress',
        'organizationmember',
        'submission'
      ])
    );
  });

  describe.each(DATASETS)('%s', (name) => {
    it.each([
      ['the view', () => rawView(name)],
      ['the anchored dataset', () => anchored(name)]
    ])('returns only org A rows from %s, with no foreign value', async (_label, relation) => {
      const result = await asOrg('A', sql`SELECT to_jsonb(t) AS row FROM ${relation()} t`);
      const keys = new Set(result.rows.map((row) => keyOf(name, row.row as Record<string, unknown>)));

      expect(expected[name]!.size).toBeGreaterThan(0);
      expect(keys).toEqual(expected[name]);
      expect(foreignValuesIn(result.rows)).toEqual([]);
    });

    it('returns the same empty result for every foreign id as for an id that does not exist', async () => {
      const idColumns = dataset(name).columns.filter((column) => column.class === 'id');
      const missing = await asOrg(
        'A',
        sql`SELECT * FROM ${anchored(name)} t WHERE t.${sql.identifier(idColumns[0]!.name)} = ${randomUUID()}`
      );
      expect(missing.rows).toEqual([]);

      for (const column of idColumns) {
        const probe = await asOrg(
          'A',
          sql`SELECT * FROM ${anchored(name)} t WHERE t.${sql.identifier(column.name)} IN ${[...foreignUuids]}`
        );

        expect(probe, column.name).toEqual(missing);
      }
    });
  });

  it("shows when a student's access was revoked, and never for a tutor", async () => {
    const result = await asOrg(
      'A',
      sql`SELECT person_id, role, access_revoked_at FROM ${anchored('enrollments')} t WHERE t.course_id = ${ids.courseA}`
    );
    const byPerson = new Map(result.rows.map((row) => [row.person_id, row]));

    expect(new Date(String(byPerson.get(ids.deactivatedA)?.access_revoked_at)).toISOString()).toBe(
      '2026-03-01T10:00:00.000Z'
    );
    expect(byPerson.get(ids.studentA)?.access_revoked_at).toBeNull();
    expect(byPerson.get(ids.adminA)).toMatchObject({ role: 'TUTOR', access_revoked_at: null });
  });

  it(`never returns a foreign row or value from ${GENERATED_QUERIES_PER_DATASET} compiled queries per dataset, with joins`, async () => {
    const generator = createQueryGenerator(1711);
    const foreignIds = [...foreignUuids];
    const ownIds = Object.values(expected)
      .flatMap((keys) => [...keys].flatMap((key) => key.split('|')))
      .filter((part) => /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(part));
    const values: GeneratorValues = {
      uuid: [...ownIds, ...foreignIds, randomUUID()],
      text: ['ACTIVE', 'STUDENT', 'Submitted', `${SENTINEL_TEXT}B_course_title_1__`, "O'Brien", '%_\\', ''],
      number: [0, 7, 50, 2.5, SENTINEL_NUMBER_MIN + 1],
      timestamp: ['2000-01-01', '1901-01-01T00:01:00Z', '2026-03-01T10:00:00Z']
    };
    const failures: string[] = [];
    let joined = 0;

    /** For SELECT *, the key of each source's row: the output positions of its key columns. */
    function keyPositions(validated: ValidatedQuery) {
      return validated.sources.map((source) => ({
        dataset: source.dataset.name,
        positions: ROW_KEY[source.dataset.name]!.map((column) =>
          validated.output.findIndex(
            (output) =>
              output.expression.kind === 'column' &&
              validated.columns.get(output.expression)?.source === source.alias &&
              validated.columns.get(output.expression)?.column.name === column
          )
        )
      }));
    }

    async function check(name: string, text: string) {
      try {
        const validated = validateQuery(parseQuery(text), {
          catalog: DATA_QUERY_CATALOG,
          scopes: PII,
          maxRows: 1000
        });
        const compiled = compileDataQuery(validated, { maxRows: 1000 });
        const result = await asOrg('A', compiled.query);
        if (validated.sources.length > 1) joined += 1;

        const stray =
          validated.ast.select.star === true
            ? keyPositions(validated).flatMap(({ dataset: source, positions }) =>
                result.rows
                  .map((row) => positions.map((position) => row[`c${position}`]))
                  .filter((key) => key.every((part) => part !== null && part !== undefined))
                  .map((key) => key.map(String).join('|'))
                  .filter((key) => !expected[source]!.has(key))
              )
            : [];

        if (foreignValuesIn(result.rows).length > 0 || stray.length > 0) failures.push(`${name}: ${text}`);
      } catch (error) {
        failures.push(`${name}: ${text} -> ${(error as Error).message}`);
      }
    }

    for (const name of DATASETS) {
      const texts = Array.from({ length: GENERATED_QUERIES_PER_DATASET }, () =>
        generator.generate({
          catalog: DATA_QUERY_CATALOG,
          scopes: PII,
          values,
          from: name,
          joinChance: 0.5,
          starChance: 0.4
        })
      );

      for (let start = 0; start < texts.length; start += CONCURRENT_QUERIES) {
        await Promise.all(texts.slice(start, start + CONCURRENT_QUERIES).map((text) => check(name, text)));
      }
    }

    expect(failures).toEqual([]);
    expect(joined).toBeGreaterThan(DATASETS.length * GENERATED_QUERIES_PER_DATASET * 0.3);
  }, 900_000);

  it('gives org A exactly its own courses, members, cohorts and paths in the access sets', async () => {
    const keysAsA = async (query: SQL) => new Set((await asOrg('A', query)).rows.map((row) => String(row.key)));

    expect(await keysAsA(sql`SELECT id AS key FROM query_api.access_courses`)).toEqual(visibleToA.course);
    expect(await keysAsA(sql`SELECT profile_id AS key FROM query_api.access_members`)).toEqual(visibleToA.member);
    expect(await keysAsA(sql`SELECT id AS key FROM query_api.access_cohorts`)).toEqual(visibleToA.cohort);
    expect(await keysAsA(sql`SELECT id AS key FROM query_api.access_paths`)).toEqual(visibleToA.path);
  });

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
      const access: Record<string, [SQL, Set<string>]> = {
        access_courses: [sql`SELECT id AS key FROM query_api.access_courses`, visibleToA.course],
        access_members: [sql`SELECT profile_id AS key FROM query_api.access_members`, visibleToA.member],
        access_cohorts: [sql`SELECT id AS key FROM query_api.access_cohorts`, visibleToA.cohort],
        access_paths: [sql`SELECT id AS key FROM query_api.access_paths`, visibleToA.path]
      };
      const leaks: Record<string, string[]> = {};

      for (const name of DATASETS) {
        const keys = await keysOf('B', name, rawView(name));
        leaks[name] = [...expected[name]!].filter((key) => keys.has(key) && key !== ids.shared);
      }
      for (const [view, [query, ownedByA]] of Object.entries(access)) {
        const keys = await keysAsB(query);
        leaks[view] = [...ownedByA].filter((key) => keys.has(key) && key !== ids.shared);
      }

      expect(Object.keys(leaks)).toHaveLength(DATASETS.length + DATA_QUERY_ACCESS_VIEWS.length);
      expect(Object.values(leaks).flat()).toEqual([]);
    });

    it("shows none of org A's data to its child org, and none of the child's to A", async () => {
      expect(await keysOf('child', 'courses', rawView('courses'))).toEqual(new Set([ids.courseChild]));
      expect(await keysOf('child', 'cohorts', rawView('cohorts'))).toEqual(new Set([ids.cohortChild]));
      expect(await keysOf('child', 'learning_paths', rawView('learning_paths'))).toEqual(new Set([ids.pathChild]));
      expect((await keysOf('A', 'courses', rawView('courses'))).has(ids.courseChild)).toBe(false);
      expect((await keysOf('A', 'cohorts', rawView('cohorts'))).has(ids.cohortChild)).toBe(false);
      expect((await keysOf('A', 'learning_paths', rawView('learning_paths'))).has(ids.pathChild)).toBe(false);
    });

    it('raises from every view when the org is not set, on a new and on a reused connection', async () => {
      const client = createDataQueryDb(process.env.TEST_DATABASE_URL!, { max: 1 });
      const views = [...DATA_QUERY_CATALOG.map((entry) => entry.view), ...DATA_QUERY_ACCESS_VIEWS];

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

    it('cancels the running statement on the server when its signal aborts', async () => {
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

      try {
        const holderPid = await lockHeld;
        const controller = new AbortController();
        const started = Date.now();
        const running = rejectionOf(
          runDataQuery(orgIds.A, sql`SELECT * FROM query_api.courses`, {
            statementTimeoutMs: 20_000,
            signal: controller.signal
          })
        );
        setTimeout(() => controller.abort(), 300);
        const error = await running;

        expect(error).toBeInstanceOf(DataQueryError);
        expect(Date.now() - started).toBeLessThan(5_000);

        const [waiting] = Array.from(
          await db.execute(sql`
            SELECT count(*)::int AS count
            FROM pg_stat_activity
            WHERE datname = current_database()
              AND pid <> ${holderPid}
              AND wait_event_type = 'Lock'
          `)
        ) as Array<{ count: number }>;
        expect(waiting.count).toBe(0);
      } finally {
        releaseLock();
        await holder;
      }
    }, 30_000);

    it('does not start the statement when its signal aborted before the statement began', async () => {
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

      try {
        await lockHeld;
        const controller = new AbortController();
        const started = Date.now();
        const error = await rejectionOf(
          runDataQuery(orgIds.A, sql`SELECT * FROM query_api.courses`, {
            statementTimeoutMs: 20_000,
            signal: controller.signal,
            onConnected: async () => controller.abort()
          })
        );

        expect((error as Error).name).toBe('AbortError');
        expect(Date.now() - started).toBeLessThan(5_000);
      } finally {
        releaseLock();
        await holder;
      }
    }, 30_000);

    it('does not start the statement when onConnected refuses', async () => {
      const busy = new DataQueryError('QUERY_BUSY', 'busy');
      let statementRan = false;
      const error = await rejectionOf(
        runDataQuery(orgIds.A, sql`SELECT * FROM query_api.courses`, {
          onConnected: async () => {
            throw busy;
          }
        }).then(() => (statementRan = true))
      );

      expect(error).toBe(busy);
      expect(statementRan).toBe(false);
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
    expect(outcome!.anchoredKeys).toEqual(expected.submissions!);
    expect(outcome!.anchoredLeaks).toEqual([]);
  });

  it("keeps the shared student's org B submission out of org A", async () => {
    const keys = await keysOf('A', 'submissions', anchored('submissions'));

    expect(keys.has(ids.submissionSharedInB)).toBe(false);
    expect((await keysOf('A', 'people', anchored('people'))).has(ids.shared)).toBe(true);
    expect((await keysOf('A', 'courses', anchored('courses'))).has(ids.courseB)).toBe(false);
  });
});
