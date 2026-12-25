import * as schema from '@db/schema';

import {
  TCourse,
  TCourseSection,
  TGroup,
  TGroupAttendance,
  TGroupmember,
  TNewCourse,
  TNewCourseNewsfeed,
  TNewCourseSection,
  TProfile
} from '@db/types';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  notExists,
  or,
  sql
} from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import type { TCourseFormat } from '@cio/utils/constants/course-format';
import type { TCourseType } from '@cio/utils/constants/course-type';
import { db, type DbOrTxClient } from '@db/drizzle';
import { toContainsPattern } from '@db/utils/like-pattern';
import { contentWriteBumpsTimestamp } from './content-timestamp';
import { getCourseContentItems, type CourseContentItemRow } from './content';
import { isActivityCompletedSql, isExerciseCompletedSql } from './progression';
import { courseGrantOpensSql, courseOpensForMemberSql } from './learner-access';
import { getUpcomingSessionsForCourseIds, type CourseUpcomingSession } from './session';
import { resolveCourseBannerImage } from '@cio/utils/functions';

/**
 * `bannerImage` is the canonical course image and `logo` the deprecated column
 * it replaced. Every query that returns a raw course row resolves through here,
 * so a row written before the rename still carries an image for consumers that
 * only read `bannerImage`.
 */
function withResolvedCourseBannerImage<T extends { bannerImage: string | null; logo: string | null }>(course: T): T {
  return { ...course, bannerImage: resolveCourseBannerImage(course) };
}

/**
 * Base course type - extends TCourse with lessonCount
 * Used by public endpoint for landing pages
 */
export interface TBaseCourse extends TCourse {
  lessonCount: number;
  exerciseCount: number;
  activityCount: number;
  moduleCount: number;
}

/**
 * Launchable SCORM modules in the current package versions of a course's
 * activities. Zero for courses without packages.
 */
export function scormModuleCountExpression() {
  return sql<number>`(
    SELECT COUNT(*)::bigint
    FROM ${schema.contentPackageUnit} AS cpu
    INNER JOIN ${schema.contentPackageVersion} AS cpv ON cpv.id = cpu.package_version_id
    INNER JOIN ${schema.activityScorm} AS ascm ON ascm.asset_id = cpv.asset_id
    INNER JOIN ${schema.courseActivity} AS ca2 ON ca2.id = ascm.activity_id
    WHERE ${eq(sql`ca2.course_id`, schema.course.id)}
    AND cpv.is_current = true
    AND cpu.unit_type = 'sco'
  )`;
}

function scormModuleCountSql() {
  return scormModuleCountExpression().as('module_count');
}

/**
 * Admin/Tutor course type - extends TBaseCourse with totalStudents
 * Used for admin and tutor dashboard views
 */
export interface TAdminCourse extends TBaseCourse {
  totalStudents: number;
}

/**
 * Student course type - extends TBaseCourse with progress fields
 * Used for student dashboard and enrolled courses views
 * progressRate = lessons completed, exercisesCompleted = exercises submitted
 * lessonCount / exerciseCount = all content (display), progress* = content counted toward progress
 */
export interface TStudentCourse extends TBaseCourse {
  progressRate: number;
  exercisesCompleted: number;
  progressLessonCount: number;
  progressExerciseCount: number;
  activitiesCompleted: number;
  certificateEarnedAt: string | null;
  /** Recorded course completion from `groupmember.completed_at`. Null until evaluation records it. */
  completedAt: string | null;
  complianceStatus: string | null;
  complianceCycleNumber: number | null;
  complianceDueDate: string | null;
  complianceValidUntil: string | null;
  upcomingSession: CourseUpcomingSession | null;
}

export interface PluginLatestPublishedCourse {
  id: string;
  title: string;
  slug: string | null;
}

/**
 * Returns the minimum public course metadata exposed by the plugin API.
 * Keep this projection intentionally narrow so plugins never receive a core course row.
 */
export async function getPluginLatestPublishedCourse(
  organizationId: string
): Promise<PluginLatestPublishedCourse | null> {
  const [course] = await db
    .select({
      id: schema.course.id,
      title: schema.course.title,
      slug: schema.course.slug
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        eq(schema.group.organizationId, organizationId),
        eq(schema.course.status, 'ACTIVE'),
        eq(schema.course.isPublished, true),
        eq(schema.course.isTemplate, false)
      )
    )
    .orderBy(desc(schema.course.createdAt))
    .limit(1);

  return course ?? null;
}

export interface PluginCourseMetadata {
  id: string;
  title: string;
  slug: string | null;
  description: string | null;
  imageUrl: string | null;
  type: string | null;
  status: string;
  visibility: 'public' | 'private';
  published: boolean;
  publishedAt: string | null;
  sessionTimezone: string | null;
  certificateDeadline: string | null;
  instructor: {
    name: string;
    avatarUrl: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

function parseCourseCursor(cursor?: string | null): { createdAt: string; id: string } | null {
  if (!cursor) return null;
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const [createdAt, id] = decoded.split('|');
    if (createdAt && id) return { createdAt, id };
  } catch {}
  const [createdAt, id] = cursor.split('|');
  if (createdAt && id) return { createdAt, id };
  return null;
}

function encodeCourseCursor(createdAt: string, id: string): string {
  return Buffer.from(`${createdAt}|${id}`).toString('base64url');
}

export async function getPluginCoursesList(
  organizationId: string,
  actorId: string,
  canReadAllCourses: boolean,
  options?: { limit?: number; cursor?: string | null; publishedOnly?: boolean }
): Promise<{ items: PluginCourseMetadata[]; nextCursor: string | null }> {
  const limit = Math.max(1, Math.min(Number(options?.limit) || 20, 100));
  const conditions = [eq(schema.group.organizationId, organizationId), eq(schema.course.isTemplate, false)];
  if (options?.publishedOnly) {
    conditions.push(eq(schema.course.status, 'ACTIVE'), eq(schema.course.isPublished, true));
  }

  if (!canReadAllCourses) {
    conditions.push(
      or(
        and(
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isPublished, true),
          eq(schema.course.publicForAll, true),
          eq(schema.course.isPrivate, false)
        ),
        sql<boolean>`exists (
          select 1 from ${schema.groupmember}
          where ${schema.groupmember.groupId} = ${schema.course.groupId}
            and ${schema.groupmember.profileId} = ${actorId}
        )`
      )!
    );
  }

  const parsedCursor = parseCourseCursor(options?.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(schema.course.createdAt, parsedCursor.createdAt),
        and(eq(schema.course.createdAt, parsedCursor.createdAt), lt(schema.course.id, parsedCursor.id))
      )!
    );
  }

  const rows = await db
    .select({
      id: schema.course.id,
      title: schema.course.title,
      slug: schema.course.slug,
      description: schema.course.description,
      bannerImage: schema.course.bannerImage,
      logo: schema.course.logo,
      type: schema.course.type,
      status: schema.course.status,
      publicForAll: schema.course.publicForAll,
      isPublished: schema.course.isPublished,
      metadata: schema.course.metadata,
      certificate: schema.course.certificate,
      createdAt: schema.course.createdAt,
      updatedAt: schema.course.updatedAt
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...conditions))
    .orderBy(desc(schema.course.createdAt), desc(schema.course.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow && lastRow.createdAt ? encodeCourseCursor(lastRow.createdAt, lastRow.id) : null;

  const items: PluginCourseMetadata[] = pageRows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug ?? null,
    description: row.description ?? null,
    imageUrl: resolveCourseBannerImage(row),
    type: row.type ?? null,
    status: row.status,
    visibility: row.publicForAll ? 'public' : 'private',
    published: Boolean(row.isPublished),
    publishedAt: row.isPublished ? (row.updatedAt ?? row.createdAt) : null,
    sessionTimezone: row.metadata?.sessionTimezone ?? null,
    certificateDeadline: row.certificate?.deadline ?? null,
    instructor: row.metadata?.instructor?.name
      ? {
          name: row.metadata.instructor.name,
          avatarUrl: row.metadata.instructor.imgUrl || null
        }
      : null,
    createdAt: row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updatedAt ?? row.createdAt ?? new Date().toISOString()
  }));

  return { items, nextCursor };
}

export async function getPluginCourseById(
  organizationId: string,
  courseId: string,
  actorId?: string,
  canReadAllCourses = false
): Promise<PluginCourseMetadata | null> {
  const accessCondition =
    !actorId || canReadAllCourses
      ? undefined
      : or(
          and(
            eq(schema.course.status, 'ACTIVE'),
            eq(schema.course.isPublished, true),
            eq(schema.course.publicForAll, true),
            eq(schema.course.isPrivate, false)
          ),
          sql<boolean>`exists (
            select 1 from ${schema.groupmember}
            where ${schema.groupmember.groupId} = ${schema.course.groupId}
              and ${schema.groupmember.profileId} = ${actorId}
          )`
        );
  const [row] = await db
    .select({
      id: schema.course.id,
      title: schema.course.title,
      slug: schema.course.slug,
      description: schema.course.description,
      bannerImage: schema.course.bannerImage,
      logo: schema.course.logo,
      type: schema.course.type,
      status: schema.course.status,
      publicForAll: schema.course.publicForAll,
      isPublished: schema.course.isPublished,
      metadata: schema.course.metadata,
      certificate: schema.course.certificate,
      createdAt: schema.course.createdAt,
      updatedAt: schema.course.updatedAt
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        eq(schema.course.id, courseId),
        eq(schema.group.organizationId, organizationId),
        eq(schema.course.isTemplate, false),
        accessCondition
      )
    )
    .limit(1);

  if (!row) return null;

  return {
    id: row.id,
    title: row.title,
    slug: row.slug ?? null,
    description: row.description ?? null,
    imageUrl: resolveCourseBannerImage(row),
    type: row.type ?? null,
    status: row.status,
    visibility: row.publicForAll ? 'public' : 'private',
    published: Boolean(row.isPublished),
    publishedAt: row.isPublished ? (row.updatedAt ?? row.createdAt) : null,
    sessionTimezone: row.metadata?.sessionTimezone ?? null,
    certificateDeadline: row.certificate?.deadline ?? null,
    instructor: row.metadata?.instructor?.name
      ? {
          name: row.metadata.instructor.name,
          avatarUrl: row.metadata.instructor.imgUrl || null
        }
      : null,
    createdAt: row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updatedAt ?? row.createdAt ?? new Date().toISOString()
  };
}

export interface PluginCourseSectionLessonRef {
  id: string;
  title: string;
  order: number;
  type: string;
}

export interface PluginCourseSection {
  id: string;
  title: string;
  order: number;
  lessons: PluginCourseSectionLessonRef[];
}

export interface PluginCourseStructure {
  courseId: string;
  sections: PluginCourseSection[];
}

