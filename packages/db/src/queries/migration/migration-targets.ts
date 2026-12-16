import * as schema from '@db/schema';

import { and, eq, inArray, ne, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';

import { logMigrationQueryFailure } from './migration-run';

export type TMigrationContentTargetKind = 'course' | 'course_section' | 'lesson' | 'exercise' | 'block';

/**
 * Which of these targets still exist in the organization; for content inside a course, also in that course.
 * A deleted course (status DELETED) does not count, so a re-run recreates it and everything in it.
 */
export async function getLiveMigrationTargets(
  organizationId: string,
  target: { targetKind: TMigrationContentTargetKind; targetIds: string[]; courseId?: string },
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  if (target.targetIds.length === 0) return new Set();

  const liveCourse = and(
    eq(schema.group.organizationId, organizationId),
    ne(schema.course.status, 'DELETED'),
    target.courseId ? eq(schema.course.id, target.courseId) : undefined
  );

  try {
    let rows: { id: string }[];
    switch (target.targetKind) {
      case 'course':
        rows = await dbClient
          .select({ id: schema.course.id })
          .from(schema.course)
          .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
          .where(and(inArray(schema.course.id, target.targetIds), liveCourse));
        break;
      case 'course_section':
        rows = await dbClient
          .select({ id: schema.courseSection.id })
          .from(schema.courseSection)
          .innerJoin(schema.course, eq(schema.course.id, schema.courseSection.courseId))
          .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
          .where(and(inArray(schema.courseSection.id, target.targetIds), liveCourse));
        break;
      case 'lesson':
        rows = await dbClient
          .select({ id: schema.lesson.id })
          .from(schema.lesson)
          .innerJoin(schema.course, eq(schema.course.id, schema.lesson.courseId))
          .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
          .where(and(inArray(schema.lesson.id, target.targetIds), liveCourse));
        break;
      case 'exercise':
        rows = await dbClient
          .select({ id: schema.exercise.id })
          .from(schema.exercise)
          .innerJoin(schema.course, eq(schema.course.id, schema.exercise.courseId))
          .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
          .where(and(inArray(schema.exercise.id, target.targetIds), liveCourse));
        break;
      case 'block':
        rows = await dbClient
          .select({ id: schema.block.id })
          .from(schema.block)
          .where(and(inArray(schema.block.id, target.targetIds), eq(schema.block.organizationId, organizationId)));
        break;
    }

    return new Set(rows.map((row) => row.id));
  } catch (error) {
    logMigrationQueryFailure('getLiveMigrationTargets', error);
    throw new Error('Failed to check migration targets');
  }
}

/** Whether any student has submitted this exercise; a re-run never replaces questions students have answered. */
export async function hasExerciseSubmissions(exerciseId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.submission.id })
      .from(schema.submission)
      .where(eq(schema.submission.exerciseId, exerciseId))
      .limit(1);

    return Boolean(row);
  } catch (error) {
    logMigrationQueryFailure('hasExerciseSubmissions', error);
    throw new Error('Failed to check exercise submissions');
  }
}

/**
 * Gives an imported course the slug it had in the source, or that slug with the first free numeric suffix.
 * Imports of the same slug wait for each other inside the transaction that writes the course. Returns the slug it set.
 */
