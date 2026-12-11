/**
 * Runs getPathJourney against a real database. Every test builds its own
 * fixture inside a transaction and rolls it back, so it needs no seed data and
 * leaves nothing behind. Skipped when no database URL is available.
 *
 * Run (Node 20, Postgres up):
 *   DATABASE_URL="$(grep ^DATABASE_URL= apps/api/.env | cut -d= -f2- | tr -d '"')" \
 *     pnpm --filter @cio/api vitest run src/__tests__/path-journey.integration.test.ts
 */
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import type { DbOrTxClient } from '@cio/db/drizzle';
import type { TPathJourneyRows } from '@cio/db/queries/learning-path';

import {
  addPathCourses,
  completeLessons,
  hasDatabase,
  insertCourse,
  insertExercise,
  insertMember,
  insertOrganization,
  insertPath,
  insertProfile,
  issuePathCertificate,
  joinPath,
  recordCourseCompletion,
  submit,
  withRollback
} from './fixtures/learner-db';

type Scenario = Awaited<ReturnType<typeof seedScenario>>;
type Row = [
  position: number,
  title: string,
  status: string,
  isUnlocked: boolean,
  isComplete: boolean,
  progress: number,
  lessons: string,
  exercises: string
];

/**
 * Ada's Data Science path, in order: Excel (3/3 lessons and its exercise,
 * with its completion recorded, so complete), Python (1/4 lessons, exercise
 * open, so 20%), a deleted course, Draft (unpublished, so hidden from
 * learners and never in the way), SQL (untouched), and Blank (no content, so
 * done only once Ada reaches it, behind SQL). A course removed from the path
 * and Bob's progress never show. A path course counts as done by its recorded
 * completion, so Excel is complete because its completion was recorded, not
 * merely because its content is done.
 */
async function seedScenario(tx: DbOrTxClient) {
  const ada = await insertProfile(tx, 'ada');
  const bob = await insertProfile(tx, 'bob');
  const orgId = await insertOrganization(tx, 'Org');

  const excelCourse = await insertCourse(tx, orgId, 'Excel', { lessons: 3 });
  const pythonCourse = await insertCourse(tx, orgId, 'Python', { lessons: 4 });
  const deletedCourse = await insertCourse(tx, orgId, 'Deleted', { lessons: 1, status: 'DELETED' });
  const draftCourse = await insertCourse(tx, orgId, 'Draft', { lessons: 2, isPublished: false });
  const sqlCourse = await insertCourse(tx, orgId, 'SQL', { lessons: 2 });
  const blankCourse = await insertCourse(tx, orgId, 'Blank', { lessons: 0 });
  const removedCourse = await insertCourse(tx, orgId, 'Removed', { lessons: 1 });

  const courses = {
    excel: excelCourse,
    python: pythonCourse,
    deleted: deletedCourse,
    draft: draftCourse,
    sql: sqlCourse,
    blank: blankCourse,
    removed: removedCourse
  };

  const excelMember = await insertMember(tx, courses.excel.groupId, ada);
  const pythonMember = await insertMember(tx, courses.python.groupId, ada);
  const sqlMember = await insertMember(tx, courses.sql.groupId, ada);
  await completeLessons(tx, courses.excel.lessonIds, ada, '2026-09-10T00:00:00Z');
  const excelExercise = await insertExercise(tx, courses.excel.courseId);
  await submit(tx, { exerciseId: excelExercise, groupMemberId: excelMember, createdAt: '2026-09-12T00:00:00Z' });
  await recordCourseCompletion(tx, excelMember, '2026-09-12T00:00:00Z');
  await completeLessons(tx, courses.python.lessonIds.slice(0, 1), ada, '2026-09-20T00:00:00Z');
  const pythonExercise = await insertExercise(tx, courses.python.courseId);

  const bobPython = await insertMember(tx, courses.python.groupId, bob);
  await completeLessons(tx, courses.python.lessonIds, bob, '2026-09-25T00:00:00Z');
  await submit(tx, { exerciseId: pythonExercise, groupMemberId: bobPython, createdAt: '2026-09-25T00:00:00Z' });
  await completeLessons(tx, courses.removed.lessonIds, ada, '2026-09-28T00:00:00Z');

  const dataScience = await insertPath(tx, orgId, 'Data Science');
  const pathCourseIds = [
    courses.excel.courseId,
    courses.python.courseId,
    courses.deleted.courseId,
    courses.draft.courseId,
    courses.sql.courseId,
    courses.blank.courseId
  ];
  await addPathCourses(tx, dataScience.pathId, pathCourseIds);
  await addPathCourses(tx, dataScience.pathId, [courses.removed.courseId], '2026-09-01T00:00:00Z');
  const memberId = await joinPath(tx, dataScience.pathId, ada, '2026-09-01T00:00:00Z', { status: 'IN_PROGRESS' });

  return { ada, bob, orgId, courses, pythonMember, sqlMember, pythonExercise, dataScience, memberId };
}