export async function getPluginCourseStructure(
  organizationId: string,
  courseId: string,
  actorId?: string,
  canReadAllCourses = false
): Promise<PluginCourseStructure | null> {
  const accessCondition =
    !actorId || canReadAllCourses
      ? undefined
      : or(
          and(
            eq(schema.course.status, 'ACTIVE'),
            eq(schema.course.isPublished, true),
            eq(schema.course.publicForAll, true),
            eq(schema.course.isPrivate, false)
          ),
          sql<boolean>`exists (
            select 1 from ${schema.groupmember}
            where ${schema.groupmember.groupId} = ${schema.course.groupId}
              and ${schema.groupmember.profileId} = ${actorId}
          )`
        );

  const [courseExists] = await db
    .select({ id: schema.course.id })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        eq(schema.course.id, courseId),
        eq(schema.group.organizationId, organizationId),
        eq(schema.course.isTemplate, false),
        accessCondition
      )
    )
    .limit(1);

  if (!courseExists) return null;

  const sectionRows = await db
    .select({
      id: schema.courseSection.id,
      title: schema.courseSection.title,
      order: schema.courseSection.order
    })
    .from(schema.courseSection)
    .where(eq(schema.courseSection.courseId, courseId))
    .orderBy(asc(schema.courseSection.order), asc(schema.courseSection.id));

  const lessonConditions = [eq(schema.lesson.courseId, courseId)];
  if (!canReadAllCourses) {
    lessonConditions.push(eq(schema.lesson.public, true));
  }

  const lessonRows = await db
    .select({
      id: schema.lesson.id,
      title: schema.lesson.title,
      order: schema.lesson.order,
      sectionId: schema.lesson.sectionId
    })
    .from(schema.lesson)
    .where(and(...lessonConditions))
    .orderBy(asc(schema.lesson.order), asc(schema.lesson.id));

  const lessonsBySection = new Map<string, PluginCourseSectionLessonRef[]>();
  for (const row of lessonRows) {
    if (!row.sectionId) continue;
    const list = lessonsBySection.get(row.sectionId) ?? [];
    list.push({
      id: row.id,
      title: row.title,
      order: Number(row.order),
      type: 'lesson'
    });
    lessonsBySection.set(row.sectionId, list);
  }

  const sections: PluginCourseSection[] = sectionRows.map((sec) => ({
    id: sec.id,
    title: sec.title ?? 'Untitled Section',
    order: Number(sec.order),
    lessons: lessonsBySection.get(sec.id) ?? []
  }));

  return {
    courseId,
    sections
  };
}

/** A `TStudentCourse` with the published path the learner reaches it through, when that is their only way in. */
export interface TEnrolledStudentCourse extends TStudentCourse {
  pathPublicId: string | null;
}

/**
 * Gets published courses by organization siteName
 * @param siteName Organization site name
 * @returns Array of published courses with lesson counts
 */
