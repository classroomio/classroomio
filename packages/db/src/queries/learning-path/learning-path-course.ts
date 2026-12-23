import { and, asc, eq, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { INSTRUCTOR_ROLE_LABEL, ROLE } from '@cio/utils/constants';
import {
  requirementNeedsExercise,
  type TLearningPathCourseRequirement,
  type TLearningPathDueKind
} from '@cio/utils/functions/learning-path-course-rules';

import * as schema from '../../schema';
import type { TLearningPath, TLearningPathCourse, TLearningPathMember } from '../../types';

export interface TLearningPathCourseDetail {
  id: string;
  learningPathId: string;
  courseId: string;
  order: number;
  addedAt: string;
  title: string;
  slug: string | null;
  description: string;
  isPublished: boolean;
  isPrivate: boolean;
  cost: number;
  currency: string;
  coverImage: string | null;
  /** Alt text for the course banner; null or empty means decorative. */
  coverImageAlt: string | null;
  lessonsCount: number;
  exercisesCount: number;
  instructor?: {
    name?: string;
    role?: string;
    imgUrl?: string;
  } | null;
  /** 1-based place among learner-visible slots; null while hidden or unpublished. */
  learnerPosition: number | null;
  isActive: boolean;
  visibility: TLearningPathCourseVisibility;
  activeSince: string;
  requirement: TLearningPathCourseRequirement;
  /** The requirement names an exercise that is no longer in the course; it is evaluated as course completion. */
  requirementNeedsAttention: boolean;
  requiredExercise: { id: string; title: string; passThreshold: number | null } | null;
  dueKind: TLearningPathDueKind;
  dueDate: string | null;
  dueDays: number | null;
  estimatedMinutes: number | null;
}

export interface TPathCourseAliases {
  link: SQL;
  course: SQL;
}

const PATH_COURSE_TABLE_ALIASES: TPathCourseAliases = {
  link: sql`${schema.learningPathCourse}`,
  course: sql`${schema.course}`
};

/**
 * Which of a path's courses a query covers. `visible`: the courses learners
 * see, take and complete ({@link pathCourseIsActiveSql}). `linked`: every
 * course still in the path, unpublished ones included
 * ({@link pathCourseIsLinkedSql}), for admins and for enrollment grants.
 * `discoverable`: the visible courses that are not private, for anyone who is
 * not yet a member of the path.
 */
export type TPathCourseScope = 'visible' | 'linked' | 'discoverable';

/**
 * Whether a path's course link is still part of the path for its admins: the
 * link is not soft-removed and its course is not deleted. Unpublished courses
 * stay linked. Admin listings, reorder, enrollment grants and compliance
 * records use this. Needs `course` joined to `learning_path_course`; raw
 * queries pass their aliases, query-builder ones use the table names.
 */
export function pathCourseIsLinkedSql(aliases: TPathCourseAliases = PATH_COURSE_TABLE_ALIASES): SQL<boolean> {
  return sql<boolean>`(${aliases.link}.removed_at IS NULL AND ${aliases.course}.status = 'ACTIVE')`;
}

/**
 * Whether a path's course counts for learners: linked and published. An
 * unpublished course is hidden from the path's learners: it is not listed,
 * counted or numbered for them, it does not hold back the courses after it,
 * and the path completes without it. Every query that lists, counts, orders,
 * unlocks or completes a path's courses for learners filters on this, so they
 * cannot disagree.
 */
export function pathCourseIsActiveSql(aliases: TPathCourseAliases = PATH_COURSE_TABLE_ALIASES): SQL<boolean> {
  return sql<boolean>`(${pathCourseIsLinkedSql(aliases)} AND ${aliases.link}.is_active AND COALESCE(${aliases.course}.is_published, false))`;
}

/** The path-course filter for a {@link TPathCourseScope}. */
export function pathCourseInScopeSql(
  scope: TPathCourseScope,
  aliases: TPathCourseAliases = PATH_COURSE_TABLE_ALIASES
): SQL<boolean> {
  if (scope === 'linked') return pathCourseIsLinkedSql(aliases);
  if (scope === 'discoverable')
    return sql<boolean>`(${pathCourseIsActiveSql(aliases)} AND NOT ${aliases.course}.is_private)`;

  return pathCourseIsActiveSql(aliases);
}

export const LEARNING_PATH_COURSE_VISIBILITIES = ['active', 'hidden', 'course_unpublished'] as const;
export type TLearningPathCourseVisibility = (typeof LEARNING_PATH_COURSE_VISIBILITIES)[number];

/** Why a linked slot is or is not shown to learners. An unpublished course wins over the slot switch. */
export function pathCourseVisibilitySql(
  aliases: TPathCourseAliases = PATH_COURSE_TABLE_ALIASES
): SQL<TLearningPathCourseVisibility> {
  return sql<TLearningPathCourseVisibility>`(CASE
    WHEN NOT COALESCE(${aliases.course}.is_published, false) THEN 'course_unpublished'
    WHEN NOT ${aliases.link}.is_active THEN 'hidden'
    ELSE 'active'
  END)`;
}

/**
 * 1-based position of a path course in path order (`order`, then `added_at`,
 * then `course_id`, as the journey orders them), counted among the courses in
 * `scope`: what learners see (the default), or every linked course for
 * admins. Null when the course itself is outside that scope. Stored `order`
 * is only a sort key: links to deleted courses keep their slot, so it can
 * skip numbers. Every course number shown to people comes from this. Pass the
 * link alias a raw query uses; defaults to the table name.
 */
export function pathCoursePositionSql(
  link: SQL = sql`${schema.learningPathCourse}`,
  scope: TPathCourseScope = 'visible'
): SQL<number | null> {
  const siblingIsActive = pathCourseInScopeSql(scope, { link: sql`sibling_link`, course: sql`sibling_course` });

  return sql<number | null>`(
    SELECT CASE WHEN BOOL_OR(sibling_link.id = ${link}.id) THEN COUNT(*)::int END
    FROM ${schema.learningPathCourse} sibling_link
    JOIN ${schema.course} sibling_course ON sibling_course.id = sibling_link.course_id
    WHERE sibling_link.learning_path_id = ${link}.learning_path_id
      AND ${siblingIsActive}
      AND (sibling_link."order", sibling_link.added_at, sibling_link.course_id)
        <= (${link}."order", ${link}.added_at, ${link}.course_id)
  )`;
}

export const PATH_PREVIEW_COURSE_LIMIT = 3;

export interface TPathPreviewCourse {
  title: string;
  coverImage: string | null;
}

/**
 * First courses of each path in `scope`, in path order, for the cover fan on
 * path cards: what learners see by default, every linked course on admin
 * cards. Paths without such courses get an empty list.
 */
export async function getPathPreviewCourses(
  pathIds: string[],
  dbClient: DbOrTxClient = db,
  scope: TPathCourseScope = 'visible'
): Promise<Map<string, TPathPreviewCourse[]>> {
  const previewsByPath = new Map<string, TPathPreviewCourse[]>(pathIds.map((pathId) => [pathId, []]));

  if (pathIds.length === 0) return previewsByPath;

  try {
    const ranked = dbClient
      .select({
        pathId: schema.learningPathCourse.learningPathId,
        title: schema.course.title,
        coverImage: schema.course.bannerImage,
        rank: sql<number>`ROW_NUMBER() OVER (
          PARTITION BY ${schema.learningPathCourse.learningPathId}
          ORDER BY ${schema.learningPathCourse.order}, ${schema.learningPathCourse.addedAt}, ${schema.learningPathCourse.courseId}
        )`.as('rank')
      })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(and(inArray(schema.learningPathCourse.learningPathId, pathIds), pathCourseInScopeSql(scope)))
      .as('ranked');

    const rows = await dbClient
      .select({ pathId: ranked.pathId, title: ranked.title, coverImage: ranked.coverImage })
      .from(ranked)
      .where(lte(ranked.rank, PATH_PREVIEW_COURSE_LIMIT))
      .orderBy(asc(ranked.pathId), asc(ranked.rank));

    for (const row of rows) {
      previewsByPath.get(row.pathId)?.push({ title: row.title, coverImage: row.coverImage });
    }

    return previewsByPath;
  } catch (error) {
    console.error('getPathPreviewCourses error:', error);
    throw new Error(`Failed to get path preview courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

function resolveListScope(includeHidden: boolean, discoverableOnly: boolean): TPathCourseScope {
  if (discoverableOnly) return 'discoverable';

  return includeHidden ? 'linked' : 'visible';
}

export interface TListLearningPathCoursesOptions {
  /**
   * Include the courses learners don't see (unpublished ones): for admins,
   * enrollment grants and course publishing. Off by default, so learner
   * progress, unlock and completion only read what learners see.
   */
  includeHidden?: boolean;
  /** Leave out private courses, for visitors who are not members of the path. */
  discoverableOnly?: boolean;
}

/**
 * Lists a learning path's courses in order, joined with course details and item counts: the courses
 * learners see, or every linked course with `includeHidden`. Soft-removed rows and deleted courses
 * are never returned; their progress cache is preserved for re-adds. `order` is the course's
 * position among the listed courses (`pathCoursePositionSql`), not the stored sort key.
 */
export async function listLearningPathCourses(
  learningPathId: string,
  dbClient: DbOrTxClient = db,
  { includeHidden = false, discoverableOnly = false }: TListLearningPathCoursesOptions = {}
): Promise<TLearningPathCourseDetail[]> {
  const scope = resolveListScope(includeHidden, discoverableOnly);

  try {
    const lessonsCountSql = sql<number>`
      COALESCE(
        (SELECT COUNT(*)::int
         FROM ${schema.lesson}
         WHERE ${eq(schema.lesson.courseId, schema.course.id)}),
        0
      )
    `.as('lessonsCount');

    const exercisesCountSql = sql<number>`
      COALESCE(
        (SELECT COUNT(*)::int
         FROM ${schema.exercise}
         WHERE ${eq(schema.exercise.courseId, schema.course.id)}),
        0
      )
    `.as('exercisesCount');

    const rows = await dbClient
      .select({
        id: schema.learningPathCourse.id,
        learningPathId: schema.learningPathCourse.learningPathId,
        courseId: schema.learningPathCourse.courseId,
        order: sql<number>`${pathCoursePositionSql(undefined, scope)}`,
        learnerPosition: sql<number | null>`${pathCoursePositionSql()}`,
        addedAt: schema.learningPathCourse.addedAt,
        isActive: schema.learningPathCourse.isActive,
        visibility: pathCourseVisibilitySql(),
        activeSince: schema.learningPathCourse.activeSince,
        requirement: schema.learningPathCourse.requirement,
        dueKind: schema.learningPathCourse.dueKind,
        dueDate: schema.learningPathCourse.dueDate,
        dueDays: schema.learningPathCourse.dueDays,
        estimatedMinutes: schema.course.estimatedMinutes,
        requiredExerciseId: schema.exercise.id,
        requiredExerciseTitle: schema.exercise.title,
        requiredExercisePassThreshold: schema.exercise.passThreshold,
        title: schema.course.title,
        slug: schema.course.slug,
        description: schema.course.description,
        isPublished: sql<boolean>`COALESCE(${schema.course.isPublished}, false)`,
        isPrivate: schema.course.isPrivate,
        cost: schema.course.cost,
        currency: schema.course.currency,
        coverImage: schema.course.bannerImage,
        coverImageAlt: schema.course.bannerImageAlt,
        metadata: schema.course.metadata,
        groupId: schema.course.groupId,
        lessonsCount: lessonsCountSql,
        exercisesCount: exercisesCountSql
      })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .leftJoin(
        schema.exercise,
        and(
          sql`${schema.exercise.id}::text = ${schema.learningPathCourse.requirement}->>'exerciseId'`,
          eq(schema.exercise.courseId, schema.learningPathCourse.courseId)
        )
      )
      .where(and(eq(schema.learningPathCourse.learningPathId, learningPathId), pathCourseInScopeSql(scope)))
      .orderBy(
        asc(schema.learningPathCourse.order),
        asc(schema.learningPathCourse.addedAt),
        asc(schema.learningPathCourse.courseId)
      );

    const missingGroupIds = [
      ...new Set(
        rows
          .filter((row) => {
            const instructor = (row.metadata as Record<string, unknown>)?.instructor as { name?: string } | undefined;
            return !instructor?.name && row.groupId;
          })
          .map((row) => row.groupId as string)
      )
    ];

    const teacherMap = new Map<string, { name: string; role: string; imgUrl: string }>();

    if (missingGroupIds.length > 0) {
      const teachers = await dbClient
        .select({
          groupId: schema.groupmember.groupId,
          roleId: schema.groupmember.roleId,
          fullname: schema.profile.fullname,
          avatarUrl: schema.profile.avatarUrl
        })
        .from(schema.groupmember)
        .innerJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
        .where(
          and(
            inArray(schema.groupmember.groupId, missingGroupIds),
            inArray(schema.groupmember.roleId, [ROLE.TUTOR, ROLE.ADMIN])
          )
        )
        .orderBy(
          sql`CASE WHEN ${schema.groupmember.roleId} = ${ROLE.TUTOR} THEN 0 ELSE 1 END`,
          asc(schema.groupmember.createdAt)
        );

      for (const teacher of teachers) {
        if (!teacher.groupId || !teacher.fullname) continue;

        const current = teacherMap.get(teacher.groupId);
        if (!current || (current.role === INSTRUCTOR_ROLE_LABEL.INSTRUCTOR && teacher.roleId === ROLE.TUTOR)) {
          teacherMap.set(teacher.groupId, {
            name: teacher.fullname,
            role: teacher.roleId === ROLE.TUTOR ? INSTRUCTOR_ROLE_LABEL.TUTOR : INSTRUCTOR_ROLE_LABEL.INSTRUCTOR,
            imgUrl: teacher.avatarUrl ?? ''
          });
        }
      }
    }

    return rows.map((row) => {
      const explicit = (row.metadata as Record<string, unknown>)?.instructor as {
        name?: string;
        role?: string;
        imgUrl?: string;
      } | null;

      const fallback = row.groupId ? (teacherMap.get(row.groupId) ?? null) : null;
      const instructor = (explicit?.name ? explicit : fallback) ?? null;
      const { requiredExerciseId, requiredExerciseTitle, requiredExercisePassThreshold, ...slot } = row;
      const requiredExercise = requiredExerciseId
        ? { id: requiredExerciseId, title: requiredExerciseTitle ?? '', passThreshold: requiredExercisePassThreshold }
        : null;

      return {
        ...slot,
        cost: Number(row.cost || 0),
        coverImage: row.coverImage ?? null,
        lessonsCount: Number(row.lessonsCount || 0),
        exercisesCount: Number(row.exercisesCount || 0),
        instructor,
        requiredExercise,
        requirementNeedsAttention: requirementNeedsExercise(row.requirement.kind) && !requiredExercise
      };
    });
  } catch (error) {
    console.error('listLearningPathCourses error:', error);
    throw new Error(
      `Failed to list courses for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Appends a course to the end of a learning path atomically.
 * Re-adds a soft-removed row when present so prior member progress cache is preserved.
 */
export async function addCourseToPath(
  learningPathId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCourse> {
  const run = async (tx: DbOrTxClient): Promise<TLearningPathCourse> => {
    // 1. Check if the record already exists
    const [existingRow] = await tx
      .select()
      .from(schema.learningPathCourse)
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          eq(schema.learningPathCourse.courseId, courseId)
        )
      )
      .limit(1);

    // If it already exists and is active, return it immediately
    if (existingRow && !existingRow.removedAt) {
      return existingRow;
    }

    // 2. Lock the learning path row to serialize concurrent order allocation
    await tx
      .select({ id: schema.learningPath.id })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.id, learningPathId))
      .for('update');

    // 3. Calculate the next order atomically within the transaction
    const [maxRow] = await tx
      .select({
        maxOrder: sql<number>`COALESCE(MAX(${schema.learningPathCourse.order}), 0)::int`
      })
      .from(schema.learningPathCourse)
      .where(
        and(eq(schema.learningPathCourse.learningPathId, learningPathId), isNull(schema.learningPathCourse.removedAt))
      );

    const nextOrder = (maxRow?.maxOrder ?? 0) + 1;

    // 4. If it exists and was soft-deleted, update it directly by ID
    if (existingRow) {
      const [restored] = await tx
        .update(schema.learningPathCourse)
        .set({ order: nextOrder, removedAt: null })
        .where(eq(schema.learningPathCourse.id, existingRow.id))
        .returning();

      if (!restored) {
        throw new Error('Failed to re-add course to learning path');
      }
      return restored;
    }

    // 5. Otherwise, insert a new record.
    // onConflictDoUpdate acts as a bulletproof safety net against concurrent race conditions.
    const [created] = await tx
      .insert(schema.learningPathCourse)
      .values({
        learningPathId,
        courseId,
        order: nextOrder
      })
      .onConflictDoUpdate({
        target: [schema.learningPathCourse.learningPathId, schema.learningPathCourse.courseId],
        set: {
          order: nextOrder,
          removedAt: null
        }
      })
      .returning();

    if (!created) {
      throw new Error('Failed to add course to learning path');
    }

    return created;
  };

  try {
    return await (dbClient === db ? db.transaction(run) : run(dbClient));
  } catch (error) {
    console.error('addCourseToPath error:', error);
    throw new Error(
      `Failed to add course to learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Soft-removes a course from a learning path and recompacts subsequent orders.
 * Preserves member progress cache, enrollments, and the course entity so
 * re-adding the course restores prior progress.
 */
export async function removeCourseFromPath(
  learningPathId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCourse | null> {
  const run = async (tx: DbOrTxClient): Promise<TLearningPathCourse | null> => {
    const [removed] = await tx
      .update(schema.learningPathCourse)
      .set({ removedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          eq(schema.learningPathCourse.courseId, courseId),
          isNull(schema.learningPathCourse.removedAt)
        )
      )
      .returning();

    if (!removed) {
      return null;
    }

    const remaining = await tx
      .select({ id: schema.learningPathCourse.id })
      .from(schema.learningPathCourse)
      .where(
        and(eq(schema.learningPathCourse.learningPathId, learningPathId), isNull(schema.learningPathCourse.removedAt))
      )
      .orderBy(asc(schema.learningPathCourse.order));

    if (remaining.length > 0) {
      const orderCase = sql<number>`(CASE ${schema.learningPathCourse.id} ${sql.join(
        remaining.map((row, index) => sql`WHEN ${row.id} THEN ${index + 1}::integer`),
        sql` `
      )} END)::integer`;

      await tx
        .update(schema.learningPathCourse)
        .set({ order: orderCase })
        .where(
          and(
            eq(schema.learningPathCourse.learningPathId, learningPathId),
            inArray(
              schema.learningPathCourse.id,
              remaining.map((row) => row.id)
            )
          )
        );
    }

    return removed;
  };

  try {
    return await (dbClient === db ? db.transaction(run) : run(dbClient));
  } catch (error) {
    console.error('removeCourseFromPath error:', error);
    throw new Error(
      `Failed to remove course from learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Reorders courses in a learning path to match the array order.
 * Validates the submission is an exact permutation of the path's linked
 * courses (the ones `getLinkedCourseIdsInPath` returns, unpublished ones
 * included), then applies all order changes atomically. Links to deleted courses keep their relative order
 * after the active ones. Safe to call inside an outer transaction (reuses the
 * provided client) or standalone.
 */
export async function reorderLearningPathCourses(
  learningPathId: string,
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<void> {
  const applyReorder = async (client: DbOrTxClient): Promise<void> => {
    const liveLinks = await client
      .select({ courseId: schema.learningPathCourse.courseId, isActive: pathCourseIsLinkedSql() })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(
        and(eq(schema.learningPathCourse.learningPathId, learningPathId), isNull(schema.learningPathCourse.removedAt))
      )
      .orderBy(asc(schema.learningPathCourse.order));

    const existingIds = liveLinks.filter((link) => link.isActive).map((link) => link.courseId);
    const inactiveCourseIds = liveLinks.filter((link) => !link.isActive).map((link) => link.courseId);
    const orderedCourseIds = [...courseIds, ...inactiveCourseIds];
    const existingSet = new Set(existingIds);
    const submittedSet = new Set(courseIds);

    if (
      courseIds.length !== existingIds.length ||
      submittedSet.size !== courseIds.length ||
      !courseIds.every((id) => existingSet.has(id))
    ) {
      throw new Error(
        `Cannot reorder learning path "${learningPathId}": submitted courses must be an exact permutation of the path's courses`
      );
    }

    const orderCase = sql<number>`(CASE ${schema.learningPathCourse.courseId} ${sql.join(
      orderedCourseIds.map((courseId, index) => sql`WHEN ${courseId} THEN ${index + 1}::integer`),
      sql` `
    )} END)::integer`;

    await client
      .update(schema.learningPathCourse)
      .set({ order: orderCase })
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          inArray(schema.learningPathCourse.courseId, orderedCourseIds)
        )
      );
  };

  try {
    return await (dbClient === db ? db.transaction(applyReorder) : applyReorder(dbClient));
  } catch (error) {
    console.error('reorderLearningPathCourses error:', error);
    throw new Error(
      `Failed to reorder learning path courses: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Ordered course ids of a path's courses in `scope`, in path order. */
async function listPathCourseIds(
  learningPathId: string,
  scope: TPathCourseScope,
  dbClient: DbOrTxClient
): Promise<string[]> {
  try {
    const rows = await dbClient
      .select({ courseId: schema.learningPathCourse.courseId })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(and(eq(schema.learningPathCourse.learningPathId, learningPathId), pathCourseInScopeSql(scope)))
      .orderBy(
        asc(schema.learningPathCourse.order),
        asc(schema.learningPathCourse.addedAt),
        asc(schema.learningPathCourse.courseId)
      );

    return rows.map((r) => r.courseId);
  } catch (error) {
    console.error('listPathCourseIds error:', error);
    throw new Error(
      `Failed to get course ids in learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Ordered ids of the courses learners see in a path (`pathCourseIsActiveSql`).
 * Path progress, unlock order and completion require exactly these.
 */
export async function getCourseIdsInPath(
  learningPathId: string,
  dbClient: DbOrTxClient = db,
  scope: TPathCourseScope = 'visible'
): Promise<string[]> {
  return listPathCourseIds(learningPathId, scope, dbClient);
}

/**
 * Ordered ids of every course still in a path (`pathCourseIsLinkedSql`),
 * unpublished ones included. Enrollment grants, compliance records and admin
 * reorders cover these, so a course is ready for the path's learners the
 * moment it is published.
 */
export async function getLinkedCourseIdsInPath(learningPathId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  return listPathCourseIds(learningPathId, 'linked', dbClient);
}

/**
 * Whether any linked course in the path is private, unpublished ones
 * included, which keeps the path from being joined without an admin
 * enrolling the learner.
 */
export async function pathHasPrivateCourse(learningPathId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ courseId: schema.learningPathCourse.courseId })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          pathCourseIsLinkedSql(),
          eq(schema.course.isPrivate, true)
        )
      )
      .limit(1);

    return Boolean(row);
  } catch (error) {
    console.error('pathHasPrivateCourse error:', error);
    throw new Error(
      `Failed to check private courses in learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Whether a course is one of the courses learners see in a learning path.
 */
export async function isCourseInPath(
  learningPathId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.learningPathCourse.id })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          eq(schema.learningPathCourse.courseId, courseId),
          pathCourseIsActiveSql()
        )
      )
      .limit(1);

    return Boolean(row);
  } catch (error) {
    console.error('isCourseInPath error:', error);
    throw new Error(
      `Failed to check if course is in path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Active, published learning paths the member is enrolled in that show the
 * given course to learners. A path where the course is unpublished is not
 * returned: the course is not part of it for learners. An unpublished path is
 * hidden from its learners, so it neither locks the course nor tracks progress.
 */
export async function getPathsContainingCourseForMember(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPath[]> {
  try {
    const rows = await dbClient
      .select({
        learningPath: schema.learningPath
      })
      .from(schema.learningPath)
      .innerJoin(schema.learningPathCourse, eq(schema.learningPathCourse.learningPathId, schema.learningPath.id))
      .innerJoin(schema.course, eq(schema.course.id, schema.learningPathCourse.courseId))
      .innerJoin(schema.learningPathMember, eq(schema.learningPathMember.learningPathId, schema.learningPath.id))
      .where(
        and(
          eq(schema.learningPathCourse.courseId, courseId),
          pathCourseIsActiveSql(),
          eq(schema.learningPathMember.profileId, profileId),
          isNull(schema.learningPathMember.removedAt),
          eq(schema.learningPath.status, 'ACTIVE'),
          eq(schema.learningPath.isPublished, true)
        )
      );

    return rows.map((r) => r.learningPath);
  } catch (error) {
    console.error('getPathsContainingCourseForMember error:', error);
    throw new Error(
      `Failed to get paths containing course for member: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Ids of the active learning paths that hold the course, published or not.
 * Publishing or unpublishing the course changes what these paths' learners
 * see, so each needs its progress synced.
 */
export async function listPathIdsContainingCourse(courseId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  try {
    const rows = await dbClient
      .selectDistinct({ pathId: schema.learningPathCourse.learningPathId })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.course.id, schema.learningPathCourse.courseId))
      .innerJoin(schema.learningPath, eq(schema.learningPath.id, schema.learningPathCourse.learningPathId))
      .where(
        and(
          eq(schema.learningPathCourse.courseId, courseId),
          pathCourseIsLinkedSql(),
          eq(schema.learningPath.status, 'ACTIVE')
        )
      );

    return rows.map((row) => row.pathId);
  } catch (error) {
    console.error('listPathIdsContainingCourse error:', error);
    throw new Error(
      `Failed to list learning paths containing course "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TLearningPathCourseSlotPatch {
  requirement?: TLearningPathCourseRequirement;
  isActive?: boolean;
  dueKind?: TLearningPathDueKind;
  dueDate?: string | null;
  dueDays?: number | null;
}

/** A linked slot of a path by course, or null when the course is not linked to the path. */
export async function getLearningPathCourseSlot(
  learningPathId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCourse | null> {
  try {
    const [row] = await dbClient
      .select({ slot: schema.learningPathCourse })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          eq(schema.learningPathCourse.courseId, courseId),
          pathCourseIsLinkedSql()
        )
      )
      .limit(1);

    return row?.slot ?? null;
  } catch (error) {
    console.error('getLearningPathCourseSlot error:', error);
    throw new Error(
      `Failed to get learning path course slot: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Updates a slot's requirement, due settings or visibility. Switching a slot back on restarts its
 * `activeSince`, which relative due dates count from. Returns null when the slot is not linked.
 */
export async function updateLearningPathCourseSlot(
  slotId: string,
  patch: TLearningPathCourseSlotPatch,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathCourse | null> {
  try {
    const reactivated = patch.isActive === true;
    const activeSince = reactivated
      ? sql`CASE WHEN ${schema.learningPathCourse.isActive} THEN ${schema.learningPathCourse.activeSince} ELSE now() END`
      : undefined;

    const [updated] = await dbClient
      .update(schema.learningPathCourse)
      .set({ ...patch, ...(activeSince ? { activeSince } : {}) })
      .where(and(eq(schema.learningPathCourse.id, slotId), isNull(schema.learningPathCourse.removedAt)))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('updateLearningPathCourseSlot error:', error);
    throw new Error(
      `Failed to update learning path course slot: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Whether an exercise belongs to a course, for validating a slot's required exercise. */
export async function exerciseBelongsToCourse(
  exerciseId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.exercise.id })
      .from(schema.exercise)
      .where(and(eq(schema.exercise.id, exerciseId), eq(schema.exercise.courseId, courseId)))
      .limit(1);

    return Boolean(row);
  } catch (error) {
    console.error('exerciseBelongsToCourse error:', error);
    throw new Error(`Failed to check exercise course: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface TMemberPathLinkForCourse {
  path: TLearningPath;
  member: TLearningPathMember;
  /** The slot counts for learners (switched on, course published). */
  isVisible: boolean;
}

/**
 * Every active path the profile is a live member of that links the course, hidden slots included,
 * with the membership and whether the slot is visible to learners.
 */
export async function getMemberPathLinksForCourse(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TMemberPathLinkForCourse[]> {
  try {
    const rows = await dbClient
      .select({
        path: schema.learningPath,
        member: schema.learningPathMember,
        isVisible: pathCourseIsActiveSql()
      })
      .from(schema.learningPath)
      .innerJoin(schema.learningPathCourse, eq(schema.learningPathCourse.learningPathId, schema.learningPath.id))
      .innerJoin(schema.course, eq(schema.course.id, schema.learningPathCourse.courseId))
      .innerJoin(schema.learningPathMember, eq(schema.learningPathMember.learningPathId, schema.learningPath.id))
      .where(
        and(
          eq(schema.learningPathCourse.courseId, courseId),
          pathCourseIsLinkedSql(),
          eq(schema.learningPathMember.profileId, profileId),
          isNull(schema.learningPathMember.removedAt),
          eq(schema.learningPath.status, 'ACTIVE')
        )
      );

    return rows.map((row) => ({ path: row.path, member: row.member, isVisible: Boolean(row.isVisible) }));
  } catch (error) {
    console.error('getMemberPathLinksForCourse error:', error);
    throw new Error(
      `Failed to get member path links for course: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TCourseAuthor {
  profileId: string;
  name: string;
  avatarUrl: string | null;
}

/** Tutors of each course, oldest first, for showing who made a course. Courses without tutors map to []. */
export async function getCourseAuthors(
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, TCourseAuthor[]>> {
  const authorsByCourse = new Map<string, TCourseAuthor[]>(courseIds.map((courseId) => [courseId, []]));
  if (courseIds.length === 0) return authorsByCourse;

  try {
    const rows = await dbClient
      .select({
        courseId: schema.course.id,
        profileId: schema.profile.id,
        name: schema.profile.fullname,
        avatarUrl: schema.profile.avatarUrl
      })
      .from(schema.course)
      .innerJoin(schema.groupmember, eq(schema.groupmember.groupId, schema.course.groupId))
      .innerJoin(schema.profile, eq(schema.profile.id, schema.groupmember.profileId))
      .where(and(inArray(schema.course.id, courseIds), eq(schema.groupmember.roleId, ROLE.TUTOR)))
      .orderBy(asc(schema.groupmember.createdAt));

    for (const row of rows) {
      if (!row.name) continue;

      authorsByCourse.get(row.courseId)?.push({ profileId: row.profileId, name: row.name, avatarUrl: row.avatarUrl });
    }

    return authorsByCourse;
  } catch (error) {
    console.error('getCourseAuthors error:', error);
    throw new Error(`Failed to get course authors: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
