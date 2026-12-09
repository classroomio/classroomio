import * as schema from '@db/schema';

import { and, asc, desc, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { COURSE_STATUS_MERGED, type TCourseMergeStatus } from '@cio/utils/constants/course-merge';
import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '@db/drizzle';
import { courseOwnsGroupSql } from '@db/queries/cohort/cohort-course';

export type TCourseMergeRow = typeof schema.courseMerge.$inferSelect;
export type TCourseMergeChangeRow = typeof schema.courseMergeChange.$inferSelect;

/** One column a merge rewrote, or a row it created (`columnName = CREATED_ROW`). */
export type TMergeChange = {
  tableName: TMergeTable;
  rowId: string;
  columnName: string;
  oldValue: unknown;
  newValue: unknown;
};

/** A column value a merge writes: scalars, or a JSON object or array for jsonb and array columns. */
export type TMergeValue = string | number | boolean | null | Record<string, unknown> | unknown[];

/** Marks a change-log entry for a row the merge inserted; undo deletes the row. */
export const MERGE_CREATED_ROW = '__created__';

/**
 * Tables a merge may write, with their id column type. Table and column names reach SQL only from this list and
 * from the fixed remap specs in the merge service, never from request input.
 */
const MERGE_TABLE_ID_TYPES = {
  course: 'uuid',
  course_section: 'uuid',
  lesson: 'uuid',
  exercise: 'uuid',
  submission: 'uuid',
  question_answer: 'bigint',
  lesson_completion: 'bigint',
  lesson_video_progress: 'uuid',
  lesson_comment: 'bigint',
  group_attendance: 'bigint',
  course_newsfeed: 'uuid',
  course_completion_record: 'uuid',
  course_certificate_issue: 'uuid',
  course_invite: 'uuid',
  live_session_reminder_delivery: 'uuid',
  cohort_course: 'uuid',
  cohort_course_item_override: 'uuid',
  cohort_member: 'uuid',
  cohort: 'uuid',
  tag_assignment: 'uuid',
  groupmember: 'uuid'
} as const;

export type TMergeTable = keyof typeof MERGE_TABLE_ID_TYPES;

export type TMergeCourse = {
  id: string;
  title: string;
  slug: string | null;
  status: string;
  isTemplate: boolean | null;
  isPublished: boolean | null;
  groupId: string | null;
  organizationId: string | null;
  sourceCourseId: string | null;
  mergedIntoCourseId: string | null;
  createdAt: string;
  updatedAt: string | null;
};

const mergeCourseColumns = {
  id: schema.course.id,
  title: schema.course.title,
  slug: schema.course.slug,
  status: schema.course.status,
  isTemplate: schema.course.isTemplate,
  isPublished: schema.course.isPublished,
  groupId: schema.course.groupId,
  organizationId: schema.group.organizationId,
  sourceCourseId: schema.course.sourceCourseId,
  mergedIntoCourseId: schema.course.mergedIntoCourseId,
  createdAt: schema.course.createdAt,
  updatedAt: schema.course.updatedAt
};

/** Active, non-template, published courses of an org that a merge can fold together. */
export async function listMergeableOrgCourses(organizationId: string, dbClient: DbOrTxClient = db) {
  try {
    return (await dbClient
      .select(mergeCourseColumns)
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(
        and(
          eq(schema.group.organizationId, organizationId),
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isPublished, true),
          or(isNull(schema.course.isTemplate), eq(schema.course.isTemplate, false))
        )
      )
      .orderBy(asc(schema.course.createdAt))) as TMergeCourse[];
  } catch (error) {
    console.error('listMergeableOrgCourses error:', error);
    throw new Error('Failed to list mergeable courses');
  }
}

/** The courses with these ids in the org, whatever their status. */
export async function getMergeCoursesByIds(
  organizationId: string,
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TMergeCourse[]> {
  if (courseIds.length === 0) return [];

  try {
    return (await dbClient
      .select(mergeCourseColumns)
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(
        and(eq(schema.group.organizationId, organizationId), inArray(schema.course.id, courseIds))
      )) as TMergeCourse[];
  } catch (error) {
    console.error('getMergeCoursesByIds error:', error);
    throw new Error('Failed to load courses for merge');
  }
}

/** Lesson titles per course, for copy detection. */
export async function listLessonTitlesByCourseIds(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return [];

  try {
    return await dbClient
      .select({ courseId: schema.lesson.courseId, title: schema.lesson.title })
      .from(schema.lesson)
      .where(inArray(schema.lesson.courseId, courseIds));
  } catch (error) {
    console.error('listLessonTitlesByCourseIds error:', error);
    throw new Error('Failed to list lesson titles');
  }
}

/** Student profile ids per course, from its Direct group and its cohort link groups, for copy detection. */
export async function listStudentProfileIdsByCourseIds(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return [];

  try {
    return await dbClient
      .selectDistinct({ courseId: schema.course.id, profileId: schema.groupmember.profileId })
      .from(schema.course)
      .innerJoin(schema.groupmember, courseOwnsGroupSql(schema.groupmember.groupId))
      .where(and(inArray(schema.course.id, courseIds), eq(schema.groupmember.roleId, ROLE.STUDENT)));
  } catch (error) {
    console.error('listStudentProfileIdsByCourseIds error:', error);
    throw new Error('Failed to list course students');
  }
}

/** Ordered blocks of each lesson, for comparing lesson content across copies. */
export async function listLessonBlockContent(lessonIds: string[], dbClient: DbOrTxClient = db) {
  if (lessonIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        lessonId: schema.blockPlacement.lessonId,
        position: schema.blockPlacement.position,
        blockId: schema.block.id,
        type: schema.block.type,
        data: schema.block.data
      })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.block.id, schema.blockPlacement.blockId))
      .where(and(inArray(schema.blockPlacement.lessonId, lessonIds), isNull(schema.block.deletedAt)))
      .orderBy(asc(schema.blockPlacement.lessonId), asc(schema.blockPlacement.position));
  } catch (error) {
    console.error('listLessonBlockContent error:', error);
    throw new Error('Failed to list lesson blocks');
  }
}