async function withScenario(test: (tx: DbOrTxClient, scenario: Scenario) => Promise<void>) {
  await withRollback(async (tx) => {
    const scenario = await seedScenario(tx);
    await test(tx, scenario);
  });
}

async function readJourney(
  tx: DbOrTxClient,
  journey: { pathId: string; profileId: string },
  sequentialUnlock = true,
  certificatesEnabled = true
) {
  const { getPathJourney } = await import('@cio/db/queries/learning-path');

  return getPathJourney({ ...journey, sequentialUnlock, certificatesEnabled }, tx);
}

function readScenarioJourney(
  tx: DbOrTxClient,
  scenario: Scenario,
  sequentialUnlock = true,
  certificatesEnabled = true
) {
  const journey = { pathId: scenario.dataScience.pathId, profileId: scenario.ada };

  return readJourney(tx, journey, sequentialUnlock, certificatesEnabled);
}

async function allowCertificateDownloads(tx: DbOrTxClient, courseIds: string[]) {
  for (const courseId of courseIds) {
    await tx.execute(sql`UPDATE course SET certificate = '{"isDownloadable": true}'::jsonb WHERE id = ${courseId}`);
  }
}

function certificateAvailability(journey: TPathJourneyRows) {
  return journey.courses.map((course) => [course.title, course.certificateAvailable]);
}

function toRows(journey: TPathJourneyRows): Row[] {
  return journey.courses.map((course) => [
    course.position,
    course.title,
    course.status,
    course.isUnlocked,
    course.isComplete,
    course.progress,
    `${course.lessonsCompleted}/${course.lessonsTotal}`,
    `${course.exercisesCompleted}/${course.exercisesTotal}`
  ]);
}

function toIso(timestamp: string | null) {
  return timestamp && new Date(timestamp).toISOString();
}

