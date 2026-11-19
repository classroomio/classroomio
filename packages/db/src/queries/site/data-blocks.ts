import * as schema from '@db/schema';

import type { TSiteCourseQuery } from '@cio/utils/validation/site';
import { ROLE } from '@cio/utils/constants';
import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TSitePublicCourse = {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  type: string | null;
  cost: number | null;
  currency: string;
  createdAt: string | null;
  displayOrder: number | null;
  lessonCount: number;
};

export type TSitePublicCourseTag = { courseId: string; name: string; slug: string };

export type TSitePickedCourseState = {
  pageId: string;
  blockId: string;
  courseId: string;
  title: string | null;
  isPublic: boolean;
};

export type TSitePublicCourseReviews = {
  courseSlug: string;
  courseTitle: string;
  reviews: Array<{
    id: number;
    hide: boolean;
    name: string;
    avatar_url: string;
    rating: number;
    created_at: number;
    description: string;
  }> | null;
};

const publicCourseColumns = {
  id: schema.course.id,
  slug: sql<string>`${schema.course.slug}`,
  title: schema.course.title,
  description: schema.course.description,
  imageUrl: sql<string | null>`coalesce(nullif(${schema.course.bannerImage}, ''), nullif(${schema.course.logo}, ''))`,
  type: schema.course.type,
  cost: schema.course.cost,
  currency: schema.course.currency,
  createdAt: schema.course.createdAt,
  displayOrder: schema.course.displayOrder,
  lessonCount:
    sql<number>`(select count(*) from ${schema.lesson} where ${schema.lesson.courseId} = ${schema.course.id})`.mapWith(
      Number
    )
};

function publicCourseConditions(orgId: string): SQL[] {
  return [
    eq(schema.group.organizationId, orgId),
    eq(schema.course.status, 'ACTIVE'),
    eq(schema.course.isPublished, true),
    eq(schema.course.isTemplate, false),
    isNotNull(schema.course.slug)
  ];
}

function publicCourseOrder(sort: TSiteCourseQuery['sort']): SQL[] {
  if (sort === 'newest') return [desc(schema.course.createdAt)];
  if (sort === 'title') return [asc(schema.course.title)];
  if (sort === 'price') return [asc(schema.course.cost), desc(schema.course.createdAt)];

  return [sql`${schema.course.displayOrder} asc nulls last`, desc(schema.course.createdAt)];
}

/**
 * Courses a non-picked data block shows: published, active, non-template courses of the org.
 */
export async function listSitePublicCourses(
  orgId: string,
  query: Pick<TSiteCourseQuery, 'source' | 'tag' | 'type' | 'sort' | 'limit'>,
  dbClient: DbOrTxClient = db
): Promise<TSitePublicCourse[]> {
  const conditions = publicCourseConditions(orgId);

  if (query.source === 'featured') conditions.push(isNotNull(schema.course.displayOrder));

  if (query.source === 'type' && query.type) conditions.push(eq(schema.course.type, query.type));

  if (query.source === 'tag' && query.tag) {
    const taggedCourseIds = dbClient
      .select({ courseId: schema.tagAssignment.courseId })
      .from(schema.tagAssignment)
      .innerJoin(schema.tag, eq(schema.tagAssignment.tagId, schema.tag.id))
      .where(and(eq(schema.tag.organizationId, orgId), eq(schema.tag.slug, query.tag)));

    conditions.push(inArray(schema.course.id, taggedCourseIds));
  }

  return dbClient
    .select(publicCourseColumns)
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...conditions))
    .orderBy(...publicCourseOrder(query.sort))
    .limit(query.limit);
}

/**
 * Hand-picked courses of every block on a page, in pick order. Courses that are unpublished or belong to another org are dropped.
 */
export async function listSitePickedPublicCourses(
  pageId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<TSitePublicCourse & { blockId: string }>> {
  return dbClient
    .select({ ...publicCourseColumns, blockId: schema.siteBlockItem.blockId })
    .from(schema.siteBlockItem)
    .innerJoin(schema.course, eq(schema.siteBlockItem.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(eq(schema.siteBlockItem.pageId, pageId), ...publicCourseConditions(orgId)))
    .orderBy(asc(schema.siteBlockItem.blockId), asc(schema.siteBlockItem.position));
}

/**
 * The public courses among `courseIds`, in no particular order. Unpublished courses and courses of another org are dropped.
 */
export async function listSitePublicCoursesByIds(
  orgId: string,
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TSitePublicCourse[]> {
  if (courseIds.length === 0) return [];

  return dbClient
    .select(publicCourseColumns)
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...publicCourseConditions(orgId), inArray(schema.course.id, courseIds)));
}

export async function listSitePublicCoursesBySlugs(
  orgId: string,
  slugs: string[],
  dbClient: DbOrTxClient = db
): Promise<TSitePublicCourse[]> {
  if (slugs.length === 0) return [];

  return dbClient
    .select(publicCourseColumns)
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...publicCourseConditions(orgId), inArray(schema.course.slug, slugs)));
}