/** Every enrollment row in these groups. */
export async function listGroupMembersByGroupIds(groupIds: string[], dbClient: DbOrTxClient = db) {
  if (groupIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.groupmember.id,
        groupId: schema.groupmember.groupId,
        profileId: schema.groupmember.profileId,
        roleId: schema.groupmember.roleId
      })
      .from(schema.groupmember)
      .where(inArray(schema.groupmember.groupId, groupIds));
  } catch (error) {
    console.error('listGroupMembersByGroupIds error:', error);
    throw new Error('Failed to list group members');
  }
}

/** Cohort links of these courses, with the cohort's name. */
export async function listCohortLinksByCourseIds(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.cohortCourse.id,
        cohortId: schema.cohortCourse.cohortId,
        courseId: schema.cohortCourse.courseId,
        groupId: schema.cohortCourse.groupId,
        startsAt: schema.cohortCourse.startsAt,
        endsAt: schema.cohortCourse.endsAt,
        cohortName: schema.cohort.name
      })
      .from(schema.cohortCourse)
      .innerJoin(schema.cohort, eq(schema.cohort.id, schema.cohortCourse.cohortId))
      .where(inArray(schema.cohortCourse.courseId, courseIds))
      .orderBy(asc(schema.cohortCourse.addedAt));
  } catch (error) {
    console.error('listCohortLinksByCourseIds error:', error);
    throw new Error('Failed to list cohort links');
  }
}

/** Student profile ids on these cohorts' rosters, per cohort. */
export async function listCohortRosterProfileIds(cohortIds: string[], dbClient: DbOrTxClient = db) {
  if (cohortIds.length === 0) return [];

  try {
    return await dbClient
      .select({ cohortId: schema.cohortMember.cohortId, profileId: schema.cohortMember.profileId })
      .from(schema.cohortMember)
      .where(inArray(schema.cohortMember.cohortId, cohortIds));
  } catch (error) {
    console.error('listCohortRosterProfileIds error:', error);
    throw new Error('Failed to list cohort rosters');
  }
}

/** Counts of learner activity tied to these courses, for the merge preview. */
export async function countCourseActivity(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return { submissions: 0, answers: 0, completions: 0 };

  try {
    const [submissions] = await dbClient
      .select({ value: sql<number>`count(*)::int` })
      .from(schema.submission)
      .where(inArray(schema.submission.courseId, courseIds));
    const [answers] = await dbClient
      .select({ value: sql<number>`count(*)::int` })
      .from(schema.questionAnswer)
      .innerJoin(schema.submission, eq(schema.submission.id, schema.questionAnswer.submissionId))
      .where(inArray(schema.submission.courseId, courseIds));
    const [completions] = await dbClient
      .select({ value: sql<number>`count(*)::int` })
      .from(schema.lessonCompletion)
      .innerJoin(schema.lesson, eq(schema.lesson.id, schema.lessonCompletion.lessonId))
      .where(inArray(schema.lesson.courseId, courseIds));

    return {
      submissions: submissions?.value ?? 0,
      answers: answers?.value ?? 0,
      completions: completions?.value ?? 0
    };
  } catch (error) {
    console.error('countCourseActivity error:', error);
    throw new Error('Failed to count course activity');
  }
}

/** Ids of lessons and exercises in `itemIds` that have learner activity. */
export async function listItemsWithActivity(
  lessonIds: string[],
  exerciseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  try {
    const lessonRows =
      lessonIds.length === 0
        ? []
        : await dbClient
            .selectDistinct({ id: schema.lessonCompletion.lessonId })
            .from(schema.lessonCompletion)
            .where(inArray(schema.lessonCompletion.lessonId, lessonIds));
    const exerciseRows =
      exerciseIds.length === 0
        ? []
        : await dbClient
            .selectDistinct({ id: schema.submission.exerciseId })
            .from(schema.submission)
            .where(inArray(schema.submission.exerciseId, exerciseIds));

    return new Set([...lessonRows, ...exerciseRows].map((row) => row.id).filter((id): id is string => Boolean(id)));
  } catch (error) {
    console.error('listItemsWithActivity error:', error);
    throw new Error('Failed to check item activity');
  }
}

