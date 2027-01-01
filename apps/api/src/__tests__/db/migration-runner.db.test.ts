import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import { createMigrationRun, getMigrationRun, requestMigrationRunCancel } from '@cio/db/queries/migration';
import { countActiveStudents } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const spies = vi.hoisted(() => ({
  webhookCalls: [] as string[],
  createCourseCalls: 0,
  courseWrites: 0,
  crashStudentsOnce: false,
  jobStates: {} as Record<string, string>
}));

vi.mock('@cio/jobs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getMigrationJobState: async (runId: string) => spies.jobStates[runId] ?? null
}));

vi.mock('@cio/core/utils/redis/analytics-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateAnalyticsCourseStructure: async () => undefined
}));
vi.mock('@cio/core/utils/redis/org-stats-cache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateOrgStats: async () => undefined
}));
vi.mock('@cio/core/services/posthog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureServerEvent: () => undefined
}));
vi.mock('@cio/core/services/webhook/emit', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return Object.fromEntries(
    Object.entries(actual).map(([name, value]) => [
      name,
      typeof value === 'function'
        ? async () => {
            spies.webhookCalls.push(name);
          }
        : value
    ])
  );
});
vi.mock('@cio/core/services/course/course', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/core/services/course/course')>();

  return {
    ...actual,
    createCourse: async (...args: Parameters<typeof actual.createCourse>) => {
      spies.createCourseCalls += 1;
      return actual.createCourse(...args);
    }
  };
});
vi.mock('@cio/core/services/migration/write-course', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/core/services/migration/write-course')>();

  return {
    ...actual,
    writeMigrationCourse: async (...args: Parameters<typeof actual.writeMigrationCourse>) => {
      spies.courseWrites += 1;
      return actual.writeMigrationCourse(...args);
    }
  };
});
vi.mock('@cio/core/services/lesson/lesson', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/core/services/lesson/lesson')>();

  return {
    ...actual,
    createLesson: async (...args: Parameters<typeof actual.createLesson>) => {
      if (args[1].title === 'Boom') throw new Error('forced failure');
      return actual.createLesson(...args);
    }
  };
});
vi.mock('@cio/db/queries/organization', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/db/queries/organization')>();

  return {
    ...actual,
    getOrganizationMembersByNormalizedEmails: async (
      ...args: Parameters<typeof actual.getOrganizationMembersByNormalizedEmails>
    ) => {
      if (spies.crashStudentsOnce) {
        spies.crashStudentsOnce = false;
        throw new Error('worker crashed');
      }
      return actual.getOrganizationMembersByNormalizedEmails(...args);
    }
  };
});

const { runMigration, finishExhaustedMigrationRun, reapStalledMigrationRuns } = await import(
  '@cio/core/services/migration/runner'
);
const { planMigration } = await import('@cio/core/services/migration/plan');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

type TPackage = {
  formatVersion: 1;
  source: { system: string };
  courses: Array<
    Record<string, unknown> & {
      sourceId: string;
      title: string;
      lessons: Array<Record<string, unknown> & { blocks: unknown[] }>;
      exercises: Array<Record<string, unknown> & { questions: unknown[] }>;
    }
  >;
  students: Array<{ sourceId: string; email: string; enrollments: Array<{ courseSourceId: string }> }>;
  skipped: never[];
};