export async function listSiteCourseTags(
  orgId: string,
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TSitePublicCourseTag[]> {
  if (courseIds.length === 0) return [];

  return dbClient
    .select({ courseId: schema.tagAssignment.courseId, name: schema.tag.name, slug: schema.tag.slug })
    .from(schema.tagAssignment)
    .innerJoin(schema.tag, eq(schema.tagAssignment.tagId, schema.tag.id))
    .where(and(eq(schema.tag.organizationId, orgId), inArray(schema.tagAssignment.courseId, courseIds)))
    .orderBy(asc(schema.tag.name));
}

/**
 * Review lists stored on the org's public courses; one course when `courseSlug` is set, otherwise the newest courses.
 */
export async function listSitePublicCourseReviews(
  orgId: string,
  courseSlug: string | undefined,
  dbClient: DbOrTxClient = db
): Promise<TSitePublicCourseReviews[]> {
  const conditions = publicCourseConditions(orgId);

  if (courseSlug) conditions.push(eq(schema.course.slug, courseSlug));

  return dbClient
    .select({
      courseSlug: sql<string>`${schema.course.slug}`,
      courseTitle: schema.course.title,
      reviews: sql<TSitePublicCourseReviews['reviews']>`${schema.course.metadata} -> 'reviews'`
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...conditions))
    .orderBy(desc(schema.course.createdAt))
    .limit(courseSlug ? 1 : 50);
}

export async function countSitePublicCourses(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  const [row] = await dbClient
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(...publicCourseConditions(orgId)));

  return row?.total ?? 0;
}

/**
 * The ids among `courseIds` that are non-template courses of the org.
 */
export async function listOrgCourseIdsAmong(
  orgId: string,
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (courseIds.length === 0) return [];

  const rows = await dbClient
    .select({ id: schema.course.id })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        eq(schema.group.organizationId, orgId),
        eq(schema.course.isTemplate, false),
        inArray(schema.course.id, courseIds)
      )
    );

  return rows.map((row) => row.id);
}

/**
 * Every hand-picked course of a site with whether it is still publicly listed, for pre-publish checks.
 */
export async function listSitePickedCourseStates(
  siteId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<TSitePickedCourseState[]> {
  const rows = await dbClient
    .select({
      pageId: schema.siteBlockItem.pageId,
      blockId: schema.siteBlockItem.blockId,
      courseId: schema.siteBlockItem.courseId,
      title: schema.course.title,
      isPublic: sql<boolean>`(${schema.course.id} is not null and ${schema.group.organizationId} = ${orgId} and ${schema.course.status} = 'ACTIVE' and coalesce(${schema.course.isPublished}, false) and not ${schema.course.isTemplate})`
    })
    .from(schema.siteBlockItem)
    .innerJoin(schema.sitePage, eq(schema.siteBlockItem.pageId, schema.sitePage.id))
    .leftJoin(schema.course, eq(schema.siteBlockItem.courseId, schema.course.id))
    .leftJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(eq(schema.sitePage.siteId, siteId), isNotNull(schema.siteBlockItem.courseId)));

  return rows.map((row) => ({ ...row, courseId: row.courseId as string, isPublic: Boolean(row.isPublic) }));
}

export type TSitePublicInstructor = { profileId: string; fullname: string; avatarUrl: string | null };

/**
 * Active admins and tutors of the org with their public profile fields only, oldest members first.
 */
export async function listSitePublicInstructors(
  orgId: string,
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<TSitePublicInstructor[]> {
  const rows = await dbClient
    .select({
      profileId: schema.profile.id,
      fullname: schema.profile.fullname,
      avatarUrl: schema.profile.avatarUrl
    })
    .from(schema.organizationmember)
    .innerJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
    .where(
      and(
        eq(schema.organizationmember.organizationId, orgId),
        eq(schema.organizationmember.status, 'ACTIVE'),
        inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR])
      )
    )
    .orderBy(asc(schema.organizationmember.id))
    .limit(limit);

  return rows;
}

export type TSiteLiveStatCounts = { learners: number; certificates: number };

/**
 * Distinct learners enrolled in the org's courses and valid certificates issued for them.
 */
export async function getSiteLiveStatCounts(orgId: string, dbClient: DbOrTxClient = db): Promise<TSiteLiveStatCounts> {
  const [learnerRow] = await dbClient
    .select({ total: sql<number>`count(distinct ${schema.groupmember.profileId})`.mapWith(Number) })
    .from(schema.groupmember)
    .innerJoin(schema.group, eq(schema.groupmember.groupId, schema.group.id))
    .where(and(eq(schema.group.organizationId, orgId), eq(schema.groupmember.roleId, ROLE.STUDENT)));

  const [certificateRow] = await dbClient
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.courseCertificateIssue)
    .innerJoin(schema.course, eq(schema.courseCertificateIssue.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(eq(schema.group.organizationId, orgId), eq(schema.courseCertificateIssue.status, 'valid')));

  return { learners: learnerRow?.total ?? 0, certificates: certificateRow?.total ?? 0 };
}