export async function createCourseMerge(values: typeof schema.courseMerge.$inferInsert, dbClient: DbOrTxClient = db) {
  try {
    const [row] = await dbClient.insert(schema.courseMerge).values(values).returning();

    return row;
  } catch (error) {
    console.error('createCourseMerge error:', error);
    throw new Error('Failed to create course merge');
  }
}

export async function getCourseMerge(mergeId: string, dbClient: DbOrTxClient = db): Promise<TCourseMergeRow | null> {
  try {
    const [row] = await dbClient.select().from(schema.courseMerge).where(eq(schema.courseMerge.id, mergeId)).limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseMerge error:', error);
    throw new Error('Failed to get course merge');
  }
}

export async function updateCourseMerge(
  mergeId: string,
  values: Partial<typeof schema.courseMerge.$inferInsert>,
  dbClient: DbOrTxClient = db
) {
  try {
    const [row] = await dbClient
      .update(schema.courseMerge)
      .set(values)
      .where(eq(schema.courseMerge.id, mergeId))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateCourseMerge error:', error);
    throw new Error('Failed to update course merge');
  }
}

/** Moves a merge from one status to another; returns null when it was no longer in `from`. */
export async function transitionCourseMerge(
  mergeId: string,
  from: TCourseMergeStatus[],
  values: Partial<typeof schema.courseMerge.$inferInsert> & { status: TCourseMergeStatus },
  dbClient: DbOrTxClient = db
) {
  try {
    const [row] = await dbClient
      .update(schema.courseMerge)
      .set(values)
      .where(and(eq(schema.courseMerge.id, mergeId), inArray(schema.courseMerge.status, from)))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('transitionCourseMerge error:', error);
    throw new Error('Failed to update course merge status');
  }
}

/** Merges that involve this course, as primary or copy, newest first. */
export async function listCourseMerges(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({
        merge: schema.courseMerge,
        createdByName: schema.profile.fullname
      })
      .from(schema.courseMerge)
      .leftJoin(schema.profile, eq(schema.profile.id, schema.courseMerge.createdByProfileId))
      .where(
        or(
          eq(schema.courseMerge.primaryCourseId, courseId),
          sql`${courseId}::uuid = any(${schema.courseMerge.copyCourseIds})`
        )
      )
      .orderBy(desc(schema.courseMerge.createdAt));
  } catch (error) {
    console.error('listCourseMerges error:', error);
    throw new Error('Failed to list course merges');
  }
}

/** Merges of the org, newest first. */
export async function listOrgCourseMerges(organizationId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({ merge: schema.courseMerge, createdByName: schema.profile.fullname })
      .from(schema.courseMerge)
      .leftJoin(schema.profile, eq(schema.profile.id, schema.courseMerge.createdByProfileId))
      .where(eq(schema.courseMerge.organizationId, organizationId))
      .orderBy(desc(schema.courseMerge.createdAt));
  } catch (error) {
    console.error('listOrgCourseMerges error:', error);
    throw new Error('Failed to list org course merges');
  }
}

/** A merge that is queued, running or being undone and touches any of these courses. */
export async function findBusyMergeForCourses(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return null;

  try {
    const [row] = await dbClient
      .select({ id: schema.courseMerge.id, status: schema.courseMerge.status })
      .from(schema.courseMerge)
      .where(
        and(
          inArray(schema.courseMerge.status, ['PENDING', 'RUNNING', 'REVERTING']),
          or(
            inArray(schema.courseMerge.primaryCourseId, courseIds),
            sql`${schema.courseMerge.copyCourseIds} && array[${sql.join(
              courseIds.map((id) => sql`${id}::uuid`),
              sql`, `
            )}]`
          )
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('findBusyMergeForCourses error:', error);
    throw new Error('Failed to check running merges');
  }
}

/** Completed or failed merges whose undo window has closed. */
export async function listMergesPastUndoWindow(dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({ id: schema.courseMerge.id })
      .from(schema.courseMerge)
      .where(
        and(inArray(schema.courseMerge.status, ['COMPLETED', 'FAILED']), sql`${schema.courseMerge.undoUntil} < now()`)
      );
  } catch (error) {
    console.error('listMergesPastUndoWindow error:', error);
    throw new Error('Failed to list merges to finalize');
  }
}

export async function insertMergeChanges(mergeId: string, changes: TMergeChange[], dbClient: DbOrTxClient = db) {
  if (changes.length === 0) return;

  try {
    const CHUNK = 1000;
    for (let start = 0; start < changes.length; start += CHUNK) {
      const chunk = changes.slice(start, start + CHUNK).map((change) => ({
        mergeId,
        tableName: change.tableName,
        rowId: change.rowId,
        columnName: change.columnName,
        oldValue: change.oldValue ?? null,
        newValue: change.newValue ?? null
      }));
      await dbClient.insert(schema.courseMergeChange).values(chunk);
    }
  } catch (error) {
    console.error('insertMergeChanges error:', error);
    throw new Error('Failed to record merge changes');
  }
}

/** The merge's change log, newest first, the order undo replays it in. */
export async function listMergeChanges(mergeId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select()
      .from(schema.courseMergeChange)
      .where(eq(schema.courseMergeChange.mergeId, mergeId))
      .orderBy(desc(schema.courseMergeChange.id));
  } catch (error) {
    console.error('listMergeChanges error:', error);
    throw new Error('Failed to list merge changes');
  }
}