describe('migration runner (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let orgId = '';
  let actorId = '';
  let staffEmail = '';

  const sourceSystem = (label: string) => `${label}-${runId}`;

  const course = (sourceId: string, title: string, lessonTitle = 'Welcome') => ({
    sourceId,
    title,
    description: '<p>About</p><script>alert(1)</script>',
    sections: [{ sourceId: `${sourceId}-s1`, title: 'Week 1', order: 1 }],
    lessons: [
      {
        sourceId: `${sourceId}-l1`,
        sectionSourceId: `${sourceId}-s1`,
        title: lessonTitle,
        order: 1,
        blocks: [
          { type: 'note', html: '<p>Hello</p><img src=x onerror=alert(1)>' },
          { type: 'video', link: 'https://www.youtube.com/watch?v=abc' }
        ]
      },
      {
        sourceId: `${sourceId}-l2`,
        sectionSourceId: `${sourceId}-s1`,
        title: 'Second',
        order: 2,
        blocks: [{ type: 'note', html: '<p>Two</p>' }]
      }
    ],
    exercises: [
      {
        sourceId: `${sourceId}-e1`,
        sectionSourceId: `${sourceId}-s1`,
        title: 'Quiz',
        order: 2,
        questions: [
          {
            sourceId: `${sourceId}-q1`,
            question: 'Pick one',
            questionTypeId: 1,
            points: 1,
            options: [
              { label: 'Right', isCorrect: true },
              { label: 'Wrong', isCorrect: false }
            ]
          }
        ]
      }
    ]
  });

  const buildPackage = (system: string, courses = [course('c1', 'One'), course('c2', 'Two'), course('c3', 'Three')]) =>
    ({
      formatVersion: 1,
      source: { system },
      courses,
      students: [
        { sourceId: 'u1', email: `ada-${runId}@runner.test`, enrollments: [{ courseSourceId: courses[0]!.sourceId }] }
      ],
      skipped: []
    }) as TPackage;

  const startRun = async (system: string, pkg: TPackage, organizationId = orgId) => {
    const run = await createMigrationRun({
      organizationId,
      createdByProfileId: actorId,
      channel: 'public_api',
      sourceSystem: system,
      inputKind: 'package_json',
      status: 'QUEUED'
    });

    return { run, execute: () => runMigration({ organizationId, runId: run.id, loadPackage: async () => pkg }) };
  };

  const coursesOf = (organizationId: string) =>
    db
      .select({
        id: schema.course.id,
        title: schema.course.title,
        isPublished: schema.course.isPublished,
        createdVia: schema.course.createdVia,
        description: schema.course.description
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(eq(schema.group.organizationId, organizationId));

  const memberCount = async (organizationId: string) =>
    (
      await db
        .select()
        .from(schema.organizationmember)
        .where(eq(schema.organizationmember.organizationId, organizationId))
    ).length;

  const lessonsByTitle = async (organizationId: string, courseTitle: string) => {
    const [target] = (await coursesOf(organizationId)).filter((row) => row.title === courseTitle);
    const rows = await db.select().from(schema.lesson).where(eq(schema.lesson.courseId, target!.id));

    return new Map(rows.map((row) => [row.title, row]));
  };

  const blocksOf = async (lessonId: string) =>
    db
      .select({ id: schema.block.id, version: schema.block.version, position: schema.blockPlacement.position })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(eq(schema.blockPlacement.lessonId, lessonId));

  const outcomeOf = (run: Awaited<ReturnType<typeof runMigration>>) =>
    (
      run?.report as {
        courses: Array<{
          counts: { created: number; updated: number; unchanged: number };
          warnings: string[];
          failedItems: Array<{ kind: string; sourceId: string }>;
        }>;
      }
    ).courses[0]!;

  const createOrg = async (label: string) => {
    const id = randomUUID();
    await db.insert(schema.organization).values({ id, name: label, siteName: `${label}-${runId}` });
    orgIds.push(id);
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: id, profileId: actorId, roleId: ROLE.ADMIN, verified: true });

    return id;
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.questionType).values({ id: 1, label: 'Radio', typename: 'radio' }).onConflictDoNothing();

    actorId = randomUUID();
    userIds.push(actorId);
    await db.insert(schema.user).values({ id: actorId, name: 'Importer', email: `importer-${runId}@runner.test` });
    await db.insert(schema.profile).values({
      id: actorId,
      fullname: 'Importer',
      username: `importer-${runId}`,
      email: `importer-${runId}@runner.test`
    });
    orgId = await createOrg('runner');

    const staffId = randomUUID();
    userIds.push(staffId);
    staffEmail = `staff-${runId}@runner.test`;
    await db.insert(schema.user).values({ id: staffId, name: 'Staff', email: staffEmail });
    await db
      .insert(schema.profile)
      .values({ id: staffId, fullname: 'Staff', username: `staff-${runId}`, email: staffEmail });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: staffId, roleId: ROLE.TUTOR, verified: true });
  });

  beforeEach(() => {
    spies.webhookCalls.length = 0;
    spies.createCourseCalls = 0;
    spies.courseWrites = 0;
  });

  afterAll(async () => {
    const groupIds = (
      await db.select({ id: schema.group.id }).from(schema.group).where(inArray(schema.group.organizationId, orgIds))
    ).map((row) => row.id);
    const courseIds = groupIds.length
      ? (
          await db.select({ id: schema.course.id }).from(schema.course).where(inArray(schema.course.groupId, groupIds))
        ).map((row) => row.id)
      : [];
    if (courseIds.length) {
      const lessonIds = (
        await db.select({ id: schema.lesson.id }).from(schema.lesson).where(inArray(schema.lesson.courseId, courseIds))
      ).map((row) => row.id);
      if (lessonIds.length) {
        await db.delete(schema.lessonRevision).where(inArray(schema.lessonRevision.lessonId, lessonIds));
        await db.delete(schema.blockPlacement).where(inArray(schema.blockPlacement.lessonId, lessonIds));
      }
      await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.courseNewsfeed).where(inArray(schema.courseNewsfeed.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.block).where(inArray(schema.block.organizationId, orgIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('writes sanitized, unpublished drafts and stages students without members or seats', async () => {
    const membersBefore = await memberCount(orgId);
    const seatsBefore = await countActiveStudents(orgId);
    const { execute } = await startRun(sourceSystem('first'), buildPackage(sourceSystem('first')));

    const run = await execute();

    expect(run?.status).toBe('SUCCEEDED');
    expect((run?.report as { courses: Array<{ warnings: string[] }> }).courses.flatMap((row) => row.warnings)).toEqual(
      []
    );
    const courses = await coursesOf(orgId);
    expect(courses.map((row) => row.title).sort()).toEqual(['One', 'Three', 'Two']);
    expect(courses.every((row) => row.isPublished === false && row.createdVia === 'import')).toBe(true);
    expect(courses.every((row) => !row.description?.includes('<script'))).toBe(true);
    const notes = await db
      .select({ content: schema.blockLocale.content })
      .from(schema.blockLocale)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockLocale.blockId))
      .where(eq(schema.block.organizationId, orgId));
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((row) => !row.content?.includes('onerror'))).toBe(true);

    expect((run?.report as { students: Array<{ status: string }> }).students).toEqual([
      expect.objectContaining({ sourceId: 'u1', status: 'staged', courseSourceIds: ['c1'] })
    ]);
    expect(await memberCount(orgId)).toBe(membersBefore);
    expect(await countActiveStudents(orgId)).toBe(seatsBefore);
    expect(spies.webhookCalls).toEqual([]);
  });

  it('creates nothing new when the same package is posted again, and updates only the edited lesson', async () => {
    const system = sourceSystem('rerun');
    const pkg = buildPackage(system, [course('r1', 'Rerun')]);
    await (await startRun(system, pkg)).execute();
    const before = await coursesOf(orgId);
    const lessonsBefore = await db
      .select()
      .from(schema.lesson)
      .where(
        inArray(
          schema.lesson.courseId,
          before.map((row) => row.id)
        )
      );

    spies.createCourseCalls = 0;
    const again = await (await startRun(system, pkg)).execute();
    expect(again?.status).toBe('SUCCEEDED');
    expect(spies.createCourseCalls).toBe(0);
    expect(await coursesOf(orgId)).toHaveLength(before.length);
    expect((again?.counts as { coursesCommitted: number }).coursesCommitted).toBe(1);

    const edited = structuredClone(pkg);
    edited.courses[0]!.lessons[1]!.blocks = [{ type: 'note', html: '<p>Two, edited</p>' }];
    const third = await (await startRun(system, edited)).execute();
    expect(third?.status).toBe('SUCCEEDED');

    const lessonsAfter = await db
      .select()
      .from(schema.lesson)
      .where(
        inArray(
          schema.lesson.id,
          lessonsBefore.map((row) => row.id)
        )
      );
    const changed = lessonsAfter.filter(
      (row) => row.updatedAt !== lessonsBefore.find((old) => old.id === row.id)!.updatedAt
    );
    expect(changed.map((row) => row.title)).toEqual(['Second']);
    expect(lessonsAfter).toHaveLength(lessonsBefore.length);
    const outcome = (third?.report as { courses: Array<{ counts: { created: number; updated: number } }> }).courses[0]!;
    expect(outcome.counts).toMatchObject({ created: 0, updated: 1 });
  });

  it('keeps courses 1 and 3 when course 2 fails, rolls course 2 back, and ends PARTIAL', async () => {
    const otherOrg = await createOrg('runner-partial');
    const system = sourceSystem('partial');
    const pkg = buildPackage(system, [course('p1', 'P One'), course('p2', 'P Two', 'Boom'), course('p3', 'P Three')]);

    const run = await (await startRun(system, pkg, otherOrg)).execute();

    expect(run?.status).toBe('PARTIAL');
    expect((await coursesOf(otherOrg)).map((row) => row.title).sort()).toEqual(['P One', 'P Three']);
    const failed = (run?.report as { courses: Array<{ sourceId: string; status: string }> }).courses.find(
      (row) => row.sourceId === 'p2'
    );
    expect(failed?.status).toBe('failed');
    const maps = await db
      .select()
      .from(schema.migrationSourceMap)
      .where(eq(schema.migrationSourceMap.organizationId, otherOrg));
    expect(maps.filter((row) => row.sourceId.startsWith('p2'))).toEqual([]);
    expect(maps.filter((row) => row.sourceId.startsWith('p1')).length).toBeGreaterThan(0);
  });

  it('adds a block inserted at the top, with sourceIds, without touching the others', async () => {
    const blockOrg = await createOrg('runner-blocks');
    const system = sourceSystem('blocks');
    const pkg = buildPackage(system, [course('b1', 'Blocks')]);
    pkg.courses[0]!.lessons[0]!.blocks = [
      { sourceId: 'blk-a', type: 'note', html: '<p>A</p>' },
      { sourceId: 'blk-b', type: 'note', html: '<p>B</p>' }
    ];
    await (await startRun(system, pkg, blockOrg)).execute();
    const lesson = (await lessonsByTitle(blockOrg, 'Blocks')).get('Welcome')!;
    const before = await blocksOf(lesson.id);

    const edited = structuredClone(pkg);
    edited.courses[0]!.lessons[0]!.blocks.unshift({ sourceId: 'blk-new', type: 'note', html: '<p>New</p>' });
    const run = await (await startRun(system, edited, blockOrg)).execute();

    expect(run?.status).toBe('SUCCEEDED');
    expect(outcomeOf(run).counts).toMatchObject({ created: 1, updated: 0 });
    const after = await blocksOf(lesson.id);
    expect(after).toHaveLength(3);
    expect(after.filter((row) => before.some((old) => old.id === row.id))).toEqual(before);
    const added = after.find((row) => !before.some((old) => old.id === row.id))!;
    expect(before.every((old) => old.position < added.position)).toBe(true);
    expect(outcomeOf(run).warnings).toContain(
      'Blocks in "Welcome" are in a different order than in the source; re-runs never change order'
    );
  });

  it('never moves content on a re-run: new lessons go last and a changed order is reported', async () => {
    const orderOrg = await createOrg('runner-order');
    const system = sourceSystem('order');
    const pkg = buildPackage(system, [course('o1', 'Ordered')]);
    await (await startRun(system, pkg, orderOrg)).execute();
    const before = await lessonsByTitle(orderOrg, 'Ordered');

    const edited = structuredClone(pkg);
    const [first, second] = edited.courses[0]!.lessons;
    first!.order = 3;
    second!.order = 2;
    edited.courses[0]!.lessons.push({
      sourceId: 'o1-l0',
      sectionSourceId: 'o1-s1',
      title: 'Added',
      order: 1,
      blocks: [{ type: 'note', html: '<p>New</p>' }]
    });
    edited.courses[0]!.exercises[0]!.order = 4;
    const run = await (await startRun(system, edited, orderOrg)).execute();

    expect(run?.status).toBe('SUCCEEDED');
    const after = await lessonsByTitle(orderOrg, 'Ordered');
    expect(after.get('Welcome')!.order).toBe(before.get('Welcome')!.order);
    expect(after.get('Second')!.order).toBe(before.get('Second')!.order);
    const [exercise] = await db
      .select({ order: schema.exercise.order })
      .from(schema.exercise)
      .where(eq(schema.exercise.courseId, after.get('Welcome')!.courseId!));
    expect(after.get('Added')!.order).toBeGreaterThan(
      Math.max(before.get('Welcome')!.order!, before.get('Second')!.order!, exercise!.order!)
    );
    expect(after.get('Added')!.sectionId).toBe(before.get('Welcome')!.sectionId);
    expect(outcomeOf(run).warnings).toContain(
      'Lessons in "Week 1" are in a different order than in the source; re-runs never change order'
    );
  });

  it('reports a changed order across top-level lessons and exercises', async () => {
    const rootOrg = await createOrg('runner-root-order');
    const system = sourceSystem('root-order');
    const pkg = buildPackage(system, [course('r1', 'Root')]);
    const root = pkg.courses[0]!;
    root.sections = [];
    root.lessons.forEach((lesson, index) => {
      delete (lesson as { sectionSourceId?: string }).sectionSourceId;
      lesson.order = index === 0 ? 1 : 3;
    });
    delete (root.exercises[0] as { sectionSourceId?: string }).sectionSourceId;
    root.exercises[0]!.order = 2;
    await (await startRun(system, pkg, rootOrg)).execute();

    const edited = structuredClone(pkg);
    edited.courses[0]!.exercises[0]!.order = 1;
    edited.courses[0]!.lessons[0]!.order = 2;
    const run = await (await startRun(system, edited, rootOrg)).execute();

    expect(run?.status).toBe('SUCCEEDED');
    expect(outcomeOf(run).warnings).toContain(
      'Top-level items of "Root" are in a different order than in the source; re-runs never change order'
    );
  });

  it('leaves the course unchanged and warns when only its slug changes on a re-run', async () => {
    const slugOrg = await createOrg('runner-slug');
    const system = sourceSystem('slug');
    const pkg = buildPackage(system, [course('g1', 'Slugged')]);
    pkg.courses[0]!.slug = `first-${runId}`;
    await (await startRun(system, pkg, slugOrg)).execute();

    const edited = structuredClone(pkg);
    edited.courses[0]!.slug = `second-${runId}`;
    const run = await (await startRun(system, edited, slugOrg)).execute();

    expect(run?.status).toBe('SUCCEEDED');
    expect(outcomeOf(run).counts).toMatchObject({ created: 0, updated: 0 });
    expect(outcomeOf(run).warnings).toContain(
      `Slug "second-${runId}" was not applied; re-runs keep the course at "first-${runId}"`
    );
  });

  it('never replaces the questions of an exercise in a published course, and says so', async () => {
    const liveOrg = await createOrg('runner-live');
    const system = sourceSystem('live');
    const pkg = buildPackage(system, [course('p1', 'Published')]);
    await (await startRun(system, pkg, liveOrg)).execute();
    const [target] = await coursesOf(liveOrg);
    await db.update(schema.course).set({ isPublished: true }).where(eq(schema.course.id, target!.id));

    const edited = structuredClone(pkg);
    (edited.courses[0]!.exercises[0]!.questions[0] as { question: string }).question = 'Pick another';
    const plan = await planMigration({
      organizationId: liveOrg,
      sourceSystem: system,
      isPaidPlan: true,
      remainingSeats: 100,
      package: edited as unknown as Parameters<typeof planMigration>[0]['package']
    });
    expect(plan.courses[0]!.warnings).toContain(
      'Exercise "Quiz" will not be updated because the course is live; edit it by hand'
    );
    const run = await (await startRun(system, edited, liveOrg)).execute();

    expect(run?.status).toBe('SUCCEEDED');
    expect(outcomeOf(run).counts).toMatchObject({ updated: 0 });
    expect(outcomeOf(run).warnings).toContain(
      'Exercise "Quiz" not updated because the course is live; edit it by hand'
    );
    const [exercise] = await db
      .select({ id: schema.exercise.id })
      .from(schema.exercise)
      .where(eq(schema.exercise.courseId, target!.id));
    const questions = await db
      .select({ title: schema.question.title })
      .from(schema.question)
      .where(eq(schema.question.exerciseId, exercise!.id));
    expect(questions.map((question) => question.title)).toEqual(['Pick one']);
  });

  it('counts an exercise that cannot be imported as a failed item and ends PARTIAL', async () => {
    const quizOrg = await createOrg('runner-quiz');
    const system = sourceSystem('quiz');
    const pkg = buildPackage(system, [course('q1', 'Quiz course')]);
    pkg.courses[0]!.exercises[0]!.questions = [
      {
        sourceId: 'q1-one',
        question: 'Pick one',
        questionTypeId: 1,
        points: 1,
        options: [{ label: 'Only', isCorrect: true }]
      }
    ];

    const run = await (await startRun(system, pkg, quizOrg)).execute();

    expect(run?.status).toBe('PARTIAL');
    expect(outcomeOf(run).failedItems).toEqual([expect.objectContaining({ kind: 'exercise', sourceId: 'q1-e1' })]);
    expect((run?.counts as { itemsFailed: number }).itemsFailed).toBe(1);
    const [target] = await coursesOf(quizOrg);
    expect(await db.select().from(schema.exercise).where(eq(schema.exercise.courseId, target!.id))).toEqual([]);
  });

  it('ends FAILED when nothing lands and PARTIAL when a student is invalid', async () => {
    const failedOrg = await createOrg('runner-failed');
    const failedSystem = sourceSystem('failed');
    const failed = await (
      await startRun(failedSystem, buildPackage(failedSystem, [course('f1', 'F', 'Boom')]), failedOrg)
    ).execute();
    expect(failed?.status).toBe('FAILED');

    const system = sourceSystem('staff');
    const pkg = buildPackage(system, [course('s1', 'Staff course')]);
    pkg.students.push({ sourceId: 'u2', email: staffEmail.toUpperCase(), enrollments: [{ courseSourceId: 's1' }] });
    const partial = await (await startRun(system, pkg)).execute();

    expect(partial?.status).toBe('PARTIAL');
    expect((partial?.report as { students: Array<{ sourceId: string; reason?: string }> }).students).toContainEqual(
      expect.objectContaining({ sourceId: 'u2', status: 'invalid', reason: 'STAFF_EMAIL' })
    );
  });

  it('stops at the next step when cancelled', async () => {
    const system = sourceSystem('cancel');
    const { run, execute } = await startRun(system, buildPackage(system, [course('x1', 'Cancelled')]));
    await requestMigrationRunCancel(orgId, run.id);

    const result = await execute();

    expect(result?.status).toBe('CANCELLED');
    expect((await coursesOf(orgId)).map((row) => row.title)).not.toContain('Cancelled');
  });

  it('reports the courses an earlier attempt committed when a retry is cancelled', async () => {
    const cancelOrg = await createOrg('runner-cancel-retry');
    const system = sourceSystem('cancel-retry');
    const { run, execute } = await startRun(system, buildPackage(system, [course('w1', 'W One')]), cancelOrg);
    spies.crashStudentsOnce = true;
    await expect(execute()).rejects.toThrow('worker crashed');
    await requestMigrationRunCancel(cancelOrg, run.id);

    const cancelled = await execute();

    expect(cancelled?.status).toBe('CANCELLED');
    expect(outcomeOf(cancelled)).toMatchObject({ sourceId: 'w1', status: 'committed' });
  });

  it('resumes after a crash without writing committed courses again', async () => {
    const resumeOrg = await createOrg('runner-resume');
    const system = sourceSystem('resume');
    const { execute } = await startRun(
      system,
      buildPackage(system, [course('k1', 'K One'), course('k2', 'K Two')]),
      resumeOrg
    );

    spies.crashStudentsOnce = true;
    await expect(execute()).rejects.toThrow('worker crashed');
    expect(spies.courseWrites).toBe(2);

    const resumed = await execute();
    expect(resumed?.status).toBe('SUCCEEDED');
    expect(spies.courseWrites).toBe(2);
    expect(spies.createCourseCalls).toBe(2);
    expect(await coursesOf(resumeOrg)).toHaveLength(2);
  });

  it('marks a run whose retries ran out PARTIAL when a course landed', async () => {
    const exhaustedOrg = await createOrg('runner-exhausted');
    const system = sourceSystem('exhausted');
    const { run, execute } = await startRun(system, buildPackage(system, [course('z1', 'Z One')]), exhaustedOrg);
    spies.crashStudentsOnce = true;
    await expect(execute()).rejects.toThrow('worker crashed');

    const finished = await finishExhaustedMigrationRun(exhaustedOrg, run.id);

    expect(finished?.status).toBe('PARTIAL');
  });

  it('fails a run that never started once its retries ran out, which frees its source', async () => {
    const system = sourceSystem('never-started');
    const { run } = await startRun(system, buildPackage(system, [course('n1', 'Never')]));

    const finished = await finishExhaustedMigrationRun(orgId, run.id);

    expect(finished).toMatchObject({ status: 'FAILED', error: { code: 'RETRIES_EXHAUSTED' } });
    await expect(startRun(system, buildPackage(system))).resolves.toBeDefined();
  });

  it('cancels a run that never started when its cancel was accepted before its retries ran out', async () => {
    const system = sourceSystem('never-started-cancelled');
    const { run } = await startRun(system, buildPackage(system, [course('c1', 'Cancelled')]));
    await requestMigrationRunCancel(orgId, run.id);

    const finished = await finishExhaustedMigrationRun(orgId, run.id);

    expect(finished).toMatchObject({ status: 'CANCELLED', error: null });
    await expect(startRun(system, buildPackage(system))).resolves.toBeDefined();
  });

  it('ends runs left QUEUED or ANALYZING with no live job, which frees their source', async () => {
    const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
    const lost = await startRun(sourceSystem('reap-lost'), buildPackage(sourceSystem('reap-lost')));
    const failedJob = await startRun(sourceSystem('reap-failed'), buildPackage(sourceSystem('reap-failed')));
    const waiting = await startRun(sourceSystem('reap-waiting'), buildPackage(sourceSystem('reap-waiting')));
    const recent = await startRun(sourceSystem('reap-recent'), buildPackage(sourceSystem('reap-recent')));
    const analyzing = await createMigrationRun({
      organizationId: orgId,
      createdByProfileId: actorId,
      channel: 'public_api',
      sourceSystem: sourceSystem('reap-analyzing'),
      inputKind: 'package_json'
    });
    await requestMigrationRunCancel(orgId, analyzing.id);
    await db
      .update(schema.migrationRun)
      .set({ updatedAt: hourAgo })
      .where(inArray(schema.migrationRun.id, [lost.run.id, failedJob.run.id, waiting.run.id, analyzing.id]));
    spies.jobStates = { [failedJob.run.id]: 'failed', [waiting.run.id]: 'waiting' };

    const reaped = await reapStalledMigrationRuns(cutoff);

    const ours = [lost.run.id, failedJob.run.id, waiting.run.id, recent.run.id, analyzing.id];
    expect(
      reaped
        .map((run) => run.id)
        .filter((id) => ours.includes(id))
        .sort()
    ).toEqual([lost.run.id, failedJob.run.id, analyzing.id].sort());
    expect(await getMigrationRun(orgId, lost.run.id)).toMatchObject({
      status: 'FAILED',
      error: { code: 'RUN_STALLED' }
    });
    expect((await getMigrationRun(orgId, failedJob.run.id))?.status).toBe('FAILED');
    expect((await getMigrationRun(orgId, analyzing.id))?.status).toBe('CANCELLED');
    expect((await getMigrationRun(orgId, waiting.run.id))?.status).toBe('QUEUED');
    expect((await getMigrationRun(orgId, recent.run.id))?.status).toBe('QUEUED');
    await expect(startRun(sourceSystem('reap-lost'), buildPackage(sourceSystem('reap-lost')))).resolves.toBeDefined();
  });

  it('ends a RUNNING run whose job died without saving its result, keeping the courses it imported', async () => {
    const stalledOrg = await createOrg('runner-stalled');
    const system = sourceSystem('reap-running');
    const aliveSystem = sourceSystem('reap-alive');
    const dead = await startRun(system, buildPackage(system, [course('r1', 'R One')]), stalledOrg);
    const alive = await startRun(aliveSystem, buildPackage(aliveSystem), stalledOrg);
    spies.crashStudentsOnce = true;
    await expect(dead.execute()).rejects.toThrow('worker crashed');
    const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    await db
      .update(schema.migrationRun)
      .set({ status: 'RUNNING', updatedAt: hourAgo })
      .where(inArray(schema.migrationRun.id, [dead.run.id, alive.run.id]));
    spies.jobStates = { [dead.run.id]: 'failed', [alive.run.id]: 'active' };

    await reapStalledMigrationRuns(new Date(Date.now() - 30 * 60_000).toISOString());

    expect(await getMigrationRun(stalledOrg, dead.run.id)).toMatchObject({
      status: 'PARTIAL',
      error: { code: 'RETRIES_EXHAUSTED' },
      report: { courses: [{ sourceId: 'r1', status: 'committed' }] }
    });
    expect((await getMigrationRun(stalledOrg, alive.run.id))?.status).toBe('RUNNING');
    await expect(startRun(system, buildPackage(system), stalledOrg)).resolves.toBeDefined();
  });

  it('does nothing for a run of another organization', async () => {
    const system = sourceSystem('isolation');
    const { run } = await startRun(system, buildPackage(system, [course('i1', 'Isolated')]));
    const otherOrg = await createOrg('runner-isolation');

    const result = await runMigration({
      organizationId: otherOrg,
      runId: run.id,
      loadPackage: async () => buildPackage(system)
    });

    expect(result).toBeNull();
    expect((await getMigrationRun(orgId, run.id))?.status).toBe('QUEUED');
    expect(await coursesOf(otherOrg)).toEqual([]);
    const maps = await db
      .select()
      .from(schema.migrationSourceMap)
      .where(and(eq(schema.migrationSourceMap.organizationId, otherOrg)));
    expect(maps).toEqual([]);
  });
});