export async function setImportedCourseSlug(courseId: string, slug: string, dbClient: DbOrTxClient = db) {
  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtext(${`course-slug:${slug}`}))`);
    const taken = await dbClient
      .select({ slug: schema.course.slug })
      .from(schema.course)
      .where(
        and(
          ne(schema.course.id, courseId),
          sql`(${schema.course.slug} = ${slug} or ${schema.course.slug} ~ ${`^${slug}-[0-9]+$`})`
        )
      );
    const used = new Set(taken.map((row) => row.slug));
    let candidate = slug;
    for (let suffix = 2; used.has(candidate); suffix += 1) candidate = `${slug}-${suffix}`;

    await dbClient.update(schema.course).set({ slug: candidate }).where(eq(schema.course.id, courseId));

    return candidate;
  } catch (error) {
    logMigrationQueryFailure('setImportedCourseSlug', error);
    throw new Error('Failed to set course slug');
  }
}

/** Blocks of this organization placed in this lesson, with the version an update must name. */
export async function getMigrationLessonBlocks(
  organizationId: string,
  lessonId: string,
  blockIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, { type: string; version: number }>> {
  if (blockIds.length === 0) return new Map();

  try {
    const rows = await dbClient
      .select({ id: schema.block.id, type: schema.block.type, version: schema.block.version })
      .from(schema.block)
      .innerJoin(schema.blockPlacement, eq(schema.blockPlacement.blockId, schema.block.id))
      .where(
        and(
          inArray(schema.block.id, blockIds),
          eq(schema.block.organizationId, organizationId),
          eq(schema.blockPlacement.lessonId, lessonId)
        )
      );

    return new Map(rows.map((row) => [row.id, { type: row.type, version: row.version }]));
  } catch (error) {
    logMigrationQueryFailure('getMigrationLessonBlocks', error);
    throw new Error('Failed to get lesson blocks');
  }
}

export type TMigrationCourseOutline = {
  sections: { id: string; order: number | null }[];
  lessons: { id: string; order: number | null; sectionId: string | null }[];
  exercises: { id: string; order: number | null; sectionId: string | null; lessonId: string | null }[];
};

/** Where a course's sections, lessons and exercises sit now, to compare with the source after a run. */
export async function getMigrationCourseOutline(
  organizationId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TMigrationCourseOutline> {
  try {
    const [course] = await dbClient
      .select({ id: schema.course.id })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(and(eq(schema.course.id, courseId), eq(schema.group.organizationId, organizationId)));
    if (!course) return { sections: [], lessons: [], exercises: [] };

    const sections = await dbClient
      .select({ id: schema.courseSection.id, order: schema.courseSection.order })
      .from(schema.courseSection)
      .where(eq(schema.courseSection.courseId, courseId));
    const lessons = await dbClient
      .select({ id: schema.lesson.id, order: schema.lesson.order, sectionId: schema.lesson.sectionId })
      .from(schema.lesson)
      .where(eq(schema.lesson.courseId, courseId));
    const exercises = await dbClient
      .select({
        id: schema.exercise.id,
        order: schema.exercise.order,
        sectionId: schema.exercise.sectionId,
        lessonId: schema.exercise.lessonId
      })
      .from(schema.exercise)
      .where(eq(schema.exercise.courseId, courseId));

    return { sections, lessons, exercises };
  } catch (error) {
    logMigrationQueryFailure('getMigrationCourseOutline', error);
    throw new Error('Failed to read the course outline');
  }
}

/** This organization's blocks in a lesson, in the order students see them. */
export async function getMigrationLessonBlockOrder(
  organizationId: string,
  lessonId: string,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  try {
    const rows = await dbClient
      .select({ id: schema.block.id })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(and(eq(schema.blockPlacement.lessonId, lessonId), eq(schema.block.organizationId, organizationId)))
      .orderBy(sql`${schema.blockPlacement.position} COLLATE "C"`);

    return rows.map((row) => row.id);
  } catch (error) {
    logMigrationQueryFailure('getMigrationLessonBlockOrder', error);
    throw new Error('Failed to read the lesson block order');
  }
}

/** This organization's uploaded asset stored at the key, so a re-run finds a file it already copied. */
export async function getMigrationAssetByStorageKey(
  organizationId: string,
  storageKey: string,
  dbClient: DbOrTxClient = db
): Promise<typeof schema.asset.$inferSelect | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.asset)
      .where(
        and(
          eq(schema.asset.organizationId, organizationId),
          eq(schema.asset.provider, 'upload'),
          eq(schema.asset.storageKey, storageKey)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    logMigrationQueryFailure('getMigrationAssetByStorageKey', error);
    throw new Error('Failed to read the asset');
  }
}

/** Organization member ids for these emails, matched like the student lookups: the profile email first. */
export async function getMigrationMemberIdsByEmails(
  organizationId: string,
  emails: string[],
  dbClient: DbOrTxClient = db
): Promise<{ memberId: string; email: string }[]> {
  const normalized = [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
  if (normalized.length === 0) return [];

  const matchEmail = sql<string>`lower(trim(coalesce(${schema.profile.email}, ${schema.organizationmember.email})))`;
  try {
    const rows = await dbClient
      .select({ memberId: schema.organizationmember.id, email: matchEmail })
      .from(schema.organizationmember)
      .leftJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
      .where(and(eq(schema.organizationmember.organizationId, organizationId), inArray(matchEmail, normalized)));

    return rows.map((row) => ({ memberId: String(row.memberId), email: row.email }));
  } catch (error) {
    logMigrationQueryFailure('getMigrationMemberIdsByEmails', error);
    throw new Error('Failed to read organization members');
  }
}