export async function deleteMergeChanges(mergeId: string, dbClient: DbOrTxClient = db) {
  try {
    await dbClient.delete(schema.courseMergeChange).where(eq(schema.courseMergeChange.mergeId, mergeId));
  } catch (error) {
    console.error('deleteMergeChanges error:', error);
    throw new Error('Failed to delete merge changes');
  }
}

function idType(table: TMergeTable) {
  return sql.raw(MERGE_TABLE_ID_TYPES[table]);
}

/**
 * Rewrites `column` on `table` from each key of `idMap` to its value and returns one change per row.
 * `valueType` is the column's SQL type. `extraWhere` narrows the rows (it must reference the table unaliased).
 */
export async function remapMergeColumn(
  spec: {
    table: TMergeTable;
    column: string;
    valueType: 'uuid' | 'bigint';
    idMap: Map<string, string>;
    extraWhere?: SQL;
  },
  dbClient: DbOrTxClient = db
): Promise<TMergeChange[]> {
  if (spec.idMap.size === 0) return [];

  try {
    const table = sql.identifier(spec.table);
    const column = sql.identifier(spec.column);
    const valueType = sql.raw(spec.valueType);
    const pairs = sql.join(
      [...spec.idMap.entries()].map(([from, to]) => sql`(${from}::text, ${to}::text)`),
      sql`, `
    );
    const rows = (await dbClient.execute(sql`
      update ${table} set ${column} = mapping.to_id::${valueType}
      from (values ${pairs}) as mapping(from_id, to_id)
      where ${table}.${column}::text = mapping.from_id ${spec.extraWhere ? sql`and ${spec.extraWhere}` : sql``}
      returning ${table}.id::text as row_id, mapping.from_id, mapping.to_id
    `)) as unknown as Array<{ row_id: string; from_id: string; to_id: string }>;

    return rows.map((row) => ({
      tableName: spec.table,
      rowId: row.row_id,
      columnName: spec.column,
      oldValue: row.from_id,
      newValue: row.to_id
    }));
  } catch (error) {
    console.error('remapMergeColumn error:', error);
    throw new Error(`Failed to remap ${spec.table}.${spec.column}`);
  }
}

/** A value as SQL; JSON objects and arrays are cast to the column's own type through the table's row type. */
function mergeValueSql(table: TMergeTable, column: string, value: TMergeValue): SQL {
  if (value === null || typeof value !== 'object') return sql`${value}`;

  return sql`(select (jsonb_populate_record(null::${sql.identifier(table)}, jsonb_build_object(${column}::text, ${JSON.stringify(
    value
  )}::jsonb))).${sql.identifier(column)})`;
}

/** Sets columns on rows of `table` and returns one change per row and column, with the previous value. */
export async function updateMergeRows(
  spec: { table: TMergeTable; rowIds: string[]; values: Record<string, TMergeValue> },
  dbClient: DbOrTxClient = db
): Promise<TMergeChange[]> {
  const columns = Object.keys(spec.values);
  if (spec.rowIds.length === 0 || columns.length === 0) return [];

  try {
    const table = sql.identifier(spec.table);
    const ids = sql.join(
      spec.rowIds.map((id) => sql`${id}::${idType(spec.table)}`),
      sql`, `
    );
    const previous = (await dbClient.execute(sql`
      select id::text as row_id, ${sql.join(
        columns.map((column) => sql`to_jsonb(${sql.identifier(column)}) as ${sql.identifier(column)}`),
        sql`, `
      )}
      from ${table} where id in (${ids}) for update
    `)) as unknown as Array<Record<string, unknown> & { row_id: string }>;

    const assignments = sql.join(
      columns.map(
        (column) => sql`${sql.identifier(column)} = ${mergeValueSql(spec.table, column, spec.values[column]!)}`
      ),
      sql`, `
    );
    await dbClient.execute(sql`update ${table} set ${assignments} where id in (${ids})`);

    return previous.flatMap((row) =>
      columns.map((column) => ({
        tableName: spec.table,
        rowId: row.row_id,
        columnName: column,
        oldValue: row[column] ?? null,
        newValue: spec.values[column]
      }))
    );
  } catch (error) {
    console.error('updateMergeRows error:', error);
    throw new Error(`Failed to update ${spec.table}`);
  }
}

