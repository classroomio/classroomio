import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableName,
  ilike,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
  type SQL
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { randomBytes } from 'node:crypto';

import { db, type DbOrTxClient } from '@db/drizzle';
import { getPostgresError } from '@cio/utils/errors';
import { ROLE } from '@cio/utils/constants';
import type {
  TLearningPathListCompletionFilter,
  TLearningPathListEnrollmentFilter,
  TLearningPathListSortBy,
  TLearningPathListSortOrder,
  TLearningPathListStatusFilter
} from '@cio/utils/validation/learning-path';

import * as schema from '../../schema';
import type { TLearningPath, TNewLearningPath } from '../../types';
import { toContainsPattern } from '@db/utils/like-pattern';
import {
  getPathPreviewCourses,
  pathCourseInScopeSql,
  type TPathCourseScope,
  type TPathPreviewCourse
} from './learning-path-course';

export interface TLearningPathWithCounts extends TLearningPath {
  courseCount: number;
  previewCourses: TPathPreviewCourse[];
  memberCount: number;
  completionsCount: number;
  completionRate: number;
}

export type TCreateLearningPathInput = Omit<TNewLearningPath, 'id' | 'publicId' | 'slug' | 'createdAt' | 'updatedAt'>;

const PUBLIC_ID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * Generates an 8-character mixed-case alphanumeric public identifier ([0-9A-Za-z])
 * conforming to the Learning Paths PRD requirement for publicId in dashboard and LMS URLs.
 */
export function generatePublicId(length = 8): string {
  const bytes = randomBytes(length);
  let result = '';

  for (let i = 0; i < length; i++) {
    result += PUBLIC_ID_CHARS[bytes[i] % PUBLIC_ID_CHARS.length];
  }

  return result;
}

/**
 * Renders a column as `"table"."column"`. Drizzle drops the table prefix in
 * single-table selects, so a bare `${schema.learningPath.id}` inside a
 * correlated subquery binds to the inner table and the correlation silently
 * becomes a self-comparison (every count reads 0).
 */
function qualified(column: AnyPgColumn) {
  return sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;
}

/**
 * Builds the SQL condition matching learning paths where a given tutor is assigned as an active tutor.
 */
export function buildTutorLearningPathCondition(tutorProfileId: string) {
  return sql`EXISTS (
    SELECT 1 FROM ${schema.learningPathMember}
    WHERE ${qualified(schema.learningPathMember.learningPathId)} = ${qualified(schema.learningPath.id)}
      AND ${qualified(schema.learningPathMember.profileId)} = ${tutorProfileId}
      AND ${qualified(schema.learningPathMember.roleId)} = ${ROLE.TUTOR}
      AND ${qualified(schema.learningPathMember.removedAt)} IS NULL
  )`;
}

/**
 * Counts total learning paths in an organization.
 * Optionally filters to paths assigned to a tutor and/or matching a search term.
 * Status, enrollment and completion narrow the same rows the list query returns
 * so pagination totals stay in sync.
 */