describe.skipIf(!hasDatabase)('getPathJourney (database)', () => {
  it('lists active path courses in order with live progress, locking behind the first unfinished one', async () => {
    await withScenario(async (tx, scenario) => {
      const journey = await readScenarioJourney(tx, scenario);

      expect(toRows(journey)).toEqual([
        [1, 'Excel', 'COMPLETED', true, true, 100, '3/3', '1/1'],
        [2, 'Python', 'IN_PROGRESS', true, false, 20, '1/4', '0/1'],
        [3, 'SQL', 'LOCKED', false, false, 0, '0/2', '0/0'],
        [4, 'Blank', 'LOCKED', false, false, 0, '0/0', '0/0']
      ]);
      expect(journey.courses.map((course) => toIso(course.lastProgressAt))).toEqual([
        '2026-09-12T00:00:00.000Z',
        '2026-09-20T00:00:00.000Z',
        null,
        null
      ]);
      expect(toIso(journey.lastProgressAt)).toBe('2026-09-20T00:00:00.000Z');
    });
  }, 30000);

  it('keeps offering an earned course certificate after staff made every item optional, but not an unearned one', async () => {
    await withScenario(async (tx, scenario) => {
      const { excel, python, sql: sqlCourse, blank } = scenario.courses;
      await allowCertificateDownloads(tx, [excel.courseId, python.courseId, sqlCourse.courseId, blank.courseId]);
      await tx.execute(sql`UPDATE lesson SET completion_policy = 'none' WHERE course_id = ${excel.courseId}`);
      await tx.execute(sql`UPDATE exercise SET completion_policy = 'none' WHERE course_id = ${excel.courseId}`);

      const unearned = await readScenarioJourney(tx, scenario, false);

      expect(unearned.courses.find((course) => course.title === 'Excel')?.hasRequiredItems).toBe(false);
      expect(certificateAvailability(unearned)).toEqual([
        ['Excel', false],
        ['Python', false],
        ['SQL', false],
        ['Blank', false]
      ]);

      await tx.execute(sql`
        UPDATE groupmember SET certificate_earned_at = completed_at
        WHERE profile_id = ${scenario.ada}
          AND group_id = (SELECT group_id FROM course WHERE id = ${excel.courseId})
      `);
      const earned = await readScenarioJourney(tx, scenario, false);

      expect(certificateAvailability(earned)).toEqual([
        ['Excel', true],
        ['Python', false],
        ['SQL', false],
        ['Blank', false]
      ]);
    });
  }, 30000);

  it('offers no course certificate when the course does not allow downloads or the plan has no certificates', async () => {
    await withScenario(async (tx, scenario) => {
      const withoutDownloads = await readScenarioJourney(tx, scenario);
      await allowCertificateDownloads(tx, [scenario.courses.excel.courseId]);
      const withoutPlan = await readScenarioJourney(tx, scenario, true, false);

      expect(withoutDownloads.courses.every((course) => !course.certificateAvailable)).toBe(true);
      expect(withoutPlan.courses.every((course) => !course.certificateAvailable)).toBe(true);
    });
  }, 30000);

  it('offers no course certificate while the latest one issued is revoked, and offers it again once reinstated', async () => {
    await withScenario(async (tx, scenario) => {
      const { excel } = scenario.courses;
      await allowCertificateDownloads(tx, [excel.courseId]);
      await tx.execute(sql`
        INSERT INTO course_certificate_issue (course_id, profile_id, cycle_number, status, revoked_at)
        VALUES (${excel.courseId}, ${scenario.ada}, 1, 'revoked', now())
      `);

      const whileRevoked = await readScenarioJourney(tx, scenario);
      await tx.execute(sql`
        UPDATE course_certificate_issue SET status = 'valid', revoked_at = NULL
        WHERE course_id = ${excel.courseId} AND profile_id = ${scenario.ada}
      `);
      const afterReinstate = await readScenarioJourney(tx, scenario);

      expect(certificateAvailability(whileRevoked)[0]).toEqual(['Excel', false]);
      expect(certificateAvailability(afterReinstate)[0]).toEqual(['Excel', true]);
    });
  }, 30000);

  it('unlocks every course when the path is not sequential', async () => {
    await withScenario(async (tx, scenario) => {
      const journey = await readScenarioJourney(tx, scenario, false);

      expect(toRows(journey).map(([, title, status, isUnlocked]) => [title, status, isUnlocked])).toEqual([
        ['Excel', 'COMPLETED', true],
        ['Python', 'IN_PROGRESS', true],
        ['SQL', 'NOT_STARTED', true],
        ['Blank', 'COMPLETED', true]
      ]);
    });
  }, 30000);

  it('opens the next course once the one before it is finished', async () => {
    await withScenario(async (tx, scenario) => {
      await completeLessons(tx, scenario.courses.python.lessonIds.slice(1), scenario.ada, '2026-09-29T00:00:00Z');
      await submit(tx, {
        exerciseId: scenario.pythonExercise,
        groupMemberId: scenario.pythonMember,
        createdAt: '2026-09-29T08:00:00Z'
      });
      await recordCourseCompletion(tx, scenario.pythonMember, '2026-09-29T08:00:00Z');

      const journey = await readScenarioJourney(tx, scenario);

      expect(toRows(journey).map(([, title, status, isUnlocked]) => [title, status, isUnlocked])).toEqual([
        ['Excel', 'COMPLETED', true],
        ['Python', 'COMPLETED', true],
        ['SQL', 'NOT_STARTED', true],
        ['Blank', 'LOCKED', false]
      ]);
      expect(toIso(journey.lastProgressAt)).toBe('2026-09-29T08:00:00.000Z');
    });
  }, 30000);

  it('counts an empty course done once the learner reaches it', async () => {
    await withScenario(async (tx, scenario) => {
      await recordCourseCompletion(tx, scenario.pythonMember, '2026-09-29T08:00:00Z');
      await recordCourseCompletion(tx, scenario.sqlMember, '2026-09-30T08:00:00Z');

      const journey = await readScenarioJourney(tx, scenario);

      expect(toRows(journey).at(-1)).toEqual([4, 'Blank', 'COMPLETED', true, true, 100, '0/0', '0/0']);
      expect(journey.courses.every((course) => course.isComplete)).toBe(true);
    });
  }, 30000);

  it('opens a course the learner already completed, even behind an unfinished one', async () => {
    await withScenario(async (tx, scenario) => {
      await recordCourseCompletion(tx, scenario.sqlMember, '2026-09-30T08:00:00Z');

      const journey = await readScenarioJourney(tx, scenario);

      expect(toRows(journey).map(([, title, status, isUnlocked]) => [title, status, isUnlocked])).toEqual([
        ['Excel', 'COMPLETED', true],
        ['Python', 'IN_PROGRESS', true],
        ['SQL', 'COMPLETED', true],
        ['Blank', 'LOCKED', false]
      ]);
    });
  }, 30000);

  it('leaves an unpublished course out of the path until it is published', async () => {
    await withScenario(async (tx, scenario) => {
      const hidden = await readScenarioJourney(tx, scenario);
      expect(hidden.courses.map((course) => course.title)).not.toContain('Draft');

      await tx.execute(sql`UPDATE course SET is_published = true WHERE id = ${scenario.courses.draft.courseId}`);
      const shown = await readScenarioJourney(tx, scenario, false);

      expect(shown.courses.map((course) => [course.position, course.title])).toEqual([
        [1, 'Excel'],
        [2, 'Python'],
        [3, 'Draft'],
        [4, 'SQL'],
        [5, 'Blank']
      ]);
    });
  }, 30000);

  it('still answers for a path with no courses', async () => {
    await withScenario(async (tx, scenario) => {
      const emptyPath = await insertPath(tx, scenario.orgId, 'Empty');
      const emptyMemberId = await joinPath(tx, emptyPath.pathId, scenario.ada, '2026-09-01T00:00:00Z');
      await issuePathCertificate(tx, {
        pathId: emptyPath.pathId,
        memberId: emptyMemberId,
        profileId: scenario.ada,
        issuedAt: '2026-09-15T00:00:00Z'
      });

      const empty = await readJourney(tx, {
        pathId: emptyPath.pathId,
        profileId: scenario.ada
      });
      expect(empty.courses).toEqual([]);
      expect(empty.lastProgressAt).toBeNull();
    });
  }, 30000);
});