/**
 * A section the merge created is kept while it holds content: lessons added to it since the merge would otherwise
 * be deleted with it.
 */
function createdRowIsUnusedSql(tableName: TMergeTable, rowId: SQL): SQL {
  if (tableName !== 'course_section') return sql`true`;

  return sql`not exists (select 1 from ${schema.lesson} where ${schema.lesson.sectionId} = ${rowId})
    and not exists (select 1 from ${schema.exercise} where ${schema.exercise.sectionId} = ${rowId})`;
}

/** Writes `value` back to one column of one row, the inverse of a logged change. */
export async function restoreMergeChange(
  change: Pick<TCourseMergeChangeRow, 'tableName' | 'rowId' | 'columnName' | 'oldValue'>,
  dbClient: DbOrTxClient = db
) {
  const tableName = change.tableName as TMergeTable;
  if (!(tableName in MERGE_TABLE_ID_TYPES)) throw new Error(`Unknown merge table ${change.tableName}`);

  try {
    const table = sql.identifier(tableName);
    const rowId = sql`${change.rowId}::${idType(tableName)}`;

    if (change.columnName === MERGE_CREATED_ROW) {
      await dbClient.execute(
        sql`delete from ${table} where id = ${rowId} and ${createdRowIsUnusedSql(tableName, rowId)}`
      );
      return;
    }

    const column = sql.identifier(change.columnName);
    const oldValue = change.oldValue === null || change.oldValue === undefined ? null : JSON.stringify(change.oldValue);
    await dbClient.execute(sql`
      update ${table}
      set ${column} = (
        select (jsonb_populate_record(null::${table}, jsonb_build_object(${change.columnName}::text, ${oldValue}::jsonb))).${column}
      )
      where id = ${rowId}
    `);
  } catch (error) {
    console.error('restoreMergeChange error:', error);
    throw new Error(`Failed to restore ${change.tableName}.${change.columnName}`);
  }
}

/** Links a cohort to a course with an existing group (the copy's enrollment group). */
export async function insertCohortCourseLink(
  values: { cohortId: string; courseId: string; groupId: string },
  dbClient: DbOrTxClient = db
) {
  try {
    const [row] = await dbClient.insert(schema.cohortCourse).values(values).returning({ id: schema.cohortCourse.id });

    return row;
  } catch (error) {
    console.error('insertCohortCourseLink error:', error);
    throw new Error('Failed to link cohort to course');
  }
}

/** Adds students to a cohort roster; returns the created rows' ids. */
export async function insertCohortRosterStudents(
  cohortId: string,
  profileIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (profileIds.length === 0) return [];

  try {
    const rows = await dbClient
      .insert(schema.cohortMember)
      .values(profileIds.map((profileId) => ({ cohortId, profileId, roleId: ROLE.STUDENT })))
      .onConflictDoNothing()
      .returning({ id: schema.cohortMember.id });

    return rows.map((row) => row.id);
  } catch (error) {
    console.error('insertCohortRosterStudents error:', error);
    throw new Error('Failed to sync cohort roster');
  }
}

/** Inserts schedule overrides for a link; returns the created rows' ids. */
export async function insertMergeOverrides(
  rows: (typeof schema.cohortCourseItemOverride.$inferInsert)[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (rows.length === 0) return [];

  try {
    const inserted = await dbClient
      .insert(schema.cohortCourseItemOverride)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: schema.cohortCourseItemOverride.id });

    return inserted.map((row) => row.id);
  } catch (error) {
    console.error('insertMergeOverrides error:', error);
    throw new Error('Failed to save cohort schedules');
  }
}

/** The course a merged copy now lives in, looked up by the copy's slug. Private courses never resolve. */
export async function getMergedCourseRedirectBySlug(slug: string, dbClient: DbOrTxClient = db) {
  try {
    const target = schema.course;
    const [row] = await dbClient
      .select({ mergedIntoCourseId: target.mergedIntoCourseId })
      .from(target)
      .where(and(eq(target.slug, slug), eq(target.status, COURSE_STATUS_MERGED)))
      .limit(1);
    if (!row?.mergedIntoCourseId) return null;

    const [primary] = await dbClient
      .select({ id: target.id, slug: target.slug })
      .from(target)
      .where(and(eq(target.id, row.mergedIntoCourseId), ne(target.status, 'DELETED'), eq(target.isPrivate, false)))
      .limit(1);

    return primary ?? null;
  } catch (error) {
    console.error('getMergedCourseRedirectBySlug error:', error);
    throw new Error('Failed to resolve merged course');
  }
}

/** Sections of these courses. */
export async function listMergeSections(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.courseSection.id,
        courseId: schema.courseSection.courseId,
        title: schema.courseSection.title,
        order: schema.courseSection.order,
        sourceId: schema.courseSection.sourceId
      })
      .from(schema.courseSection)
      .where(inArray(schema.courseSection.courseId, courseIds))
      .orderBy(asc(schema.courseSection.order));
  } catch (error) {
    console.error('listMergeSections error:', error);
    throw new Error('Failed to list sections for merge');
  }
}