export async function countLearningPathsByOrg(
  orgId: string,
  options?: TLearningPathListFilterOptions,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    const whereConditions = buildLearningPathListConditions(orgId, options ?? {});

    const [countRow] = await dbClient
      .select({ count: count(schema.learningPath.id) })
      .from(schema.learningPath)
      .where(and(...whereConditions));

    return Number(countRow?.count ?? 0);
  } catch (error) {
    console.error('countLearningPathsByOrg error:', error);
    throw new Error(
      `Failed to count learning paths by organization: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TListLearningPathsOptions extends TLearningPathListFilterOptions {
  page?: number;
  limit?: number;
  sort?: TLearningPathListSortBy;
  order?: TLearningPathListSortOrder;
}

export interface TPaginatedLearningPaths {
  data: TLearningPathWithCounts[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Course count for the outer `learning_path` row: the courses learners see
 * (the default, the same ones `getCourseIdsInPath` returns), or every linked
 * course, unpublished ones included, on admin listings.
 */
export function pathCourseCountSql(scope: TPathCourseScope = 'visible') {
  return sql<number>`(
    SELECT COUNT(*)::int
    FROM ${schema.learningPathCourse}
    JOIN ${schema.course} ON ${qualified(schema.course.id)} = ${qualified(schema.learningPathCourse.courseId)}
    WHERE ${qualified(schema.learningPathCourse.learningPathId)} = ${qualified(schema.learningPath.id)}
      AND ${pathCourseInScopeSql(scope)}
  )`;
}

/**
 * STUDENT-only active-member count. The path creator joins as TUTOR, so
 * counting every role would give every path at least one member and break the
 * "none" bucket, the empty-path label, and draft detection.
 */
export function pathStudentCountSql() {
  return sql<number>`(
    SELECT COUNT(*)::int
    FROM ${schema.learningPathMember}
    WHERE ${qualified(schema.learningPathMember.learningPathId)} = ${qualified(schema.learningPath.id)}
      AND ${qualified(schema.learningPathMember.removedAt)} IS NULL
      AND ${qualified(schema.learningPathMember.roleId)} = ${ROLE.STUDENT}
  )`;
}

/**
 * STUDENT-only completed-member count.
 */
export function pathCompletedStudentCountSql() {
  return sql<number>`(
    SELECT COUNT(*)::int
    FROM ${schema.learningPathMember}
    WHERE ${qualified(schema.learningPathMember.learningPathId)} = ${qualified(schema.learningPath.id)}
      AND ${qualified(schema.learningPathMember.status)} = 'COMPLETED'
      AND ${qualified(schema.learningPathMember.removedAt)} IS NULL
      AND ${qualified(schema.learningPathMember.roleId)} = ${ROLE.STUDENT}
  )`;
}

/**
 * Integer STUDENT completion rate (0 when there are no students), computed
 * exactly in numeric. It is both what the list displays and what the
 * completion filter buckets, so the two can never disagree.
 */
function pathCompletionRateSql() {
  const members = pathStudentCountSql();
  const completed = pathCompletedStudentCountSql();

  return sql<number>`(CASE WHEN (${members}) = 0 THEN 0 ELSE ROUND((${completed}) * 100.0 / (${members})) END)::int`;
}

/**
 * Builds the enrollment-bucket condition for path listing.
 * `none` = no STUDENT members (tutor-only counts as none), `1-49`, `50+`.
 */
export function buildPathListEnrollmentCondition(enrollment: TLearningPathListEnrollmentFilter) {
  const memberCount = pathStudentCountSql();

  if (enrollment === 'none') {
    return sql`(${memberCount}) = 0`;
  }

  if (enrollment === '1-49') {
    return sql`(${memberCount}) >= 1 AND (${memberCount}) <= 49`;
  }

  return sql`(${memberCount}) >= 50`;
}

/**
 * Builds the completion-rate condition with integer thresholds matching the
 * dashboard: low < 25, medium 25-75, high > 75. Empty paths rate 0 (low).
 */
export function buildPathListCompletionCondition(completion: TLearningPathListCompletionFilter) {
  const rate = pathCompletionRateSql();

  if (completion === 'low') {
    return sql`(${rate}) < 25`;
  }

  if (completion === 'medium') {
    return sql`(${rate}) >= 25 AND (${rate}) <= 75`;
  }

  return sql`(${rate}) > 75`;
}

export interface TLearningPathListFilterOptions {
  tutorProfileId?: string;
  search?: string;
  status?: TLearningPathListStatusFilter;
  enrollment?: TLearningPathListEnrollmentFilter;
  completion?: TLearningPathListCompletionFilter;
}

/**
 * One condition builder for list + count so pagination totals stay in sync.
 */
export function buildLearningPathListConditions(orgId: string, opts: TLearningPathListFilterOptions = {}) {
  const whereConditions = [eq(schema.learningPath.organizationId, orgId), eq(schema.learningPath.status, 'ACTIVE')];

  if (opts.tutorProfileId) {
    whereConditions.push(buildTutorLearningPathCondition(opts.tutorProfileId));
  }

  const search = opts.search?.trim();
  if (search) {
    const pattern = toContainsPattern(search);
    whereConditions.push(
      or(ilike(schema.learningPath.name, pattern), ilike(schema.learningPath.description, pattern))!
    );
  }

  if (opts.status === 'published') {
    whereConditions.push(eq(schema.learningPath.isPublished, true));
  }

  if (opts.status === 'unpublished') {
    whereConditions.push(eq(schema.learningPath.isPublished, false));
  }

  if (opts.status === 'private') {
    whereConditions.push(eq(schema.learningPath.isPrivate, true));
  }

  if (opts.enrollment) {
    whereConditions.push(buildPathListEnrollmentCondition(opts.enrollment));
  }

  if (opts.completion) {
    whereConditions.push(buildPathListCompletionCondition(opts.completion));
  }

  return whereConditions;
}

/**
 * Stable ORDER BY: [primary, desc(createdAt), desc(id)] so pages never shift.
 * Sorting by courses counts every linked course, as the admin listing shows.
 */
export function buildPathListOrderBy(sort?: TLearningPathListSortBy, order?: TLearningPathListSortOrder) {
  const courseCountOrderExpr = pathCourseCountSql('linked');
  const tiebreakers = [desc(schema.learningPath.createdAt), desc(schema.learningPath.id)];

  if (sort === 'last_updated_at') {
    const lastUpdated = sql`COALESCE(${schema.learningPath.updatedAt}, ${schema.learningPath.createdAt})`;
    const primary = order === 'asc' ? asc(lastUpdated) : desc(lastUpdated);

    return [primary, ...tiebreakers];
  }

  if (sort === 'published') {
    const primary = order === 'asc' ? asc(schema.learningPath.isPublished) : desc(schema.learningPath.isPublished);

    return [primary, ...tiebreakers];
  }

  if (sort === 'courses') {
    const primary = order === 'asc' ? asc(courseCountOrderExpr) : desc(courseCountOrderExpr);

    return [primary, ...tiebreakers];
  }

  const primary = order === 'asc' ? asc(schema.learningPath.createdAt) : desc(schema.learningPath.createdAt);

  return [primary, desc(schema.learningPath.id)];
}

/**
 * Lists learning paths for an organization with course, member, and completion counts, for its
 * admins and tutors: course counts and cover previews include unpublished courses.
 * Optionally filters to paths assigned to a tutor and/or matching a search term.
 * Status, enrollment and completion narrow server-side so pages stay stable;
 * sorting follows the `sort`/`order` params. Paginates with limit/offset when
 * a limit is provided; otherwise returns all rows.
 */
export async function listLearningPaths(
  organizationId: string,
  options?: TListLearningPathsOptions,
  dbClient: DbOrTxClient = db
): Promise<TPaginatedLearningPaths> {
  try {
    const courseCountSql = pathCourseCountSql('linked').as('courseCount');
    const memberCountSql = pathStudentCountSql().as('memberCount');
    const completionsCountSql = pathCompletedStudentCountSql().as('completionsCount');
    const completionRateSql = pathCompletionRateSql().as('completionRate');

    const whereConditions = buildLearningPathListConditions(organizationId, {
      tutorProfileId: options?.tutorProfileId,
      search: options?.search,
      status: options?.status,
      enrollment: options?.enrollment,
      completion: options?.completion
    });

    const page = options?.page && options.page > 0 ? Math.floor(options.page) : 1;
    const limit = options?.limit && options.limit > 0 ? Math.floor(options.limit) : undefined;

    const [total, rows] = await Promise.all([
      countLearningPathsByOrg(
        organizationId,
        {
          tutorProfileId: options?.tutorProfileId,
          search: options?.search,
          status: options?.status,
          enrollment: options?.enrollment,
          completion: options?.completion
        },
        dbClient
      ),
      (async () => {
        const baseQuery = dbClient
          .select({
            learningPath: schema.learningPath,
            courseCount: courseCountSql,
            memberCount: memberCountSql,
            completionsCount: completionsCountSql,
            completionRate: completionRateSql
          })
          .from(schema.learningPath)
          .where(and(...whereConditions))
          .orderBy(...buildPathListOrderBy(options?.sort, options?.order));

        if (limit !== undefined) {
          return baseQuery.limit(limit).offset((page - 1) * limit);
        }

        return baseQuery;
      })()
    ]);

    const previewCoursesByPath = await getPathPreviewCourses(
      rows.map((row) => row.learningPath.id),
      dbClient,
      'linked'
    );

    const data = rows.map((row) => {
      const memberCount = Number(row.memberCount || 0);
      const completionsCount = Number(row.completionsCount || 0);
      // From SQL, not recomputed here: float rounding can differ by 1 and
      // would disagree with the completion filter.
      const completionRate = Number(row.completionRate || 0);

      return {
        ...row.learningPath,
        courseCount: Number(row.courseCount || 0),
        previewCourses: previewCoursesByPath.get(row.learningPath.id) ?? [],
        memberCount,
        completionsCount,
        completionRate
      };
    });

    const effectiveLimit = limit ?? total;

    return {
      data,
      pagination: {
        page,
        limit: effectiveLimit,
        total,
        totalPages: effectiveLimit > 0 ? Math.ceil(total / effectiveLimit) : 0
      }
    };
  } catch (error) {
    console.error('listLearningPaths error:', error);
    throw new Error(
      `Failed to list learning paths for org "${organizationId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Public catalog row: only the fields an org-site visitor may see.
 * Post-enrollment content (welcome messages, certificate email copy) and
 * team internals (member counts, completion rates) are excluded here; the
 * public detail endpoint serves the full landing payload per path.
 */
export interface TPublicLearningPathListItem {
  id: string;
  publicId: string;
  slug: string | null;
  name: string;
  description: string;
  coverImage: string | null;
  cost: number;
  currency: string;
  selfEnrollment: boolean;
  landingPage: TLearningPath['landingPage'];
  displayOrder: number | null;
  courseCount: number;
  previewCourses: TPathPreviewCourse[];
}

/** Paths anyone may discover in an organization: published, ACTIVE and not private. */
function publicLearningPathConditions(organizationId: string): SQL[] {
  return [
    eq(schema.learningPath.organizationId, organizationId),
    eq(schema.learningPath.status, 'ACTIVE'),
    eq(schema.learningPath.isPublished, true),
    eq(schema.learningPath.isPrivate, false)
  ];
}

/** Counts the organization's published, ACTIVE, non-private learning paths. */
export async function countPublicLearningPaths(organizationId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [countRow] = await dbClient
      .select({ total: count() })
      .from(schema.learningPath)
      .where(and(...publicLearningPathConditions(organizationId)));

    return Number(countRow?.total ?? 0);
  } catch (error) {
    console.error('countPublicLearningPaths error:', error);
    throw new Error(
      `Failed to count public learning paths for org "${organizationId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TPublicLearningPathsOptions {
  page?: number;
  limit?: number;
  search?: string;
  /** Leaves out every path this profile is a member of, finished or not. Removed memberships do not count. */
  excludeMemberProfileId?: string;
}

/**
 * Lists published learning paths for an organization's public catalog.
 * Unauthenticated-safe: published, ACTIVE and not private, with a public projection.
 * Paginates with limit/offset when a limit is provided.
 */
export async function listPublicLearningPaths(
  organizationId: string,
  options?: TPublicLearningPathsOptions,
  dbClient: DbOrTxClient = db
): Promise<{ data: TPublicLearningPathListItem[]; pagination: TPaginatedLearningPaths['pagination'] }> {
  try {
    const courseCountSql = pathCourseCountSql('discoverable').as('courseCount');

    const whereConditions = publicLearningPathConditions(organizationId);

    const search = options?.search?.trim();
    if (search) {
      const pattern = toContainsPattern(search);
      whereConditions.push(
        or(ilike(schema.learningPath.name, pattern), ilike(schema.learningPath.description, pattern))!
      );
    }

    if (options?.excludeMemberProfileId) {
      whereConditions.push(sql`NOT EXISTS (
        SELECT 1 FROM ${schema.learningPathMember} lpm
        WHERE lpm.learning_path_id = ${schema.learningPath.id}
          AND lpm.profile_id = ${options.excludeMemberProfileId}
          AND lpm.removed_at IS NULL
      )`);
    }

    const page = options?.page && options.page > 0 ? Math.floor(options.page) : 1;
    const limit = options?.limit && options.limit > 0 ? Math.floor(options.limit) : undefined;

    const [totalRows, rows] = await Promise.all([
      dbClient
        .select({ total: count() })
        .from(schema.learningPath)
        .where(and(...whereConditions)),
      (async () => {
        const baseQuery = dbClient
          .select({
            id: schema.learningPath.id,
            publicId: schema.learningPath.publicId,
            slug: schema.learningPath.slug,
            name: schema.learningPath.name,
            description: schema.learningPath.description,
            coverImage: schema.learningPath.coverImage,
            cost: schema.learningPath.cost,
            currency: schema.learningPath.currency,
            selfEnrollment: schema.learningPath.selfEnrollment,
            landingPage: schema.learningPath.landingPage,
            displayOrder: schema.learningPath.displayOrder,
            createdAt: schema.learningPath.createdAt,
            courseCount: courseCountSql
          })
          .from(schema.learningPath)
          .where(and(...whereConditions))
          .orderBy(
            asc(schema.learningPath.displayOrder),
            desc(schema.learningPath.createdAt),
            asc(schema.learningPath.id)
          );

        if (limit !== undefined) {
          return baseQuery.limit(limit).offset((page - 1) * limit);
        }

        return baseQuery;
      })()
    ]);

    const total = Number(totalRows[0]?.total ?? 0);
    const previewCoursesByPath = await getPathPreviewCourses(
      rows.map((row) => row.id),
      dbClient,
      'discoverable'
    );
    const data = rows.map((row) => ({
      ...row,
      courseCount: Number(row.courseCount || 0),
      previewCourses: previewCoursesByPath.get(row.id) ?? []
    }));
    const effectiveLimit = limit ?? total;

    return {
      data,
      pagination: {
        page,
        limit: effectiveLimit,
        total,
        totalPages: effectiveLimit > 0 ? Math.ceil(total / effectiveLimit) : 0
      }
    };
  } catch (error) {
    console.error('listPublicLearningPaths error:', error);
    throw new Error(
      `Failed to list public learning paths for org "${organizationId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Creates a new learning path with unique publicId and no slug.
 * The public slug is minted later at landing/go-live time.
 */
export async function createLearningPath(
  data: TCreateLearningPathInput,
  dbClient: DbOrTxClient = db
): Promise<TLearningPath> {
  const MAX_CREATE_ATTEMPTS = 5;

  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt++) {
    try {
      let publicId = '';
      let isUnique = false;
      let attempts = 0;

      while (!isUnique && attempts < 5) {
        attempts++;
        const candidate = generatePublicId(8);
        const [existing] = await dbClient
          .select({ id: schema.learningPath.id })
          .from(schema.learningPath)
          .where(eq(schema.learningPath.publicId, candidate))
          .limit(1);

        if (!existing) {
          publicId = candidate;
          isUnique = true;
        }
      }

      if (!publicId) {
        throw new Error('Failed to generate a unique publicId for learning path');
      }

      const payload: TNewLearningPath = {
        ...data,
        publicId,
        slug: null,
        isPublished: data.isPublished ?? false
      };

      const [created] = await dbClient.insert(schema.learningPath).values(payload).returning();
      if (!created) {
        throw new Error('Failed to create learning path');
      }

      return created;
    } catch (error) {
      // Retry creation after publicId unique-constraint collisions
      const postgresError = getPostgresError(error);
      const isRetryableUniqueViolation =
        postgresError?.code === '23505' && postgresError.constraint === 'learning_path_public_id_unique';

      if (isRetryableUniqueViolation && attempt + 1 < MAX_CREATE_ATTEMPTS) {
        continue;
      }

      console.error('createLearningPath error:', error);
      throw new Error(`Failed to create learning path: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  console.error('createLearningPath error:', new Error('Exhausted slug/publicId retries'));
  throw new Error('Failed to create learning path: exhausted slug/publicId retries');
}

/**
 * Fetches a learning path by UUID PK.
 */
export async function getLearningPathById(id: string, dbClient: DbOrTxClient = db): Promise<TLearningPath | null> {
  try {
    const [path] = await dbClient
      .select()
      .from(schema.learningPath)
      .where(and(eq(schema.learningPath.id, id), eq(schema.learningPath.status, 'ACTIVE')))
      .limit(1);

    return path || null;
  } catch (error) {
    console.error('getLearningPathById error:', error);
    throw new Error(`Failed to get learning path "${id}": ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Fetches a learning path by id whatever its status, deleted paths included. Only for lookups that must outlive
 * deletion, such as verifying an already issued certificate.
 */
export async function getLearningPathByIdIncludingDeleted(
  id: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPath | null> {
  try {
    const [path] = await dbClient.select().from(schema.learningPath).where(eq(schema.learningPath.id, id)).limit(1);

    return path || null;
  } catch (error) {
    console.error('getLearningPathByIdIncludingDeleted error:', error);
    throw new Error(`Failed to get learning path "${id}": ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Fetches a learning path by 8-character publicId (for dashboard/LMS URLs).
 */
export async function getLearningPathByPublicId(
  publicId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPath | null> {
  try {
    const [path] = await dbClient
      .select()
      .from(schema.learningPath)
      .where(and(eq(schema.learningPath.publicId, publicId), eq(schema.learningPath.status, 'ACTIVE')))
      .limit(1);

    return path || null;
  } catch (error) {
    console.error('getLearningPathByPublicId error:', error);
    throw new Error(
      `Failed to get learning path by publicId "${publicId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Fetches a learning path by organizationId and slug (for public org-site URLs).
 */
export async function getLearningPathBySlug(
  organizationId: string,
  slug: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPath | null> {
  try {
    const [path] = await dbClient
      .select()
      .from(schema.learningPath)
      .where(
        and(
          eq(schema.learningPath.organizationId, organizationId),
          eq(schema.learningPath.slug, slug),
          eq(schema.learningPath.status, 'ACTIVE')
        )
      )
      .limit(1);

    return path || null;
  } catch (error) {
    console.error('getLearningPathBySlug error:', error);
    throw new Error(
      `Failed to get learning path by slug "${slug}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Updates a learning path by UUID PK.
 */
export async function updateLearningPath(
  id: string,
  data: Partial<TNewLearningPath>,
  dbClient: DbOrTxClient = db
): Promise<TLearningPath | null> {
  try {
    const nowIso = new Date().toISOString();
    const [updated] = await dbClient
      .update(schema.learningPath)
      .set({
        ...data,
        updatedAt: nowIso
      })
      .where(eq(schema.learningPath.id, id))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('updateLearningPath error:', error);

    if (getPostgresError(error)?.code === '23505') {
      throw error;
    }

    throw new Error(
      `Failed to update learning path "${id}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns the id, name and enrollment settings for learning paths in an organization.
 * Used to validate audience-import path assignments and to label invite emails.
 */
export async function getOrgLearningPathsByIds(
  orgId: string,
  pathIds: string[],
  dbClient: DbOrTxClient = db
): Promise<
  Array<Pick<TLearningPath, 'id' | 'name' | 'sequentialUnlock' | 'welcomeEmailMessage' | 'organizationId' | 'publicId'>>
> {
  if (pathIds.length === 0) {
    return [];
  }

  try {
    const rows = await dbClient
      .select({
        id: schema.learningPath.id,
        name: schema.learningPath.name,
        sequentialUnlock: schema.learningPath.sequentialUnlock,
        welcomeEmailMessage: schema.learningPath.welcomeEmailMessage,
        organizationId: schema.learningPath.organizationId,
        publicId: schema.learningPath.publicId
      })
      .from(schema.learningPath)
      .where(
        and(
          eq(schema.learningPath.organizationId, orgId),
          inArray(schema.learningPath.id, pathIds),
          eq(schema.learningPath.status, 'ACTIVE')
        )
      );

    return rows;
  } catch (error) {
    console.error('getOrgLearningPathsByIds error:', error);
    throw new Error(
      `Failed to get learning paths by organization: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TSearchLearningPath {
  id: string;
  publicId: string;
  name: string;
  description: string | null;
  status: string;
  updatedAt: string | null;
}

/**
 * Searches an organization's learning paths by name or description.
 * Powers the team command palette; includes unpublished paths since the
 * callers are team members managing the catalog.
 */
export async function searchOrgLearningPaths(
  orgId: string,
  search: string,
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<TSearchLearningPath[]> {
  try {
    const searchValue = toContainsPattern(search.trim());

    return await dbClient
      .select({
        id: schema.learningPath.id,
        publicId: schema.learningPath.publicId,
        name: schema.learningPath.name,
        description: schema.learningPath.description,
        status: schema.learningPath.status,
        updatedAt: schema.learningPath.updatedAt
      })
      .from(schema.learningPath)
      .where(
        and(
          eq(schema.learningPath.organizationId, orgId),
          eq(schema.learningPath.status, 'ACTIVE'),
          or(ilike(schema.learningPath.name, searchValue), ilike(schema.learningPath.description, searchValue))
        )
      )
      .orderBy(desc(schema.learningPath.updatedAt))
      .limit(limit);
  } catch (error) {
    console.error('searchOrgLearningPaths error:', error);
    throw new Error(`Failed to search org learning paths: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Searches the published learning paths a learner is enrolled in.
 * Powers the LMS palette; never surfaces paths the learner has not joined.
 */
export async function searchLmsLearningPaths(
  orgId: string,
  profileId: string,
  search: string,
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<TSearchLearningPath[]> {
  try {
    const searchValue = toContainsPattern(search.trim());

    return await dbClient
      .select({
        id: schema.learningPath.id,
        publicId: schema.learningPath.publicId,
        name: schema.learningPath.name,
        description: schema.learningPath.description,
        status: schema.learningPath.status,
        updatedAt: schema.learningPath.updatedAt
      })
      .from(schema.learningPathMember)
      .innerJoin(schema.learningPath, eq(schema.learningPathMember.learningPathId, schema.learningPath.id))
      .where(
        and(
          eq(schema.learningPathMember.profileId, profileId),
          isNull(schema.learningPathMember.removedAt),
          eq(schema.learningPathMember.roleId, ROLE.STUDENT),
          eq(schema.learningPath.organizationId, orgId),
          eq(schema.learningPath.status, 'ACTIVE'),
          eq(schema.learningPath.isPublished, true),
          or(ilike(schema.learningPath.name, searchValue), ilike(schema.learningPath.description, searchValue))
        )
      )
      .orderBy(desc(schema.learningPath.updatedAt))
      .limit(limit);
  } catch (error) {
    console.error('searchLmsLearningPaths error:', error);
    throw new Error(`Failed to search LMS learning paths: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Returns the organization ID for a learning path.
 */
export async function getLearningPathOrgId(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  try {
    const [row] = await dbClient
      .select({ organizationId: schema.learningPath.organizationId })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.id, learningPathId))
      .limit(1);

    return row?.organizationId ?? null;
  } catch (error) {
    console.error('getLearningPathOrgId error:', error);
    throw new Error(
      `Failed to get organization ID for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Locks a learning path row for update and returns it.
 * Used to prevent concurrent state changes during invite acceptance.
 */
export async function lockLearningPathStatusForAccept(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<{ id: string; isPublished: boolean; status: string } | null> {
  try {
    const [row] = await dbClient
      .select({
        id: schema.learningPath.id,
        isPublished: schema.learningPath.isPublished,
        status: schema.learningPath.status
      })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.id, learningPathId))
      .for('update')
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('lockLearningPathStatusForAccept error:', error);
    throw new Error(
      `Failed to lock learning path for accept: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Locks a learning path row for update and returns its privacy and publish flags, so
 * settings guards and the publish transition read the state committed by any concurrent update.
 */
export async function lockLearningPathStateForUpdate(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<{ isPrivate: boolean; isPublished: boolean } | null> {
  try {
    const [row] = await dbClient
      .select({ isPrivate: schema.learningPath.isPrivate, isPublished: schema.learningPath.isPublished })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.id, learningPathId))
      .for('update')
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('lockLearningPathStateForUpdate error:', error);
    throw new Error(
      `Failed to lock learning path for update: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Reads whether a learning path is published under a shared row lock, held until the transaction
 * ends. A publish or unpublish (which locks the row for update) waits for the holder, and the holder
 * waits for one already in progress.
 */
export async function lockLearningPathPublicationForShare(
  learningPathId: string,
  dbClient: DbOrTxClient
): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ isPublished: schema.learningPath.isPublished })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.id, learningPathId))
      .for('share')
      .limit(1);

    return row?.isPublished ?? false;
  } catch (error) {
    console.error('lockLearningPathPublicationForShare error:', error);
    throw new Error(
      `Failed to lock learning path publication: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Deletes a learning path by UUID PK.
 * Cascades to learning_path_course and learning_path_member.
 * DOES NOT touch course, groupmember, or student progress rows.
 */
export async function deleteLearningPath(id: string, dbClient: DbOrTxClient = db): Promise<TLearningPath | null> {
  try {
    // Deletion is soft: the row stays with status DELETED so
    // public reads (filtered to ACTIVE) hide it while history is preserved.
    // Tombstone the slug to free the clean slug for reuse while preserving
    // the original value for restore if need be (`original.split('__deleted_')[0]`).
    const [existing] = await dbClient
      .select({ slug: schema.learningPath.slug })
      .from(schema.learningPath)
      .where(eq(schema.learningPath.id, id));

    const tombstoneSlug = existing?.slug ? `${existing.slug}__deleted_${Date.now()}` : null;

    const [deleted] = await dbClient
      .update(schema.learningPath)
      .set({ status: 'DELETED', slug: tombstoneSlug, updatedAt: new Date().toISOString() })
      .where(eq(schema.learningPath.id, id))
      .returning();

    return deleted || null;
  } catch (error) {
    console.error('deleteLearningPath error:', error);
    throw new Error(
      `Failed to delete learning path "${id}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TLearningPathOrderCandidate {
  id: string;
  isPublished: boolean;
  isPrivate: boolean;
  status: string;
}

/**
 * Serializes display-order writes for one organization until the transaction ends.
 * @param organizationId Organization whose learning path order is being written
 * @param tx Transaction client the lock is held by
 */
export async function lockOrgLearningPathOrder(organizationId: string, tx: DbOrTxClient) {
  try {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`org_learning_path_order:${organizationId}`}))`);
  } catch (error) {
    console.error('lockOrgLearningPathOrder error:', error);
    throw new Error('Failed to lock learning path order');
  }
}

/**
 * Lists the organization's learning paths among the given ids, with the fields that decide whether each can be featured.
 * Ids from another organization are not returned.
 */
export async function getOrgLearningPathOrderCandidates(
  organizationId: string,
  pathIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TLearningPathOrderCandidate[]> {
  if (pathIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.learningPath.id,
        isPublished: schema.learningPath.isPublished,
        isPrivate: schema.learningPath.isPrivate,
        status: schema.learningPath.status
      })
      .from(schema.learningPath)
      .where(and(eq(schema.learningPath.organizationId, organizationId), inArray(schema.learningPath.id, pathIds)));
  } catch (error) {
    console.error('getOrgLearningPathOrderCandidates error:', error);
    throw new Error('Failed to fetch learning paths for ordering');
  }
}

/**
 * Sets the display position of the given learning paths and clears it on every other path of the organization.
 * @param organizationId Organization the paths belong to
 * @param orders Path ids with their new positions; an empty list clears every position
 */
export async function setOrgLearningPathDisplayOrder(
  organizationId: string,
  orders: { id: string; order: number }[],
  dbClient: DbOrTxClient = db
) {
  try {
    const orderedIds = orders.map(({ id }) => id);

    for (const { id, order } of orders) {
      await dbClient
        .update(schema.learningPath)
        .set({ displayOrder: order })
        .where(and(eq(schema.learningPath.id, id), eq(schema.learningPath.organizationId, organizationId)));
    }

    const unorderedConditions = [
      eq(schema.learningPath.organizationId, organizationId),
      isNotNull(schema.learningPath.displayOrder)
    ];
    if (orderedIds.length > 0) {
      unorderedConditions.push(notInArray(schema.learningPath.id, orderedIds));
    }

    await dbClient
      .update(schema.learningPath)
      .set({ displayOrder: null })
      .where(and(...unorderedConditions));
  } catch (error) {
    console.error('setOrgLearningPathDisplayOrder error:', error);
    throw new Error('Failed to set learning path display order');
  }
}