export const getPublishedCoursesBySiteName = async (
  siteName: string,
  courseIds?: string[],
  courseTypes?: string[],
  search?: string,
  pricing?: 'free' | 'paid',
  limit?: number,
  offset?: number
): Promise<TBaseCourse[]> => {
  try {
    if (courseIds && courseIds.length === 0) {
      return [];
    }

    const conditions = [
      eq(schema.organization.siteName, siteName),
      eq(schema.course.status, 'ACTIVE'),
      eq(schema.course.isPublished, true),
      eq(schema.course.enrollOnlyInLearningPath, false),
      eq(schema.course.isPrivate, false),
      eq(schema.course.isTemplate, false)
    ];

    if (courseIds && courseIds.length > 0) {
      conditions.push(inArray(schema.course.id, courseIds));
    }

    if (courseTypes && courseTypes.length > 0) {
      conditions.push(inArray(schema.course.type, courseTypes as (typeof schema.courseType.enumValues)[number][]));
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(or(ilike(schema.course.title, pattern), ilike(schema.course.description, pattern))!);
    }

    if (pricing === 'free') {
      conditions.push(eq(schema.course.cost, 0));
    } else if (pricing === 'paid') {
      conditions.push(gt(schema.course.cost, 0));
    }

    const exerciseCountSql = sql<number>`(
      SELECT COUNT(*)::bigint
      FROM ${schema.exercise} as ex
      LEFT JOIN ${schema.lesson} as el ON el.id = ex.lesson_id
      WHERE ${or(eq(sql`ex.course_id`, schema.course.id), eq(sql`el.course_id`, schema.course.id))}
    )`.as('exercise_count');

    const activityCountSql = sql<number>`(
      SELECT COUNT(*)::bigint
      FROM ${schema.courseActivity} as ca
      WHERE ${eq(sql`ca.course_id`, schema.course.id)}
    )`.as('activity_count');

    const result = limit
      ? await db
          .select({
            course: schema.course,
            lessonCount: sql<number>`COUNT(${schema.lesson.id})`.as('lesson_count'),
            exerciseCount: exerciseCountSql,
            activityCount: activityCountSql,
            moduleCount: scormModuleCountSql()
          })
          .from(schema.course)
          .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
          .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
          .leftJoin(schema.lesson, eq(schema.course.id, schema.lesson.courseId))
          .where(and(...conditions))
          .groupBy(schema.course.id)
          .orderBy(asc(schema.course.displayOrder), desc(schema.course.createdAt))
          .limit(limit)
          .offset(offset ?? 0)
      : await db
          .select({
            course: schema.course,
            lessonCount: sql<number>`COUNT(${schema.lesson.id})`.as('lesson_count'),
            exerciseCount: exerciseCountSql,
            activityCount: activityCountSql,
            moduleCount: scormModuleCountSql()
          })
          .from(schema.course)
          .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
          .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
          .leftJoin(schema.lesson, eq(schema.course.id, schema.lesson.courseId))
          .where(and(...conditions))
          .groupBy(schema.course.id)
          .orderBy(asc(schema.course.displayOrder), desc(schema.course.createdAt));

    return result.map((row) => ({
      ...withResolvedCourseBannerImage(row.course),
      lessonCount: Number(row.lessonCount),
      exerciseCount: Number(row.exerciseCount),
      activityCount: Number(row.activityCount),
      moduleCount: Number(row.moduleCount)
    }));
  } catch (error) {
    console.error('getCoursesBySiteName error:', error);
    throw new Error(
      `Failed to get courses by site name "${siteName}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

export async function getPrivateCourseIds(courseIds: string[], dbClient: DbOrTxClient = db): Promise<string[]> {
  try {
    if (courseIds.length === 0) {
      return [];
    }

    const rows = await dbClient
      .select({ id: schema.course.id })
      .from(schema.course)
      .where(and(inArray(schema.course.id, courseIds), eq(schema.course.isPrivate, true)));

    return rows.map((row) => row.id);
  } catch (error) {
    console.error('getPrivateCourseIds error:', error);
    throw new Error(`Failed to get private course ids: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export const countPublishedCoursesBySiteName = async (
  siteName: string,
  courseIds?: string[],
  courseTypes?: string[],
  search?: string,
  pricing?: 'free' | 'paid'
): Promise<number> => {
  try {
    if (courseIds && courseIds.length === 0) {
      return 0;
    }

    const conditions = [
      eq(schema.organization.siteName, siteName),
      eq(schema.course.status, 'ACTIVE'),
      eq(schema.course.isPublished, true),
      eq(schema.course.enrollOnlyInLearningPath, false),
      eq(schema.course.isPrivate, false),
      eq(schema.course.isTemplate, false)
    ];

    if (courseIds && courseIds.length > 0) {
      conditions.push(inArray(schema.course.id, courseIds));
    }

    if (courseTypes && courseTypes.length > 0) {
      conditions.push(inArray(schema.course.type, courseTypes as (typeof schema.courseType.enumValues)[number][]));
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(or(ilike(schema.course.title, pattern), ilike(schema.course.description, pattern))!);
    }

    if (pricing === 'free') {
      conditions.push(eq(schema.course.cost, 0));
    } else if (pricing === 'paid') {
      conditions.push(gt(schema.course.cost, 0));
    }

    const [result] = await db
      .select({
        total: count(schema.course.id)
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
      .where(and(...conditions));

    return Number(result?.total ?? 0);
  } catch (error) {
    console.error('countPublishedCoursesBySiteName error:', error);
    throw new Error(
      `Failed to count courses by site name "${siteName}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

/**
 * Reorders courses for an organization
 * @param orgId Organization ID the courses must belong to
 * @param orders Array of course IDs with their new display positions
 * @throws Error if any course does not belong to the organization
 */
export const reorderOrgCourses = async (orgId: string, orders: { id: string; order: number }[]) => {
  try {
    const courseIds = orders.map(({ id }) => id);

    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`org_course_order:${orgId}`}))`);

      const allOrgCourses = await tx
        .select({ id: schema.course.id })
        .from(schema.course)
        .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
        .where(eq(schema.group.organizationId, orgId));

      const allOrgCourseIds = allOrgCourses.map((course) => course.id);
      const allOrgCourseIdSet = new Set(allOrgCourseIds);

      const invalidId = courseIds.find((id) => !allOrgCourseIdSet.has(id));
      if (invalidId) {
        throw new Error(`Course ${invalidId} does not belong to this organization`);
      }

      await Promise.all(
        orders.map(({ id, order }) =>
          tx.update(schema.course).set({ displayOrder: order }).where(eq(schema.course.id, id))
        )
      );

      const selectedIds = new Set(courseIds);
      const deselectedIds = allOrgCourseIds.filter((id) => !selectedIds.has(id));

      if (deselectedIds.length > 0) {
        await tx
          .update(schema.course)
          .set({ displayOrder: null })
          .where(and(inArray(schema.course.id, deselectedIds), isNotNull(schema.course.displayOrder)));
      }
    });
  } catch (error) {
    console.error('reorderOrgCourses error:', error);
    throw new Error(`Failed to reorder courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

/**
 * Gets courses by organization orgId
 * @param orgId Organization orgId
 * @returns Array of courses with lesson counts and organization info
 */
export const getCoursesById = async (orgId: string): Promise<TCourse[]> => {
  try {
    const result = await db
      .select({
        course: schema.course,
        organization: {
          id: schema.organization.id,
          name: schema.organization.name,
          siteName: schema.organization.siteName,
          avatarUrl: schema.organization.avatarUrl
        },
        lessonCount: sql<number>`COUNT(${schema.lesson.id})`.as('lesson_count')
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
      .leftJoin(schema.lesson, eq(schema.course.id, schema.lesson.courseId))
      .where(
        and(
          eq(schema.organization.id, orgId),
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isPublished, true),
          eq(schema.course.isTemplate, false)
        )
      )
      .groupBy(
        schema.course.id,
        schema.organization.id,
        schema.organization.name,
        schema.organization.siteName,
        schema.organization.avatarUrl
      );

    return result.map((row) => ({
      ...withResolvedCourseBannerImage(row.course),
      lessons: [{ count: Number(row.lessonCount) }],
      group: {
        organization: row.organization
      }
    }));
  } catch (error) {
    console.error('getCoursesById error:', error);
    throw new Error(
      `Failed to get courses by org ID "${orgId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

/**
 * Gets lessons by organization siteName
 * @param siteName Organization site name
 * @returns Array of lessons
 */
export const getLessonsBySiteName = async (siteName: string) => {
  const result = await db
    .select({
      lesson: schema.lesson
    })
    .from(schema.lesson)
    .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
    .where(eq(schema.organization.siteName, siteName))
    .limit(1);

  return result.map((row) => row.lesson);
};

/**
 * Gets exercises by organization siteName
 * @param siteName Organization site name
 * @returns Array of exercises
 */
export const getExercisesBySiteName = async (siteName: string) => {
  const result = await db
    .select({
      exercise: schema.exercise
    })
    .from(schema.exercise)
    .leftJoin(schema.lesson, eq(schema.exercise.lessonId, schema.lesson.id))
    .innerJoin(
      schema.course,
      or(eq(schema.exercise.courseId, schema.course.id), eq(schema.lesson.courseId, schema.course.id))
    )
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
    .where(eq(schema.organization.siteName, siteName))
    .limit(1);

  return result.map((row) => row.exercise);
};

/**
 * Gets courses by organization siteName (for setup - includes unpublished courses)
 * @param siteName Organization site name
 * @returns Array of courses with organization info
 */
export const getCoursesBySiteNameForSetup = async (siteName: string) => {
  const result = await db
    .select({
      course: schema.course
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
    .where(eq(schema.organization.siteName, siteName));

  return result.map((row) => ({
    ...withResolvedCourseBannerImage(row.course)
  }));
};
export async function getCourseById(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    const rows = await dbClient.select().from(schema.course).where(eq(schema.course.id, courseId)).limit(1);

    return rows.map(withResolvedCourseBannerImage);
  } catch (error) {
    console.error('getCourseById error:', error);
    throw new Error(
      `Failed to get course by ID "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns the id and title of every given course that is enroll-only in a
 * learning path. Bulk enrollment flows use this to skip direct
 * course assignment (reporting the skip) instead of failing the whole batch.
 */
export async function getEnrollOnlyInLearningPathCourses(
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; title: string }>> {
  if (courseIds.length === 0) {
    return [];
  }

  try {
    return await dbClient
      .select({ id: schema.course.id, title: schema.course.title })
      .from(schema.course)
      .where(and(inArray(schema.course.id, courseIds), eq(schema.course.enrollOnlyInLearningPath, true)));
  } catch (error) {
    console.error('getEnrollOnlyInLearningPathCourses error:', error);
    throw new Error(`Failed to get path-only courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Reads a course row and locks it until the surrounding transaction ends. Must be called with a transaction client.
 */
export async function getCourseByIdForUpdate(courseId: string, dbClient: DbOrTxClient) {
  try {
    return await dbClient.select().from(schema.course).where(eq(schema.course.id, courseId)).limit(1).for('update');
  } catch (error) {
    console.error('getCourseByIdForUpdate error:', error);
    throw new Error(
      `Failed to lock course by ID "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets a course by ID or slug with related data (group, attendance, content items).
 * @param courseId Course ID (optional if slug provided)
 * @param slug Course slug (optional if courseId provided)
 * @param profileId Profile ID of the current user (optional)
 * @returns Course with related data or null if not found
 */
export type CourseWithRelations = TCourse & {
  group:
    | (TGroup & {
        members: (TGroupmember & {
          profile: Pick<TProfile, 'id' | 'fullname' | 'username' | 'avatarUrl' | 'email'> | null;
        })[];
      })
    | null;
  attendance: TGroupAttendance[];
  contentItems: CourseContentItemRow[];
  /** Set when course has groupId (from join on group -> organization) */
  org?: {
    id: string;
    name: string;
    siteName: string | null;
    customDomain: string | null;
    isCustomDomainVerified: boolean | null;
    theme: string | null;
    avatarUrl: string | null;
    settings: (typeof schema.organization.$inferSelect)['settings'];
  } | null;
};

export async function getCourseWithRelations(
  courseId?: string,
  slug?: string,
  profileId?: string
): Promise<CourseWithRelations | null> {
  try {
    if (!courseId && !slug) {
      throw new Error('Either courseId or slug must be provided');
    }

    // Get course
    const courseQuery = slug
      ? db
          .select()
          .from(schema.course)
          .where(and(eq(schema.course.slug, slug), eq(schema.course.status, 'ACTIVE')))
      : db
          .select()
          .from(schema.course)
          .where(and(eq(schema.course.id, courseId!), eq(schema.course.status, 'ACTIVE')));

    const courses = await courseQuery.limit(1);
    if (courses.length === 0) {
      return null;
    }

    const course = courses[0];
    const finalCourseId = course.id;

    // Type definitions for query results (group query joins organization for org context)
    type GroupQueryRow = {
      group: TGroup;
      member: TGroupmember | null;
      profile: Pick<TProfile, 'id' | 'fullname' | 'username' | 'avatarUrl' | 'email'> | null;
      organization: {
        id: string;
        name: string;
        siteName: string | null;
        customDomain: string | null;
        isCustomDomainVerified: boolean | null;
        theme: string | null;
        avatarUrl: string | null;
        settings: (typeof schema.organization.$inferSelect)['settings'];
      } | null;
    };
    // Fetch group data (and org via join) if groupId exists
    const groupDataPromise: Promise<GroupQueryRow[]> = course.groupId
      ? db
          .select({
            group: schema.group,
            member: schema.groupmember,
            profile: {
              id: schema.profile.id,
              fullname: schema.profile.fullname,
              username: schema.profile.username,
              avatarUrl: schema.profile.avatarUrl,
              email: schema.profile.email
            },
            organization: {
              id: schema.organization.id,
              name: schema.organization.name,
              siteName: schema.organization.siteName,
              customDomain: schema.organization.customDomain,
              isCustomDomainVerified: schema.organization.isCustomDomainVerified,
              theme: schema.organization.theme,
              avatarUrl: schema.organization.avatarUrl,
              settings: schema.organization.settings
            }
          })
          .from(schema.group)
          .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
          .leftJoin(schema.groupmember, eq(schema.group.id, schema.groupmember.groupId))
          .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
          .where(eq(schema.group.id, course.groupId))
      : Promise.resolve([]);

    // Fetch related data in parallel
    const [groupData, contentItems, attendance] = await Promise.all([
      groupDataPromise,
      getCourseContentItems(finalCourseId, profileId),
      // Get attendance (using courseId, not groupId)
      db.select().from(schema.groupAttendance).where(eq(schema.groupAttendance.courseId, finalCourseId))
    ]);

    // Transform group data
    const groupMembers = groupData
      .filter((row) => row.member)
      .map((row) => ({
        ...row.member!,
        profile: row.profile || null
      }));

    const group =
      groupData.length > 0 && groupData[0].group
        ? {
            ...groupData[0].group,
            members: groupMembers
          }
        : null;

    const org =
      groupData.length > 0 && groupData[0].organization
        ? {
            id: groupData[0].organization.id,
            name: groupData[0].organization.name,
            siteName: groupData[0].organization.siteName ?? null,
            customDomain: groupData[0].organization.customDomain ?? null,
            isCustomDomainVerified: groupData[0].organization.isCustomDomainVerified ?? null,
            theme: groupData[0].organization.theme ?? null,
            avatarUrl: groupData[0].organization.avatarUrl ?? null,
            settings: groupData[0].organization.settings ?? null
          }
        : null;

    return {
      ...withResolvedCourseBannerImage(course),
      group,
      attendance,
      contentItems,
      ...(org !== null && { org })
    };
  } catch (error) {
    console.error('getCourseWithRelations error:', error);
    throw new Error(`Failed to get course with relations: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function createCourse(newCourse: TNewCourse, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient.insert(schema.course).values(newCourse).returning();
  } catch (error) {
    console.error('createCourse error:', error);
    throw Object.assign(
      new Error(`Failed to create course: ${error instanceof Error ? error.message : 'Unknown error'}`),
      { cause: error }
    );
  }
}

export async function createCourseNewsfeed(newsfeed: TNewCourseNewsfeed, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient.insert(schema.courseNewsfeed).values(newsfeed).returning();
  } catch (error) {
    console.error('createCourseNewsfeed error:', error);
    throw new Error(`Failed to create course newsfeed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Updates a course by ID
 * @param courseId Course ID
 * @param data Partial course data to update
 * @returns Updated course
 */
export async function updateCourse(courseId: string, data: Partial<TCourse>, dbClient: DbOrTxClient = db) {
  try {
    const [updated] = await dbClient
      .update(schema.course)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(eq(schema.course.id, courseId))
      .returning();
    return updated;
  } catch (error) {
    console.error('updateCourse error:', error);
    throw new Error(`Failed to update course: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Shallow-merges `patch` into a course's metadata in one statement, so concurrent writers never drop each other's keys.
 * Returns the updated course, or undefined when it does not exist.
 */
export async function mergeCourseMetadata(
  courseId: string,
  patch: Partial<NonNullable<TCourse['metadata']>>,
  dbClient: DbOrTxClient = db
) {
  try {
    const patchJson = JSON.stringify(patch);
    const updatedAt = new Date().toISOString();
    const [updated] = await dbClient
      .update(schema.course)
      .set({
        metadata: sql`COALESCE(${schema.course.metadata}, '{}'::jsonb) || ${patchJson}::jsonb`,
        updatedAt
      })
      .where(eq(schema.course.id, courseId))
      .returning();

    return updated;
  } catch (error) {
    console.error('mergeCourseMetadata error:', error);
    throw new Error(`Failed to update course metadata: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Bumps updatedAt on a course without changing any other fields.
 * Call this whenever course content (lessons, exercises) changes.
 */
export async function touchCourseUpdatedAt(courseId: string) {
  try {
    await db.update(schema.course).set({ updatedAt: new Date().toISOString() }).where(eq(schema.course.id, courseId));
  } catch (error) {
    console.error('touchCourseUpdatedAt error:', error);
  }
}

/**
 * Soft deletes a course by setting status to 'DELETED'
 * @param courseId Course ID
 * @returns Updated course
 */
export async function deleteCourse(courseId: string) {
  try {
    const [deleted] = await db
      .update(schema.course)
      .set({ status: 'DELETED', updatedAt: new Date().toISOString() })
      .where(eq(schema.course.id, courseId))
      .returning();
    return deleted;
  } catch (error) {
    console.error('deleteCourse error:', error);
    throw new Error(`Failed to delete course: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Gets course progress for a profile
 * Recreates the logic from get_course_progress RPC function
 * @param courseId Course ID
 * @param profileId Profile ID
 * @returns Course progress with counts of lessons, completed lessons, exercises, and completed exercises
 */
export async function getCourseProgress(
  courseId: string,
  profileId: string
): Promise<{
  lessonsCount: number;
  lessonsCompleted: number;
  exercisesCount: number;
  exercisesCompleted: number;
  activitiesCount: number;
  activitiesCompleted: number;
  groupMemberId: string | null;
  roleId: number | null;
  enrolledAt: string | null;
  completedAt: string | null;
  certificateEarnedAt: string | null;
  certificationEmailSentAt: string | null;
}> {
  try {
    // Get the groupmember ID for this profile in the course
    const groupMemberResult = await db
      .select({
        id: schema.groupmember.id,
        roleId: schema.groupmember.roleId,
        enrolledAt: schema.groupmember.createdAt,
        completedAt: schema.groupmember.completedAt,
        certificateEarnedAt: schema.groupmember.certificateEarnedAt,
        certificationEmailSentAt: schema.groupmember.certificationEmailSentAt
      })
      .from(schema.groupmember)
      .innerJoin(schema.course, eq(schema.course.groupId, schema.groupmember.groupId))
      .where(and(eq(schema.course.id, courseId), eq(schema.groupmember.profileId, profileId)))
      .limit(1);

    if (groupMemberResult.length === 0) {
      // User is not a member of this course
      return {
        lessonsCount: 0,
        lessonsCompleted: 0,
        exercisesCount: 0,
        exercisesCompleted: 0,
        activitiesCount: 0,
        activitiesCompleted: 0,
        groupMemberId: null,
        roleId: null,
        enrolledAt: null,
        completedAt: null,
        certificateEarnedAt: null,
        certificationEmailSentAt: null
      };
    }

    const groupMemberId = groupMemberResult[0].id;
    const roleId = groupMemberResult[0].roleId;
    const enrolledAt = groupMemberResult[0].enrolledAt ?? null;
    const completedAt = groupMemberResult[0].completedAt ?? null;
    const certificateEarnedAt = groupMemberResult[0].certificateEarnedAt ?? null;
    const certificationEmailSentAt = groupMemberResult[0].certificationEmailSentAt ?? null;

    const [lessons, completedLessons, exercises, [completedRow], activities, [completedActivitiesRow]] =
      await Promise.all([
        db
          .select({ id: schema.lesson.id })
          .from(schema.lesson)
          .where(and(eq(schema.lesson.courseId, courseId), sql`${schema.lesson.completionPolicy} != 'none'`)),

        db
          .select({ id: schema.lessonCompletion.id })
          .from(schema.lessonCompletion)
          .innerJoin(schema.lesson, eq(schema.lessonCompletion.lessonId, schema.lesson.id))
          .where(
            and(
              eq(schema.lesson.courseId, courseId),
              sql`${schema.lesson.completionPolicy} != 'none'`,
              eq(schema.lessonCompletion.profileId, profileId),
              eq(schema.lessonCompletion.isComplete, true)
            )
          ),

        db
          .select({ id: schema.exercise.id })
          .from(schema.exercise)
          .leftJoin(schema.lesson, eq(schema.exercise.lessonId, schema.lesson.id))
          .where(
            and(
              or(eq(schema.exercise.courseId, courseId), eq(schema.lesson.courseId, courseId)),
              sql`${schema.exercise.completionPolicy} != 'none'`
            )
          ),

        db
          .select({
            exercisesCompleted: sql<number>`count(*)::int`
          })
          .from(schema.exercise)
          .leftJoin(schema.lesson, eq(schema.exercise.lessonId, schema.lesson.id))
          .where(
            and(
              or(eq(schema.exercise.courseId, courseId), eq(schema.lesson.courseId, courseId)),
              sql`${schema.exercise.completionPolicy} != 'none'`,
              isExerciseCompletedSql('exercise', { groupMemberId })
            )
          ),

        db
          .select({ id: schema.courseActivity.id })
          .from(schema.courseActivity)
          .where(eq(schema.courseActivity.courseId, courseId)),

        db
          .select({
            activitiesCompleted: sql<number>`count(*)::int`
          })
          .from(schema.courseActivity)
          .where(
            and(eq(schema.courseActivity.courseId, courseId), isActivityCompletedSql('course_activity', profileId))
          )
      ]);

    return {
      lessonsCount: lessons.length,
      lessonsCompleted: completedLessons.length,
      exercisesCount: exercises.length,
      exercisesCompleted: completedRow?.exercisesCompleted ?? 0,
      activitiesCount: activities.length,
      activitiesCompleted: completedActivitiesRow?.activitiesCompleted ?? 0,
      groupMemberId,
      roleId,
      enrolledAt,
      completedAt,
      certificateEarnedAt,
      certificationEmailSentAt
    };
  } catch (error) {
    console.error('getCourseProgress error:', error);
    throw new Error(`Failed to get course progress: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Course + org fields needed for certification email and completion rules */
export type TCourseCertificationRow = {
  certificate: {
    isDownloadable?: boolean;
    theme?: string;
    deadline?: string | null;
    emailMessage?: string | null;
  } | null;
  title: string;
  type: TCourseType | null;
  orgId: string;
  orgSiteName: string | null;
  orgCustomDomain: string | null;
  orgIsCustomDomainVerified: boolean | null;
  orgName: string;
  orgAvatarUrl: string | null;
  orgTheme: string | null;
};

export async function getCourseCertificationRow(courseId: string): Promise<TCourseCertificationRow | null> {
  try {
    const [row] = await db
      .select({
        certificate: schema.course.certificate,
        title: schema.course.title,
        type: schema.course.type,
        orgId: schema.organization.id,
        orgSiteName: schema.organization.siteName,
        orgCustomDomain: schema.organization.customDomain,
        orgIsCustomDomainVerified: schema.organization.isCustomDomainVerified,
        orgName: schema.organization.name,
        orgAvatarUrl: schema.organization.avatarUrl,
        orgTheme: schema.organization.theme
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseCertificationRow error:', error);
    throw new Error(
      `Failed to get course certification row: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

type OrgCoursePublishedStatus = 'published' | 'unpublished' | 'private';
type OrgCoursePricing = 'free' | 'paid';
type OrgCourseSortKey = 'date_created' | 'last_updated_at' | 'published' | 'lessons' | 'name' | 'price';
type OrgCourseSortOrder = 'asc' | 'desc';

interface GetOrgCoursesOptions {
  /** Organization ID (required) */
  orgId: string;
  /** Profile ID - if provided, filters to courses where user is a member */
  profileId?: string;
  /** Optional course IDs filter */
  courseIds?: string[];
  /** Optional search query against the course title */
  search?: string;
  /** Optional exact course slug */
  slug?: string;
  /** Optional exact course title, case-insensitive */
  title?: string;
  type?: TCourseType;
  format?: TCourseFormat;
  publishedStatus?: OrgCoursePublishedStatus;
  pricing?: OrgCoursePricing;
  sortKey?: OrgCourseSortKey;
  order?: OrgCourseSortOrder;
  /** Page number (1-indexed) */
  page?: number;
  /** Page size */
  limit?: number;
}

export interface GetOrgCoursesResult {
  items: TAdminCourse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function orgCourseListConditions({
  orgId,
  courseIds,
  search,
  slug,
  title,
  type,
  format,
  publishedStatus,
  pricing
}: Pick<
  GetOrgCoursesOptions,
  'orgId' | 'courseIds' | 'search' | 'slug' | 'title' | 'type' | 'format' | 'publishedStatus' | 'pricing'
>) {
  const conditions = [
    eq(schema.group.organizationId, orgId),
    eq(schema.course.status, 'ACTIVE'),
    eq(schema.course.isTemplate, false)
  ];

  if (courseIds && courseIds.length > 0) {
    conditions.push(inArray(schema.course.id, courseIds));
  }

  if (search?.trim()) {
    conditions.push(ilike(schema.course.title, toContainsPattern(search.trim())));
  }

  if (slug) {
    conditions.push(eq(schema.course.slug, slug));
  }

  if (title) {
    conditions.push(eq(sql`lower(${schema.course.title})`, title.trim().toLowerCase()));
  }

  if (type) {
    conditions.push(eq(schema.course.type, type));
  }

  if (format) {
    conditions.push(eq(schema.course.format, format));
  }

  if (publishedStatus === 'published') {
    conditions.push(eq(schema.course.isPublished, true));
  }

  if (publishedStatus === 'unpublished') {
    conditions.push(eq(schema.course.isPublished, false));
  }

  if (publishedStatus === 'private') {
    conditions.push(eq(schema.course.isPrivate, true));
  }

  if (pricing) {
    const isPaidCourse = sql`COALESCE((${schema.course.metadata}->>'paymentEnabled')::boolean, COALESCE(${schema.course.cost}, 0) > 0)`;
    conditions.push(pricing === 'paid' ? isPaidCourse : sql`NOT (${isPaidCourse})`);
  }

  return conditions;
}

function orgCourseListOrderBy(sortKey?: OrgCourseSortKey, order?: OrgCourseSortOrder) {
  const direction = order === 'asc' ? asc : desc;
  const column =
    sortKey === 'last_updated_at'
      ? sql`COALESCE(${schema.course.updatedAt}, ${schema.course.createdAt})`
      : sortKey === 'published'
        ? schema.course.isPublished
        : sortKey === 'lessons'
          ? sql`COUNT(DISTINCT ${schema.lesson.id}) + CASE
              WHEN ${schema.course.format} = 'single_activity' THEN ${scormModuleCountExpression()}
              ELSE 0
            END`
          : sortKey === 'name'
            ? sql`lower(${schema.course.title})`
            : sortKey === 'price'
              ? sql`COALESCE(${schema.course.cost}, 0)`
              : schema.course.createdAt;

  return [direction(column), direction(schema.course.id)];
}

export async function countOrgCourses(
  {
    orgId,
    profileId,
    courseIds,
    search,
    slug,
    title,
    type,
    format,
    publishedStatus,
    pricing
  }: Pick<
    GetOrgCoursesOptions,
    | 'orgId'
    | 'profileId'
    | 'courseIds'
    | 'search'
    | 'slug'
    | 'title'
    | 'type'
    | 'format'
    | 'publishedStatus'
    | 'pricing'
  >,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    if (courseIds && courseIds.length === 0) {
      return 0;
    }

    const conditions = orgCourseListConditions({
      orgId,
      courseIds,
      search,
      slug,
      title,
      type,
      format,
      publishedStatus,
      pricing
    });

    const totalQuery = profileId
      ? dbClient
          .select({ count: count(schema.course.id) })
          .from(schema.course)
          .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
          .innerJoin(
            schema.groupmember,
            and(eq(schema.groupmember.groupId, schema.group.id), eq(schema.groupmember.profileId, profileId))
          )
          .where(and(...conditions))
      : dbClient
          .select({ count: count(schema.course.id) })
          .from(schema.course)
          .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
          .where(and(...conditions));

    const [countRow] = await totalQuery;
    return Number(countRow?.count ?? 0);
  } catch (error) {
    console.error('countOrgCourses error:', error);
    throw new Error(`Failed to count org courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Gets courses for an organization with optional member filtering
 * Returns courses with lesson_count and total_students
 * @param options.orgId Organization ID
 * @param options.profileId Optional profile ID to filter by membership
 * @returns Array of courses with admin-level data
 */
export const getOrgCourses = async (
  {
    orgId,
    profileId,
    courseIds,
    search,
    slug,
    title,
    type,
    format,
    publishedStatus,
    pricing,
    sortKey,
    order,
    page = 1,
    limit = 20
  }: GetOrgCoursesOptions,
  dbClient: DbOrTxClient = db
): Promise<GetOrgCoursesResult> => {
  try {
    if (courseIds && courseIds.length === 0) {
      return {
        items: [],
        total: 0,
        page,
        limit,
        totalPages: 0
      };
    }

    const conditions = orgCourseListConditions({
      orgId,
      courseIds,
      search,
      slug,
      title,
      type,
      format,
      publishedStatus,
      pricing
    });
    const total = await countOrgCourses(
      { orgId, profileId, courseIds, search, slug, title, type, format, publishedStatus, pricing },
      dbClient
    );

    const baseQuery = dbClient
      .select({
        course: schema.course,
        lessonCount: sql<number>`COUNT(DISTINCT ${schema.lesson.id})`.as('lesson_count'),
        studentCount: sql<number>`(SELECT COUNT(*)::bigint
          FROM ${schema.groupmember} as gm
          WHERE ${eq(sql`gm.group_id`, schema.course.groupId)}
          AND gm.role_id = ${ROLE.STUDENT}
        )`.as('total_students'),
        exerciseCount: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.exercise} as ex
          LEFT JOIN ${schema.lesson} as el ON el.id = ex.lesson_id
          WHERE ${or(eq(sql`ex.course_id`, schema.course.id), eq(sql`el.course_id`, schema.course.id))}
        )`.as('exercise_count'),
        activityCount: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.courseActivity} as ca
          WHERE ${eq(sql`ca.course_id`, schema.course.id)}
        )`.as('activity_count'),
        moduleCount: scormModuleCountSql()
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .leftJoin(schema.lesson, eq(schema.course.id, schema.lesson.courseId));

    const itemsQuery = profileId
      ? baseQuery
          .innerJoin(
            schema.groupmember,
            and(eq(schema.groupmember.groupId, schema.group.id), eq(schema.groupmember.profileId, profileId))
          )
          .where(and(...conditions))
      : baseQuery.where(and(...conditions));

    const result = await itemsQuery
      .groupBy(schema.course.id)
      .orderBy(...orgCourseListOrderBy(sortKey, order))
      .limit(limit)
      .offset((page - 1) * limit);

    return {
      items: result.map((row) => ({
        ...withResolvedCourseBannerImage(row.course),
        lessonCount: Number(row.lessonCount),
        totalStudents: Number(row.studentCount),
        exerciseCount: Number(row.exerciseCount),
        activityCount: Number(row.activityCount),
        moduleCount: Number(row.moduleCount)
      })),
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit)
    };
  } catch (error) {
    console.error('getOrgCourses error:', error);
    throw new Error(`Failed to get org courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

export interface TSearchOrgCourse {
  id: string;
  title: string;
  slug: string | null;
  description: string;
  updatedAt: string | null;
}

export async function searchOrgCourses(orgId: string, search: string, limit: number): Promise<TSearchOrgCourse[]> {
  try {
    const searchValue = `%${search.trim()}%`;

    return await db
      .select({
        id: schema.course.id,
        title: schema.course.title,
        slug: schema.course.slug,
        description: schema.course.description,
        updatedAt: schema.course.updatedAt
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(
        and(
          eq(schema.group.organizationId, orgId),
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isTemplate, false),
          or(ilike(schema.course.title, searchValue), ilike(schema.course.description, searchValue))
        )
      )
      .orderBy(desc(schema.course.updatedAt))
      .limit(limit);
  } catch (error) {
    console.error('searchOrgCourses error:', error);
    throw new Error(`Failed to search org courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Searches the published courses a learner can open in the org: on the course team, through a grant that opens
 * the course (`courseGrantOpensSql`), or through a cohort that includes it. Powers the LMS palette.
 */
export async function searchLmsCourses(
  orgId: string,
  profileId: string,
  search: string,
  limit: number
): Promise<TSearchOrgCourse[]> {
  try {
    const searchValue = `%${search.trim()}%`;
    const opensThroughGrant = courseGrantOpensSql({
      courseId: schema.course.id,
      profileId,
      groupmemberId: schema.groupmember.id
    });
    const opensForGroupMember = and(
      isNotNull(schema.groupmember.id),
      or(inArray(schema.groupmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]), opensThroughGrant)
    );

    const result = await db
      .select({
        id: schema.course.id,
        title: schema.course.title,
        slug: schema.course.slug,
        description: schema.course.description,
        updatedAt: schema.course.updatedAt
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .leftJoin(
        schema.groupmember,
        and(eq(schema.group.id, schema.groupmember.groupId), eq(schema.groupmember.profileId, profileId))
      )
      .leftJoin(schema.programCourse, eq(schema.course.id, schema.programCourse.courseId))
      .leftJoin(
        schema.program,
        and(
          eq(schema.programCourse.programId, schema.program.id),
          eq(schema.program.organizationId, orgId),
          eq(schema.program.status, 'ACTIVE')
        )
      )
      .leftJoin(
        schema.programMember,
        and(eq(schema.program.id, schema.programMember.programId), eq(schema.programMember.profileId, profileId))
      )
      .where(
        and(
          eq(schema.group.organizationId, orgId),
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isPublished, true),
          or(opensForGroupMember, isNotNull(schema.programMember.id)),
          or(ilike(schema.course.title, searchValue), ilike(schema.course.description, searchValue))
        )
      )
      .groupBy(schema.course.id)
      .orderBy(desc(schema.course.updatedAt))
      .limit(limit);

    return result;
  } catch (error) {
    console.error('searchLmsCourses error:', error);
    throw new Error(`Failed to search LMS courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

interface GetEnrolledCoursesOptions {
  /** Organization ID (required) */
  orgId: string;
  /** Student's profile ID (required) */
  profileId: string;
  /**
   * When true, only courses the learner takes on their own: a live non-path
   * grant, and never a course that `enrollOnlyInLearningPath` (My Learning course
   * cards per the learning-paths PRD). Defaults to false to preserve the legacy
   * groupmember/program listing. Requires the grant backfill to have run.
   */
  nonPathOnly?: boolean;
  /**
   * When true, also returns enrollments the student cannot open right now
   * (unpublished courses, revoked grants), for staff reading a student's record.
   * Defaults to false: learner-facing lists only show courses that open.
   */
  includeUnopenable?: boolean;
}

/**
 * Gets enrolled courses for a student in an organization
 * Returns courses where the student is enrolled with lesson_count and progress_rate,
 * leaving out any the student could not open unless `includeUnopenable` is set:
 * unpublished courses they are not on the team of (the course's, or a program's
 * as admin or tutor while not a student of the course), and courses whose
 * enrollment grants were all revoked
 * @param options.orgId Organization ID
 * @param options.profileId Student's profile ID
 * @returns Array of courses with student-level data including progress
 */
export const getEnrolledCourses = async ({
  orgId,
  profileId,
  nonPathOnly = false,
  includeUnopenable = false
}: GetEnrolledCoursesOptions): Promise<TEnrolledStudentCourse[]> => {
  try {
    const latestComplianceCycles = db
      .select({
        courseId: schema.courseCompletionRecord.courseId,
        profileId: schema.courseCompletionRecord.profileId,
        latestCycleNumber: sql<number>`MAX(${schema.courseCompletionRecord.cycleNumber})`.as('latest_cycle_number')
      })
      .from(schema.courseCompletionRecord)
      .where(eq(schema.courseCompletionRecord.profileId, profileId))
      .groupBy(schema.courseCompletionRecord.courseId, schema.courseCompletionRecord.profileId)
      .as('latest_enrolled_course_compliance_cycles');

    const opensThroughGrant = courseGrantOpensSql({
      courseId: schema.course.id,
      profileId,
      groupmemberId: schema.groupmember.id
    });
    const holdsDirectAccess = includeUnopenable
      ? isNotNull(schema.groupmember.id)
      : and(
          isNotNull(schema.groupmember.id),
          or(inArray(schema.groupmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]), opensThroughGrant)
        );
    const isProgramStaffOffCourse = and(
      isNull(schema.groupmember.id),
      inArray(schema.programMember.roleId, [ROLE.ADMIN, ROLE.TUTOR])
    );
    const opensForMember = includeUnopenable
      ? undefined
      : or(courseOpensForMemberSql(profileId), isProgramStaffOffCourse);

    const result = await db
      .select({
        course: schema.course,
        lessonCount: sql<number>`COUNT(DISTINCT ${schema.lesson.id})`.as('lesson_count'),
        progressLessonCount:
          sql<number>`COUNT(DISTINCT CASE WHEN ${schema.lesson.completionPolicy} != 'none' THEN ${schema.lesson.id} END)`.as(
            'progress_lesson_count'
          ),
        progressRate: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.lessonCompletion} as lc
          JOIN ${schema.lesson} as l ON l.id = lc.lesson_id
          WHERE ${eq(sql`l.course_id`, schema.course.id)}
          AND l.completion_policy != 'none'
          AND lc.is_complete = true
          AND lc.profile_id = ${sql.raw(`'${profileId}'::uuid`)}
        )`.as('progress_rate'),
        exerciseCount: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.exercise} as ex
          LEFT JOIN ${schema.lesson} as el ON el.id = ex.lesson_id
          WHERE ${or(eq(sql`ex.course_id`, schema.course.id), eq(sql`el.course_id`, schema.course.id))}
        )`.as('exercise_count'),
        progressExerciseCount: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.exercise} as ex
          LEFT JOIN ${schema.lesson} as el ON el.id = ex.lesson_id
          WHERE ${or(eq(sql`ex.course_id`, schema.course.id), eq(sql`el.course_id`, schema.course.id))}
            AND ex.completion_policy != 'none'
        )`.as('progress_exercise_count'),
        exercisesCompleted: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.exercise} as ex
          LEFT JOIN ${schema.lesson} as el ON el.id = ex.lesson_id
          WHERE ${and(
            or(eq(sql`ex.course_id`, schema.course.id), eq(sql`el.course_id`, schema.course.id)),
            sql`ex.completion_policy != 'none'`,
            isExerciseCompletedSql('ex', { profileId })
          )}
        )`.as('exercises_completed'),
        activityCount: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.courseActivity} as ca
          WHERE ${eq(sql`ca.course_id`, schema.course.id)}
        )`.as('activity_count'),
        moduleCount: scormModuleCountSql(),
        activitiesCompleted: sql<number>`(
          SELECT COUNT(*)::bigint
          FROM ${schema.courseActivity} as ca
          WHERE ${and(eq(sql`ca.course_id`, schema.course.id), isActivityCompletedSql('ca', profileId))}
        )`.as('activities_completed'),
        certificateEarnedAt: schema.groupmember.certificateEarnedAt,
        completedAt: schema.groupmember.completedAt,
        complianceStatus: schema.courseCompletionRecord.status,
        complianceCycleNumber: schema.courseCompletionRecord.cycleNumber,
        complianceDueDate: schema.courseCompletionRecord.dueDate,
        complianceValidUntil: schema.courseCompletionRecord.validUntil,
        pathPublicId: sql<string | null>`(
          SELECT lp.public_id
          FROM ${schema.learningPathCourse} lpc
          JOIN ${schema.learningPath} lp ON lp.id = lpc.learning_path_id
          JOIN ${schema.learningPathMember} lpm ON lpm.learning_path_id = lp.id
          WHERE lpc.course_id = ${schema.course.id}
            AND lpc.removed_at IS NULL
            AND lp.status = 'ACTIVE'
            AND lp.is_published
            AND lpm.profile_id = ${profileId}
            AND lpm.removed_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM ${schema.courseEnrollmentGrant} own_grant
              WHERE own_grant.course_id = ${schema.course.id}
                AND own_grant.profile_id = ${profileId}
                AND own_grant.revoked_at IS NULL
                AND own_grant.source != 'LEARNING_PATH'
            )
          ORDER BY lpm.enrolled_at, lp.id
          LIMIT 1
        )`.as('path_public_id')
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .leftJoin(
        schema.groupmember,
        and(eq(schema.group.id, schema.groupmember.groupId), eq(schema.groupmember.profileId, profileId))
      )
      .leftJoin(
        latestComplianceCycles,
        and(eq(latestComplianceCycles.courseId, schema.course.id), eq(latestComplianceCycles.profileId, profileId))
      )
      .leftJoin(
        schema.courseCompletionRecord,
        and(
          eq(schema.courseCompletionRecord.courseId, schema.course.id),
          eq(schema.courseCompletionRecord.profileId, profileId),
          eq(schema.courseCompletionRecord.cycleNumber, latestComplianceCycles.latestCycleNumber)
        )
      )
      .leftJoin(schema.programCourse, eq(schema.course.id, schema.programCourse.courseId))
      .leftJoin(
        schema.program,
        and(
          eq(schema.programCourse.programId, schema.program.id),
          eq(schema.program.organizationId, orgId),
          eq(schema.program.status, 'ACTIVE')
        )
      )
      .leftJoin(
        schema.programMember,
        and(eq(schema.program.id, schema.programMember.programId), eq(schema.programMember.profileId, profileId))
      )
      .leftJoin(schema.lesson, eq(schema.course.id, schema.lesson.courseId))
      .where(
        and(
          eq(schema.group.organizationId, orgId),
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isTemplate, false),
          or(holdsDirectAccess, isNotNull(schema.programMember.id)),
          opensForMember,
          ...(nonPathOnly
            ? [
                eq(schema.course.enrollOnlyInLearningPath, false),
                sql`EXISTS (
                  SELECT 1 FROM ${schema.courseEnrollmentGrant} g
                  WHERE g.course_id = ${schema.course.id}
                    AND g.profile_id = ${profileId}
                    AND g.revoked_at IS NULL
                    AND g.source != 'LEARNING_PATH'
                )`
              ]
            : [])
        )
      )
      .groupBy(schema.course.id, schema.groupmember.id, schema.courseCompletionRecord.id)
      .orderBy(desc(schema.course.createdAt));

    const liveCourseIds = result.filter((row) => row.course.type === 'LIVE_CLASS').map((row) => row.course.id);
    const upcomingByCourse = await getUpcomingSessionsForCourseIds(liveCourseIds, { includeRunning: true });

    return result.map((row) => ({
      ...withResolvedCourseBannerImage(row.course),
      lessonCount: Number(row.lessonCount),
      progressLessonCount: Number(row.progressLessonCount ?? 0),
      progressRate: Number(row.progressRate),
      exerciseCount: Number(row.exerciseCount),
      progressExerciseCount: Number(row.progressExerciseCount ?? 0),
      exercisesCompleted: Number(row.exercisesCompleted),
      activityCount: Number(row.activityCount),
      activitiesCompleted: Number(row.activitiesCompleted),
      moduleCount: Number(row.moduleCount),
      certificateEarnedAt: row.certificateEarnedAt ?? null,
      completedAt: row.completedAt ?? null,
      complianceStatus: row.complianceStatus ?? null,
      complianceCycleNumber: row.complianceCycleNumber ?? null,
      complianceDueDate: row.complianceDueDate ?? null,
      complianceValidUntil: row.complianceValidUntil ?? null,
      upcomingSession: upcomingByCourse.get(row.course.id) ?? null,
      pathPublicId: row.pathPublicId ?? null
    }));
  } catch (error) {
    console.error('getEnrolledCourses error:', error);
    throw new Error(`Failed to get enrolled courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

interface GetExploreCoursesOptions {
  orgId: string;
  profileId: string;
  limit?: number;
  page?: number;
  sortKey?: OrgCourseSortKey;
  order?: OrgCourseSortOrder;
}

export interface GetExploreCoursesResult {
  data: TBaseCourse[];
  total: number;
}

/**
 * Gets recommended courses (published courses user isn't enrolled in) for an organization
 *
 * @param options.orgId Organization ID
 * @param options.profileId Profile ID to exclude enrolled courses
 * @param options.limit Optional max number of courses to return
 * @param options.page Optional page number (1-based, used with limit)
 * @returns Courses with explore-level data and total count
 */
export const getExploreCourses = async ({
  orgId,
  profileId,
  limit,
  page = 1,
  sortKey,
  order
}: GetExploreCoursesOptions): Promise<GetExploreCoursesResult> => {
  try {
    const whereCondition = and(
      eq(schema.group.organizationId, orgId),
      eq(schema.course.status, 'ACTIVE'),
      eq(schema.course.isPublished, true),
      eq(schema.course.enrollOnlyInLearningPath, false),
      eq(schema.course.isPrivate, false),
      eq(schema.course.isTemplate, false),
      isNull(schema.groupmember.id),
      // Mirrors isSelfEnrollmentAllowed in @cio/utils: current key, then the
      // legacy allowNewStudent, then open. `->>` yields NULL for a JSON null,
      // so COALESCE falls through exactly as `??` does.
      sql`COALESCE(${schema.course.metadata}->>'allowSelfEnrollment', ${schema.course.metadata}->>'allowNewStudent', 'true') != 'false'`
    );

    const courseSelect = {
      course: schema.course,
      lessonCount: sql<number>`COUNT(DISTINCT ${schema.lesson.id})`.as('total_lessons'),
      exerciseCount: sql<number>`(
        SELECT COUNT(*)::bigint
        FROM ${schema.exercise} as ex
        LEFT JOIN ${schema.lesson} as el ON el.id = ex.lesson_id
        WHERE ${or(eq(sql`ex.course_id`, schema.course.id), eq(sql`el.course_id`, schema.course.id))}
      )`.as('exercise_count'),
      activityCount: sql<number>`(
        SELECT COUNT(*)::bigint
        FROM ${schema.courseActivity} as ca
        WHERE ${eq(sql`ca.course_id`, schema.course.id)}
      )`.as('activity_count'),
      moduleCount: scormModuleCountSql()
    };

    const baseSelect = db
      .select(courseSelect)
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .leftJoin(schema.lesson, eq(schema.course.id, schema.lesson.courseId))
      .leftJoin(
        schema.groupmember,
        and(eq(schema.groupmember.groupId, schema.course.groupId), eq(schema.groupmember.profileId, profileId))
      )
      .where(whereCondition)
      .groupBy(schema.course.id, schema.group.id)
      .orderBy(...orgCourseListOrderBy(sortKey, order));

    const countSelect = db
      .select({ total: count(schema.course.id) })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .leftJoin(
        schema.groupmember,
        and(eq(schema.groupmember.groupId, schema.course.groupId), eq(schema.groupmember.profileId, profileId))
      )
      .where(whereCondition);

    const [countRows, rows] = await Promise.all([
      countSelect,
      limit ? baseSelect.limit(limit).offset((page - 1) * limit) : baseSelect
    ]);

    return {
      data: rows.map((row) => ({
        ...withResolvedCourseBannerImage(row.course),
        lessonCount: Number(row.lessonCount),
        exerciseCount: Number(row.exerciseCount),
        activityCount: Number(row.activityCount),
        moduleCount: Number(row.moduleCount)
      })),
      total: Number(countRows[0]?.total ?? 0)
    };
  } catch (error) {
    console.error('getExploreCourses error:', error);
    throw new Error(`Failed to get explore courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

/**
 * Resolves the organization ID for a course via its group.
 */
export async function getOrgIdByCourseId(courseId: string, dbClient: DbOrTxClient = db): Promise<string | null> {
  try {
    const [row] = await dbClient
      .select({ orgId: schema.group.organizationId })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return row?.orgId ?? null;
  } catch (error) {
    console.error('getOrgIdByCourseId error:', error);
    throw new Error(
      `Failed to get organization ID for course: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets course with organization data (title, org name, org siteName, groupId)
 * @param courseId Course ID
 * @returns Course and organization data or null if not found
 */
export async function getCourseWithOrgData(courseId: string): Promise<{
  courseTitle: string | null;
  orgId: string;
  orgName: string | null;
  orgSiteName: string | null;
  orgCustomDomain: string | null;
  orgIsCustomDomainVerified: boolean | null;
  orgAvatarUrl: string | null;
  orgTheme: string | null;
  groupId: string | null;
  isPrivate: boolean;
  welcomeEmailMessage: string | null;
} | null> {
  try {
    const result = await db
      .select({
        courseTitle: schema.course.title,
        orgId: schema.organization.id,
        orgName: schema.organization.name,
        orgSiteName: schema.organization.siteName,
        orgCustomDomain: schema.organization.customDomain,
        orgIsCustomDomainVerified: schema.organization.isCustomDomainVerified,
        orgAvatarUrl: schema.organization.avatarUrl,
        orgTheme: schema.organization.theme,
        groupId: schema.course.groupId,
        isPrivate: schema.course.isPrivate,
        metadata: schema.course.metadata
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
      .where(eq(schema.course.id, courseId))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    const { metadata, ...rest } = result[0];

    return { ...rest, welcomeEmailMessage: metadata?.welcomeEmailMessage ?? null };
  } catch (error) {
    console.error('getCourseWithOrgData error:', error);
    throw new Error(
      `Failed to get course with org data "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets organization name by course ID
 * @param courseId Course ID
 * @returns Organization name or null if not found
 */
export async function getOrganizationByCourseId(courseId: string): Promise<{ orgName: string | null } | null> {
  try {
    const result = await db
      .select({
        orgName: schema.organization.name
      })
      .from(schema.organization)
      .innerJoin(schema.group, eq(schema.group.organizationId, schema.organization.id))
      .innerJoin(schema.course, eq(schema.course.groupId, schema.group.id))
      .where(eq(schema.course.id, courseId))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    return result[0];
  } catch (error) {
    console.error('getOrganizationByCourseId error:', error);
    throw new Error(
      `Failed to get organization by course ID "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Updates all lessons in a course to use a specific section
 * @param courseId Course ID
 * @param sectionId Section ID
 * @param tx Optional transaction context
 * @returns Number of updated lessons
 */
export async function updateLessonsSectionId(
  courseId: string,
  sectionId: string,
  dbClient?: DbOrTxClient
): Promise<number> {
  try {
    const dbInstance = dbClient || db;
    const updated = await dbInstance
      .update(schema.lesson)
      .set({ sectionId })
      .where(eq(schema.lesson.courseId, courseId))
      .returning();

    return updated.length;
  } catch (error) {
    console.error('updateLessonsSectionId error:', error);
    throw new Error(
      `Failed to update lessons section ID "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function updateUngroupedLessonsSectionId(
  courseId: string,
  sectionId: string,
  tx?: Parameters<Parameters<typeof db.transaction>[0]>[0]
): Promise<number> {
  try {
    const dbInstance = tx || db;
    const updated = await dbInstance
      .update(schema.lesson)
      .set({ sectionId })
      .where(and(eq(schema.lesson.courseId, courseId), isNull(schema.lesson.sectionId)))
      .returning();

    return updated.length;
  } catch (error) {
    console.error('updateUngroupedLessonsSectionId error:', error);
    throw new Error(
      `Failed to update ungrouped lessons section ID "${courseId}": ${
        error instanceof Error ? error.message : 'Unknown error'
      }`
    );
  }
}

export async function getCourseSectionsByCourseId(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    return dbClient.select().from(schema.courseSection).where(eq(schema.courseSection.courseId, courseId));
  } catch (error) {
    console.error('getCourseSectionsByCourseId error:', error);
    throw new Error(
      `Failed to get sections by course ID "${courseId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getCourseSectionById(sectionId: string): Promise<TCourseSection | null> {
  try {
    const [section] = await db
      .select()
      .from(schema.courseSection)
      .where(eq(schema.courseSection.id, sectionId))
      .limit(1);
    return section || null;
  } catch (error) {
    console.error('getCourseSectionById error:', error);
    throw new Error(
      `Failed to get course section by ID "${sectionId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function createCourseSections(values: TNewCourseSection[], dbClient: DbOrTxClient = db) {
  try {
    return dbClient.insert(schema.courseSection).values(values).returning();
  } catch (error) {
    console.error('createCourseSections error:', error);
    throw new Error(`Failed to create course sections: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function updateCourseSection(
  sectionId: string,
  data: Partial<TCourseSection>,
  dbClient: DbOrTxClient = db
) {
  try {
    const fields = { ...data };
    delete fields.updatedAt;
    const fieldNames = Object.keys(fields);
    const patch = contentWriteBumpsTimestamp(fieldNames) ? { ...fields, updatedAt: new Date().toISOString() } : fields;
    const [updated] = await dbClient
      .update(schema.courseSection)
      .set(patch)
      .where(eq(schema.courseSection.id, sectionId))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('updateCourseSection error:', error);
    throw new Error(
      `Failed to update course section "${sectionId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function deleteCourseSection(sectionId: string, dbClient: DbOrTxClient = db) {
  try {
    const [deleted] = await dbClient
      .delete(schema.courseSection)
      .where(eq(schema.courseSection.id, sectionId))
      .returning();
    return deleted || null;
  } catch (error) {
    console.error('deleteCourseSection error:', error);
    throw new Error(
      `Failed to delete course section "${sectionId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets group IDs for multiple courses at once
 * @param courseIds Array of course IDs
 * @returns Array of { courseId, groupId } mappings
 */
export async function getCourseGroupIds(courseIds: string[], dbClient: DbOrTxClient = db) {
  try {
    if (courseIds.length === 0) return [];

    return dbClient
      .select({ courseId: schema.course.id, groupId: schema.course.groupId })
      .from(schema.course)
      .where(inArray(schema.course.id, courseIds));
  } catch (error) {
    console.error('getCourseGroupIds error:', error);
    throw new Error(`Failed to get course group IDs: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCoursesByGroupIds(groupIds: string[], dbClient: DbOrTxClient = db) {
  if (groupIds.length === 0) return [];

  return dbClient
    .select({
      courseId: schema.course.id,
      groupId: schema.course.groupId,
      cost: schema.course.cost,
      organizationId: schema.group.organizationId
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
    .where(inArray(schema.course.groupId, groupIds));
}

/** Locks the course row so a concurrent status change can't slip past an accept in progress. */
export async function lockCourseStatusForAccept(
  dbClient: DbOrTxClient,
  courseId: string
): Promise<{ status: string; groupId: string | null } | null> {
  try {
    const [row] = await dbClient
      .select({ status: schema.course.status, groupId: schema.course.groupId })
      .from(schema.course)
      .where(eq(schema.course.id, courseId))
      .limit(1)
      .for('update');

    return row ?? null;
  } catch (error) {
    console.error('lockCourseStatusForAccept error:', error);
    throw new Error(`Failed to lock course: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Gets course group mappings for an organization, including course title
 * @param orgId Organization ID
 * @param courseIds Array of course IDs to filter
 * @returns Array of { courseId, courseTitle, groupId }
 */
export async function getOrgCourseGroups(orgId: string, courseIds: string[], dbClient: DbOrTxClient = db) {
  try {
    if (courseIds.length === 0) return [];

    const rows = await dbClient
      .select({
        courseId: schema.course.id,
        courseTitle: schema.course.title,
        groupId: schema.course.groupId,
        metadata: schema.course.metadata
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(and(eq(schema.group.organizationId, orgId), inArray(schema.course.id, courseIds)));

    return rows.map(({ metadata, ...rest }) => ({
      ...rest,
      welcomeEmailMessage: metadata?.welcomeEmailMessage ?? null
    }));
  } catch (error) {
    console.error('getOrgCourseGroups error:', error);
    throw new Error(`Failed to get org course groups: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Locks the course row until the transaction ends. Returns its id and metadata, or null when it does not exist. */
export async function lockCourseForUpdate(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    const [course] = await dbClient
      .select({ id: schema.course.id, metadata: schema.course.metadata })
      .from(schema.course)
      .where(eq(schema.course.id, courseId))
      .for('update');

    return course ?? null;
  } catch (error) {
    console.error('lockCourseForUpdate error:', error);
    throw new Error(`Failed to lock course: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** True when any course row exists with this slug. */
export async function isCourseSlugTaken(slug: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  try {
    const rows = await dbClient
      .select({ id: schema.course.id })
      .from(schema.course)
      .where(eq(schema.course.slug, slug))
      .limit(1);

    return rows.length > 0;
  } catch (error) {
    console.error('isCourseSlugTaken error:', error);
    throw new Error(`Failed to check course slug: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Course stamped with this launch-template fixture key, if one exists. */
export async function getCourseBySeedKey(seedKey: string, dbClient: DbOrTxClient = db) {
  try {
    const [row] = await dbClient
      .select({ id: schema.course.id, slug: schema.course.slug, title: schema.course.title })
      .from(schema.course)
      .where(eq(schema.course.seedKey, seedKey))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseBySeedKey error:', error);
    throw new Error(
      `Failed to look up course by seed key: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Course in this org with this slug, if one exists. */
export async function getCourseByOrgSlug(orgId: string, slug: string, dbClient: DbOrTxClient = db) {
  try {
    const [row] = await dbClient
      .select({ id: schema.course.id })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(and(eq(schema.group.organizationId, orgId), eq(schema.course.slug, slug)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseByOrgSlug error:', error);
    throw new Error(`Failed to get course by org slug: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Course `type` only; `undefined` when the course does not exist. */
export async function getCourseTypeById(courseId: string): Promise<string | undefined> {
  try {
    const [row] = await db
      .select({ type: schema.course.type })
      .from(schema.course)
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return row?.type ?? undefined;
  } catch (error) {
    console.error('getCourseTypeById error:', error);
    throw new Error(`Failed to get course type: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Updates slug + updatedAt; returns the new slug row or null if the course was missing. */
export async function updateCourseSlug(courseId: string, slug: string): Promise<{ slug: string | null } | null> {
  try {
    const [updated] = await db
      .update(schema.course)
      .set({ slug, updatedAt: new Date().toISOString() })
      .where(eq(schema.course.id, courseId))
      .returning({ slug: schema.course.slug });

    return updated ?? null;
  } catch (error) {
    console.error('updateCourseSlug error:', error);
    throw new Error(`Failed to update course slug: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface PluginCourseEnrollment {
  id: string;
  courseId: string;
  profileId: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'admin' | 'tutor' | 'student';
  status: 'active' | 'completed';
  enrolledAt: string;
  completedAt: string | null;
}

const ENROLLMENT_ROLE_ID_BY_NAME: Record<'admin' | 'tutor' | 'student', number> = {
  admin: ROLE.ADMIN,
  tutor: ROLE.TUTOR,
  student: ROLE.STUDENT
};

function resolveEnrollmentRoleFilter(role?: 'admin' | 'tutor' | 'student'): number | null {
  return role ? (ENROLLMENT_ROLE_ID_BY_NAME[role] ?? null) : null;
}

function formatEnrollmentDisplayName(fullname?: string | null, username?: string | null): string {
  return fullname?.trim() || username?.trim() || 'User';
}

function parseEnrollmentCursor(cursor?: string | null): { createdAt: string; id: string } | null {
  if (!cursor) return null;
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const [createdAt, id] = decoded.split('|');
    if (createdAt && id) return { createdAt, id };
  } catch {}
  const [createdAt, id] = cursor.split('|');
  if (createdAt && id) return { createdAt, id };
  return null;
}

function encodeEnrollmentCursor(createdAt: string, id: string): string {
  return Buffer.from(`${createdAt}|${id}`).toString('base64url');
}

export async function getPluginCourseEnrollmentsList(
  organizationId: string,
  courseId: string,
  actorId: string,
  canReadAll: boolean,
  options?: { limit?: number; cursor?: string | null; role?: 'admin' | 'tutor' | 'student' }
): Promise<{ items: PluginCourseEnrollment[]; nextCursor: string | null }> {
  const limit = Math.max(1, Math.min(Number(options?.limit) || 20, 100));

  const [courseRow] = await db
    .select({ groupId: schema.course.groupId })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        eq(schema.course.id, courseId),
        eq(schema.group.organizationId, organizationId),
        eq(schema.course.isTemplate, false)
      )
    )
    .limit(1);

  if (!courseRow || !courseRow.groupId) {
    return { items: [], nextCursor: null };
  }

  const conditions = [eq(schema.groupmember.groupId, courseRow.groupId), isNotNull(schema.groupmember.profileId)];

  const roleFilter = resolveEnrollmentRoleFilter(options?.role);
  if (roleFilter !== null) {
    conditions.push(eq(schema.groupmember.roleId, roleFilter));
  }

  if (!canReadAll) {
    conditions.push(eq(schema.groupmember.profileId, actorId));
  }

  const parsedCursor = parseEnrollmentCursor(options?.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(schema.groupmember.createdAt, parsedCursor.createdAt),
        and(eq(schema.groupmember.createdAt, parsedCursor.createdAt), lt(schema.groupmember.id, parsedCursor.id))
      )!
    );
  }

  const rows = await db
    .select({
      id: schema.groupmember.id,
      profileId: schema.groupmember.profileId,
      roleId: schema.groupmember.roleId,
      certificateEarnedAt: schema.groupmember.certificateEarnedAt,
      createdAt: schema.groupmember.createdAt,
      fullname: schema.profile.fullname,
      username: schema.profile.username,
      avatarUrl: schema.profile.avatarUrl
    })
    .from(schema.groupmember)
    .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
    .where(and(...conditions))
    .orderBy(desc(schema.groupmember.createdAt), desc(schema.groupmember.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow && lastRow.createdAt ? encodeEnrollmentCursor(lastRow.createdAt, lastRow.id) : null;

  const items: PluginCourseEnrollment[] = pageRows
    .filter((row): row is typeof row & { profileId: string } => Boolean(row.profileId))
    .map((row) => ({
      id: row.id,
      courseId,
      profileId: row.profileId,
      displayName: formatEnrollmentDisplayName(row.fullname, row.username),
      avatarUrl: row.avatarUrl ?? null,
      role: row.roleId === ROLE.ADMIN ? 'admin' : row.roleId === ROLE.TUTOR ? 'tutor' : 'student',
      status: row.certificateEarnedAt ? 'completed' : 'active',
      enrolledAt: row.createdAt ?? new Date().toISOString(),
      completedAt: row.certificateEarnedAt ?? null
    }));

  return { items, nextCursor };
}

export async function getPluginCourseEnrollmentById(
  organizationId: string,
  courseId: string,
  enrollmentId: string,
  actorId: string,
  canReadAll: boolean
): Promise<PluginCourseEnrollment | null> {
  const [courseRow] = await db
    .select({ groupId: schema.course.groupId })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        eq(schema.course.id, courseId),
        eq(schema.group.organizationId, organizationId),
        eq(schema.course.isTemplate, false)
      )
    )
    .limit(1);

  if (!courseRow || !courseRow.groupId) {
    return null;
  }

  const conditions = [
    eq(schema.groupmember.id, enrollmentId),
    eq(schema.groupmember.groupId, courseRow.groupId),
    isNotNull(schema.groupmember.profileId)
  ];

  if (!canReadAll) {
    conditions.push(eq(schema.groupmember.profileId, actorId));
  }

  const [row] = await db
    .select({
      id: schema.groupmember.id,
      profileId: schema.groupmember.profileId,
      roleId: schema.groupmember.roleId,
      certificateEarnedAt: schema.groupmember.certificateEarnedAt,
      createdAt: schema.groupmember.createdAt,
      fullname: schema.profile.fullname,
      username: schema.profile.username,
      avatarUrl: schema.profile.avatarUrl
    })
    .from(schema.groupmember)
    .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
    .where(and(...conditions))
    .limit(1);

  if (!row || !row.profileId) return null;

  return {
    id: row.id,
    courseId,
    profileId: row.profileId,
    displayName: formatEnrollmentDisplayName(row.fullname, row.username),
    avatarUrl: row.avatarUrl ?? null,
    role: row.roleId === ROLE.ADMIN ? 'admin' : row.roleId === ROLE.TUTOR ? 'tutor' : 'student',
    status: row.certificateEarnedAt ? 'completed' : 'active',
    enrolledAt: row.createdAt ?? new Date().toISOString(),
    completedAt: row.certificateEarnedAt ?? null
  };
}

export interface PluginIssuedCertificate {
  id: string;
  courseId: string;
  profileId: string;
  cycleNumber: number;
  issuedAt: string;
  expiresAt: string | null;
  status: string;
  verificationUrl: string | null;
}

export type PluginCertificateAccessScope = 'all' | 'tutor' | 'self';

export async function getPluginIssuedCertificatesList(
  organizationId: string,
  courseId: string | undefined,
  actorId: string,
  accessScope: PluginCertificateAccessScope,
  options?: { limit?: number; cursor?: string | null }
): Promise<{ items: PluginIssuedCertificate[]; nextCursor: string | null }> {
  const limit = Math.max(1, Math.min(Number(options?.limit) || 20, 100));

  const conditions = [eq(schema.group.organizationId, organizationId), eq(schema.course.isTemplate, false)];

  if (courseId) {
    conditions.push(eq(schema.courseCertificateIssue.courseId, courseId));
  }

  if (accessScope === 'self') {
    conditions.push(eq(schema.courseCertificateIssue.profileId, actorId));
  } else if (accessScope === 'tutor') {
    conditions.push(
      or(
        eq(schema.courseCertificateIssue.profileId, actorId),
        sql<boolean>`exists (
          select 1 from ${schema.groupmember}
          where ${schema.groupmember.groupId} = ${schema.course.groupId}
            and ${schema.groupmember.profileId} = ${actorId}
            and ${schema.groupmember.roleId} in (${ROLE.ADMIN}, ${ROLE.TUTOR})
        )`
      )!
    );
  }

  const parsedCursor = parseEnrollmentCursor(options?.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(schema.courseCertificateIssue.issuedAt, parsedCursor.createdAt),
        and(
          eq(schema.courseCertificateIssue.issuedAt, parsedCursor.createdAt),
          lt(schema.courseCertificateIssue.id, parsedCursor.id)
        )
      )!
    );
  }

  const rows = await db
    .select({
      id: schema.courseCertificateIssue.id,
      courseId: schema.courseCertificateIssue.courseId,
      profileId: schema.courseCertificateIssue.profileId,
      cycleNumber: schema.courseCertificateIssue.cycleNumber,
      issuedAt: schema.courseCertificateIssue.issuedAt,
      expiresAt: schema.courseCertificateIssue.expiresAt,
      status: schema.courseCertificateIssue.status,
      fileUrl: schema.courseCertificateIssue.fileUrl
    })
    .from(schema.courseCertificateIssue)
    .innerJoin(schema.course, eq(schema.courseCertificateIssue.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...conditions))
    .orderBy(desc(schema.courseCertificateIssue.issuedAt), desc(schema.courseCertificateIssue.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow && lastRow.issuedAt ? encodeEnrollmentCursor(lastRow.issuedAt, lastRow.id) : null;

  const items: PluginIssuedCertificate[] = pageRows.map((row) => ({
    id: row.id,
    courseId: row.courseId,
    profileId: row.profileId,
    cycleNumber: Number(row.cycleNumber),
    issuedAt: row.issuedAt,
    expiresAt: row.expiresAt,
    status: row.status,
    verificationUrl: row.fileUrl ?? null
  }));

  return { items, nextCursor };
}

export async function getPluginIssuedCertificateById(
  organizationId: string,
  certificateId: string,
  actorId: string,
  accessScope: PluginCertificateAccessScope
): Promise<PluginIssuedCertificate | null> {
  const conditions = [
    eq(schema.courseCertificateIssue.id, certificateId),
    eq(schema.group.organizationId, organizationId),
    eq(schema.course.isTemplate, false)
  ];

  if (accessScope === 'self') {
    conditions.push(eq(schema.courseCertificateIssue.profileId, actorId));
  } else if (accessScope === 'tutor') {
    conditions.push(
      or(
        eq(schema.courseCertificateIssue.profileId, actorId),
        sql<boolean>`exists (
          select 1 from ${schema.groupmember}
          where ${schema.groupmember.groupId} = ${schema.course.groupId}
            and ${schema.groupmember.profileId} = ${actorId}
            and ${schema.groupmember.roleId} in (${ROLE.ADMIN}, ${ROLE.TUTOR})
        )`
      )!
    );
  }

  const [row] = await db
    .select({
      id: schema.courseCertificateIssue.id,
      courseId: schema.courseCertificateIssue.courseId,
      profileId: schema.courseCertificateIssue.profileId,
      cycleNumber: schema.courseCertificateIssue.cycleNumber,
      issuedAt: schema.courseCertificateIssue.issuedAt,
      expiresAt: schema.courseCertificateIssue.expiresAt,
      status: schema.courseCertificateIssue.status,
      fileUrl: schema.courseCertificateIssue.fileUrl
    })
    .from(schema.courseCertificateIssue)
    .innerJoin(schema.course, eq(schema.courseCertificateIssue.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...conditions))
    .limit(1);

  if (!row) return null;

  return {
    id: row.id,
    courseId: row.courseId,
    profileId: row.profileId,
    cycleNumber: Number(row.cycleNumber),
    issuedAt: row.issuedAt,
    expiresAt: row.expiresAt,
    status: row.status,
    verificationUrl: row.fileUrl ?? null
  };
}

/**
 * Returns basic course organization ownership info (id, groupId, organizationId, type).
 */
export async function getCourseOrgInfo(
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<{
  id: string;
  groupId: string | null;
  organizationId: string | null;
  type: TCourse['type'];
  isPrivate: boolean;
} | null> {
  try {
    const [row] = await dbClient
      .select({
        id: schema.course.id,
        groupId: schema.course.groupId,
        organizationId: schema.group.organizationId,
        type: schema.course.type,
        isPrivate: schema.course.isPrivate
      })
      .from(schema.course)
      .leftJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCourseOrgInfo error:', error);
    throw new Error(`Failed to get course org info: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface GetAddableOrgCoursesOptions {
  orgId: string;
  /** When set, only courses this profile has a group membership in (non-admin team members). */
  memberProfileId?: string;
  /** Leaves out path-only courses (`enrollOnlyInLearningPath`). */
  excludePathOnly?: boolean;
  /** Leaves out courses already linked to this cohort. */
  excludeCohortId?: string;
  /** Leaves out courses with an active (not removed) link to this learning path. */
  excludeLearningPathId?: string;
  /** Matches title or description, with LIKE wildcards escaped. */
  search?: string;
  page: number;
  limit: number;
}

export type TAddableOrgCourse = { id: string; title: string; description: string; type: TCourse['type'] };

/**
 * Pages the ACTIVE org courses a cohort or learning path can still add.
 * Exclusions run in SQL so every page is full and `total` counts only
 * addable courses. Returns the picker fields only, ordered by title then id
 * so pages never shift.
 */
export async function getAddableOrgCourses(
  options: GetAddableOrgCoursesOptions,
  dbClient: DbOrTxClient = db
): Promise<{ items: TAddableOrgCourse[]; total: number }> {
  try {
    const conditions = [eq(schema.group.organizationId, options.orgId), eq(schema.course.status, 'ACTIVE')];

    if (options.memberProfileId) {
      const membership = dbClient
        .select({ id: schema.groupmember.id })
        .from(schema.groupmember)
        .where(
          and(
            eq(schema.groupmember.groupId, schema.course.groupId),
            eq(schema.groupmember.profileId, options.memberProfileId)
          )
        );
      conditions.push(exists(membership));
    }

    if (options.excludePathOnly) {
      conditions.push(eq(schema.course.enrollOnlyInLearningPath, false));
    }

    if (options.excludeCohortId) {
      const cohortLink = dbClient
        .select({ id: schema.cohortCourse.id })
        .from(schema.cohortCourse)
        .where(
          and(
            eq(schema.cohortCourse.cohortId, options.excludeCohortId),
            eq(schema.cohortCourse.courseId, schema.course.id)
          )
        );
      conditions.push(notExists(cohortLink));
    }

    if (options.excludeLearningPathId) {
      const pathLink = dbClient
        .select({ id: schema.learningPathCourse.id })
        .from(schema.learningPathCourse)
        .where(
          and(
            eq(schema.learningPathCourse.learningPathId, options.excludeLearningPathId),
            eq(schema.learningPathCourse.courseId, schema.course.id),
            isNull(schema.learningPathCourse.removedAt)
          )
        );
      conditions.push(notExists(pathLink));
    }

    const search = options.search?.trim();

    if (search) {
      const pattern = toContainsPattern(search);
      conditions.push(or(ilike(schema.course.title, pattern), ilike(schema.course.description, pattern))!);
    }

    const whereClause = and(...conditions);
    const offset = (options.page - 1) * options.limit;

    const [items, [countRow]] = await Promise.all([
      dbClient
        .select({
          id: schema.course.id,
          title: schema.course.title,
          description: schema.course.description,
          type: schema.course.type
        })
        .from(schema.course)
        .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
        .where(whereClause)
        .orderBy(asc(schema.course.title), asc(schema.course.id))
        .limit(options.limit)
        .offset(offset),
      dbClient
        .select({ count: count(schema.course.id) })
        .from(schema.course)
        .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
        .where(whereClause)
    ]);

    return { items, total: Number(countRow?.count ?? 0) };
  } catch (error) {
    console.error('getAddableOrgCourses error:', error);
    throw new Error(`Failed to get addable org courses: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCourseTitlesByIds(courseIds: string[]): Promise<Map<string, string | null>> {
  if (courseIds.length === 0) return new Map();

  try {
    const rows = await db
      .select({ id: schema.course.id, title: schema.course.title })
      .from(schema.course)
      .where(inArray(schema.course.id, courseIds));

    return new Map(rows.map((row) => [row.id, row.title]));
  } catch (error) {
    console.error('getCourseTitlesByIds error:', error);
    throw new Error('Failed to load course titles');
  }
}