/** Lessons of these courses with the fields a merge compares. */
export async function listMergeLessons(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.lesson.id,
        courseId: schema.lesson.courseId,
        sectionId: schema.lesson.sectionId,
        title: schema.lesson.title,
        order: schema.lesson.order,
        sourceId: schema.lesson.sourceId,
        note: schema.lesson.note,
        videos: schema.lesson.videos,
        slides: schema.lesson.slides,
        documents: schema.lesson.documents,
        videoUrl: schema.lesson.videoUrl,
        slideUrl: schema.lesson.slideUrl,
        lessonAt: schema.lesson.lessonAt,
        callUrl: schema.lesson.callUrl,
        recordingUrl: schema.lesson.recordingUrl,
        sessionDurationMinutes: schema.lesson.sessionDurationMinutes,
        isUnlocked: schema.lesson.isUnlocked,
        updatedAt: schema.lesson.updatedAt
      })
      .from(schema.lesson)
      .where(inArray(schema.lesson.courseId, courseIds))
      .orderBy(asc(schema.lesson.order));
  } catch (error) {
    console.error('listMergeLessons error:', error);
    throw new Error('Failed to list lessons for merge');
  }
}

/** Exercises of these courses (by `exercise.course_id`) with the fields a merge compares. */
export async function listMergeExercises(courseIds: string[], dbClient: DbOrTxClient = db) {
  if (courseIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.exercise.id,
        courseId: schema.exercise.courseId,
        sectionId: schema.exercise.sectionId,
        title: schema.exercise.title,
        description: schema.exercise.description,
        order: schema.exercise.order,
        sourceId: schema.exercise.sourceId,
        dueBy: schema.exercise.dueBy,
        isUnlocked: schema.exercise.isUnlocked,
        completionPolicy: schema.exercise.completionPolicy,
        passThreshold: schema.exercise.passThreshold,
        allowMultipleAttempts: schema.exercise.allowMultipleAttempts,
        updatedAt: schema.exercise.updatedAt
      })
      .from(schema.exercise)
      .where(inArray(schema.exercise.courseId, courseIds))
      .orderBy(asc(schema.exercise.order));
  } catch (error) {
    console.error('listMergeExercises error:', error);
    throw new Error('Failed to list exercises for merge');
  }
}

/** Questions of these exercises with their options. */
export async function listMergeQuestions(exerciseIds: string[], dbClient: DbOrTxClient = db) {
  if (exerciseIds.length === 0) return { questions: [], options: [] };

  try {
    const questions = await dbClient
      .select({
        id: schema.question.id,
        exerciseId: schema.question.exerciseId,
        title: schema.question.title,
        questionTypeId: schema.question.questionTypeId,
        points: schema.question.points,
        settings: schema.question.settings,
        order: schema.question.order
      })
      .from(schema.question)
      .where(inArray(schema.question.exerciseId, exerciseIds))
      .orderBy(asc(schema.question.order), asc(schema.question.id));
    const questionIds = questions.map((question) => question.id);
    const options =
      questionIds.length === 0
        ? []
        : await dbClient
            .select({
              id: schema.option.id,
              questionId: schema.option.questionId,
              label: schema.option.label,
              isCorrect: schema.option.isCorrect,
              value: schema.option.value
            })
            .from(schema.option)
            .where(inArray(schema.option.questionId, questionIds))
            .orderBy(asc(schema.option.id));

    return { questions, options };
  } catch (error) {
    console.error('listMergeQuestions error:', error);
    throw new Error('Failed to list questions for merge');
  }
}

/** Creates a cohort for a copy that had none; the merge logs it so undo can delete it. */
export async function insertMergeCohort(
  values: { organizationId: string; name: string; createdByProfileId: string },
  dbClient: DbOrTxClient = db
) {
  try {
    const [row] = await dbClient.insert(schema.cohort).values(values).returning({ id: schema.cohort.id });
    if (!row) throw new Error('No cohort returned');

    return row;
  } catch (error) {
    console.error('insertMergeCohort error:', error);
    throw new Error('Failed to create cohort for merge');
  }
}

/** Creates a section in the primary course for items a copy adds. */
export async function insertMergeSection(
  values: { courseId: string; title: string; order: number },
  dbClient: DbOrTxClient = db
) {
  try {
    const [row] = await dbClient
      .insert(schema.courseSection)
      .values({ courseId: values.courseId, title: values.title, order: values.order })
      .returning({ id: schema.courseSection.id });
    if (!row) throw new Error('No section returned');

    return row;
  } catch (error) {
    console.error('insertMergeSection error:', error);
    throw new Error('Failed to create section for merge');
  }
}

