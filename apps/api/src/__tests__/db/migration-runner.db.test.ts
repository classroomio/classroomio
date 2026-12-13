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
  crashStudentsOnce: false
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

const { runMigration, finishExhaustedMigrationRun } = await import('@cio/core/services/migration/runner');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard isolation and must not skip');
}

type TPackage = {
  formatVersion: 1;
  source: { system: string };
  courses: Array<
    Record<string, unknown> & { sourceId: string; title: string; lessons: Array<Record<string, unknown>> }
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