/** Highest `order` among a course's sections, lessons and exercises. */
export async function getMaxCourseContentOrder(courseId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const rows = (await dbClient.execute(sql`
      select coalesce(max(value), 0)::int as value from (
        select "order" as value from course_section where course_id = ${courseId}::uuid
        union all select "order" from lesson where course_id = ${courseId}::uuid
        union all select "order" from exercise where course_id = ${courseId}::uuid
      ) as orders
    `)) as unknown as Array<{ value: number }>;

    return rows[0]?.value ?? 0;
  } catch (error) {
    console.error('getMaxCourseContentOrder error:', error);
    throw new Error('Failed to read course order');
  }
}

/** Newsfeed posts of a course with their audience group. */
export async function listMergeNewsfeedPosts(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({ id: schema.courseNewsfeed.id, groupId: schema.courseNewsfeed.groupId })
      .from(schema.courseNewsfeed)
      .where(eq(schema.courseNewsfeed.courseId, courseId));
  } catch (error) {
    console.error('listMergeNewsfeedPosts error:', error);
    throw new Error('Failed to list newsfeed posts for merge');
  }
}

/** Invite links of a course with the cohort link they enroll into. */
export async function listMergeCourseInvites(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({ id: schema.courseInvite.id, cohortCourseId: schema.courseInvite.cohortCourseId })
      .from(schema.courseInvite)
      .where(eq(schema.courseInvite.courseId, courseId));
  } catch (error) {
    console.error('listMergeCourseInvites error:', error);
    throw new Error('Failed to list invites for merge');
  }
}

/** Tag assignments of a copy whose tag the primary course does not have yet. */
export async function listMergeTagAssignments(
  copyCourseId: string,
  primaryCourseId: string,
  dbClient: DbOrTxClient = db
) {
  try {
    const rows = (await dbClient.execute(sql`
      select copy.id::text as id from tag_assignment copy
      where copy.course_id = ${copyCourseId}::uuid
        and not exists (
          select 1 from tag_assignment existing
          where existing.course_id = ${primaryCourseId}::uuid and existing.tag_id = copy.tag_id
        )
    `)) as unknown as Array<{ id: string }>;

    return rows.map((row) => row.id);
  } catch (error) {
    console.error('listMergeTagAssignments error:', error);
    throw new Error('Failed to list tags for merge');
  }
}

/**
 * Of `itemIds` (lessons and exercises of the primary course), the ones with activity by these members.
 * Used by undo to find gained items that must come back with the restored copy.
 */
export async function listItemsWithMemberActivity(itemIds: string[], memberIds: string[], dbClient: DbOrTxClient = db) {
  if (itemIds.length === 0 || memberIds.length === 0) return new Set<string>();

  try {
    const items = sql.join(
      itemIds.map((id) => sql`${id}::uuid`),
      sql`, `
    );
    const members = sql.join(
      memberIds.map((id) => sql`${id}::uuid`),
      sql`, `
    );
    const rows = (await dbClient.execute(sql`
      select lesson_id::text as id from lesson_completion where lesson_id in (${items}) and group_member_id in (${members})
      union select lesson_id::text from lesson_video_progress where lesson_id in (${items}) and group_member_id in (${members})
      union select exercise_id::text from submission where exercise_id in (${items}) and submitted_by in (${members})
    `)) as unknown as Array<{ id: string }>;

    return new Set(rows.map((row) => row.id));
  } catch (error) {
    console.error('listItemsWithMemberActivity error:', error);
    throw new Error('Failed to check activity for undo');
  }
}

/** Copies a lesson and its block placements into another course; the new lesson keeps lineage to the original. */
export async function cloneLessonForUndo(
  lessonId: string,
  target: { courseId: string; sectionId: string | null },
  dbClient: DbOrTxClient = db
): Promise<string> {
  try {
    const rows = (await dbClient.execute(sql`
      insert into lesson (
        title, note, video_url, slide_url, course_id, section_id, public, lesson_at, teacher_id, call_url, "order",
        is_unlocked, completion_policy, video_watch_threshold, videos, documents, comments_enabled, slides,
        session_duration_minutes, recording_url, reading_density, slug, source_id, created_via
      )
      select
        title, note, video_url, slide_url, ${target.courseId}::uuid, ${target.sectionId}::uuid, public, lesson_at,
        teacher_id, call_url, "order", is_unlocked, completion_policy, video_watch_threshold, videos, documents,
        comments_enabled, slides, session_duration_minutes, recording_url, reading_density, slug, id, created_via
      from lesson where id = ${lessonId}::uuid
      returning id::text as id
    `)) as unknown as Array<{ id: string }>;
    const cloneId = rows[0]?.id;
    if (!cloneId) throw new Error('Lesson not found');

    await dbClient.execute(sql`
      insert into block_placement (lesson_id, block_id, position, required, watch_threshold)
      select ${cloneId}::uuid, block_id, position, required, watch_threshold
      from block_placement where lesson_id = ${lessonId}::uuid
    `);

    return cloneId;
  } catch (error) {
    console.error('cloneLessonForUndo error:', error);
    throw new Error('Failed to restore a lesson to the copy');
  }
}

/**
 * Copies an exercise with its questions and options into another course. Returns the clone's id and a map from
 * each original question id to its clone.
 */
export async function cloneExerciseForUndo(
  exerciseId: string,
  target: { courseId: string; sectionId: string | null },
  dbClient: DbOrTxClient = db
): Promise<{ exerciseId: string; questionMap: Map<string, string>; optionMap: Map<string, string> }> {
  try {
    const rows = (await dbClient.execute(sql`
      insert into exercise (
        title, description, course_id, section_id, "order", is_unlocked, due_by, allow_multiple_attempts,
        section_display_mode, completion_policy, pass_threshold, slug, source_id, created_via
      )
      select
        title, description, ${target.courseId}::uuid, ${target.sectionId}::uuid, "order", is_unlocked, due_by,
        allow_multiple_attempts, section_display_mode, completion_policy, pass_threshold, slug, id, created_via
      from exercise where id = ${exerciseId}::uuid
      returning id::text as id
    `)) as unknown as Array<{ id: string }>;
    const cloneId = rows[0]?.id;
    if (!cloneId) throw new Error('Exercise not found');

    const questions = (await dbClient.execute(sql`
      select id::text as id from question where exercise_id = ${exerciseId}::uuid order by "order", id
    `)) as unknown as Array<{ id: string }>;
    const questionMap = new Map<string, string>();
    const optionMap = new Map<string, string>();
    for (const question of questions) {
      const inserted = (await dbClient.execute(sql`
        insert into question (question_type_id, title, exercise_id, name, points, settings, "order")
        select question_type_id, title, ${cloneId}::uuid, gen_random_uuid(), points, settings, "order"
        from question where id = ${question.id}::bigint
        returning id::text as id
      `)) as unknown as Array<{ id: string }>;
      const cloneQuestionId = inserted[0]!.id;
      questionMap.set(question.id, cloneQuestionId);

      await dbClient.execute(sql`
        insert into option (label, is_correct, settings, question_id, value)
        select label, is_correct, settings, ${cloneQuestionId}::bigint, gen_random_uuid()
        from option where question_id = ${question.id}::bigint
        order by id
      `);
      const optionPairs = (await dbClient.execute(sql`
        select original.id::text as original_id, clone.id::text as clone_id
        from (select id, row_number() over (order by id) as position from option where question_id = ${question.id}::bigint) original
        join (select id, row_number() over (order by id) as position from option where question_id = ${cloneQuestionId}::bigint) clone
          on clone.position = original.position
      `)) as unknown as Array<{ original_id: string; clone_id: string }>;
      for (const pair of optionPairs) optionMap.set(pair.original_id, pair.clone_id);
    }

    return { exerciseId: cloneId, questionMap, optionMap };
  } catch (error) {
    console.error('cloneExerciseForUndo error:', error);
    throw new Error('Failed to restore an exercise to the copy');
  }
}

/** Of `cohortIds`, the ones that belong to the org. */
export async function listOrgCohortIds(organizationId: string, cohortIds: string[], dbClient: DbOrTxClient = db) {
  if (cohortIds.length === 0) return new Set<string>();

  try {
    const rows = await dbClient
      .select({ id: schema.cohort.id })
      .from(schema.cohort)
      .where(and(eq(schema.cohort.organizationId, organizationId), inArray(schema.cohort.id, cohortIds)));

    return new Set(rows.map((row) => row.id));
  } catch (error) {
    console.error('listOrgCohortIds error:', error);
    throw new Error('Failed to check cohorts');
  }
}

/** Schedule overrides on these cohort links. */
export async function listMergeLinkOverrides(linkIds: string[], dbClient: DbOrTxClient = db) {
  if (linkIds.length === 0) return [];

  try {
    return await dbClient
      .select()
      .from(schema.cohortCourseItemOverride)
      .where(inArray(schema.cohortCourseItemOverride.cohortCourseId, linkIds));
  } catch (error) {
    console.error('listMergeLinkOverrides error:', error);
    throw new Error('Failed to list cohort schedules for merge');
  }
}

/** Answers to these questions in submissions by these members, with the option ids they hold. */
export async function listMergeAnswers(questionIds: string[], memberIds: string[], dbClient: DbOrTxClient = db) {
  if (questionIds.length === 0 || memberIds.length === 0) return [];

  try {
    return (await dbClient.execute(sql`
      select answer.id::text as id, answer.question_id::text as question_id, answer.answer_data, answer.answers
      from question_answer answer
      join submission on submission.id = answer.submission_id
      where answer.question_id in (${sql.join(
        questionIds.map((id) => sql`${id}::bigint`),
        sql`, `
      )})
        and submission.submitted_by in (${sql.join(
          memberIds.map((id) => sql`${id}::uuid`),
          sql`, `
        )})
    `)) as unknown as Array<{ id: string; question_id: string; answer_data: unknown; answers: string[] | null }>;
  } catch (error) {
    console.error('listMergeAnswers error:', error);
    throw new Error('Failed to list answers for merge');
  }
}
