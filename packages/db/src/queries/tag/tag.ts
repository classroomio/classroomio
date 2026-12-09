import type { TNewTag, TNewTagGroup, TTag, TTagAssignment, TTagGroup } from '@db/types';
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  ne,
  notExists,
  or,
  sql
} from 'drizzle-orm';

import * as schema from '@db/schema';
import { db, type DbOrTxClient } from '@db/drizzle';
import { slugifyTagValue } from '@cio/utils/validation/tag';

export { slugifyTagValue };

export interface TTagWithCourseCount extends TTag {
  courseCount: number;
  /** Learning paths tagged with it; public counts leave out unpublished and private paths. */
  pathCount: number;
}

export interface TTagGroupWithTags extends TTagGroup {
  tags: TTagWithCourseCount[];
}

export interface TCourseTagPreview {
  id: string;
  name: string;
  slug: string;
  color: string;
}

export type TSearchOrgTag =
  | {
      kind: 'group';
      id: string;
      name: string;
      slug: string;
      description: string | null;
      color: null;
      groupName: null;
    }
  | {
      kind: 'tag';
      id: string;
      name: string;
      slug: string;
      description: string | null;
      color: string;
      groupName: string;
    };

interface GetTagGroupsWithTagsOptions {
  onlyPublishedCourses?: boolean;
}

async function ensureUniqueSlug(baseSlug: string, exists: (slug: string) => Promise<boolean>): Promise<string> {
  let suffix = 0;
  let candidate = baseSlug;

  while (await exists(candidate)) {
    suffix += 1;
    candidate = `${baseSlug}-${suffix}`;
  }

  return candidate;
}

export async function generateUniqueTagGroupSlug(
  orgId: string,
  name: string,
  dbClient: DbOrTxClient = db
): Promise<string> {
  try {
    const baseSlug = slugifyTagValue(name);

    return ensureUniqueSlug(baseSlug, async (slug) => {
      const existing = await findTagGroupBySlug(orgId, slug, dbClient);
      return Boolean(existing);
    });
  } catch (error) {
    console.error('generateUniqueTagGroupSlug error:', error);
    throw new Error('Failed to generate unique tag group slug');
  }
}

export async function generateUniqueTagSlug(orgId: string, name: string, dbClient: DbOrTxClient = db): Promise<string> {
  try {
    const baseSlug = slugifyTagValue(name);

    return ensureUniqueSlug(baseSlug, async (slug) => {
      const existing = await findTagBySlug(orgId, slug, dbClient);
      return Boolean(existing);
    });
  } catch (error) {
    console.error('generateUniqueTagSlug error:', error);
    throw new Error('Failed to generate unique tag slug');
  }
}

export async function findTagGroupBySlug(
  orgId: string,
  slug: string,
  dbClient: DbOrTxClient = db
): Promise<TTagGroup | null> {
  try {
    const [result] = await dbClient
      .select()
      .from(schema.tagGroup)
      .where(and(eq(schema.tagGroup.organizationId, orgId), eq(schema.tagGroup.slug, slug)))
      .limit(1);

    return result ?? null;
  } catch (error) {
    console.error('findTagGroupBySlug error:', error);
    throw new Error('Failed to find tag group by slug');
  }
}

export async function findTagBySlug(orgId: string, slug: string, dbClient: DbOrTxClient = db): Promise<TTag | null> {
  try {
    const [result] = await dbClient
      .select()
      .from(schema.tag)
      .where(and(eq(schema.tag.organizationId, orgId), eq(schema.tag.slug, slug)))
      .limit(1);

    return result ?? null;
  } catch (error) {
    console.error('findTagBySlug error:', error);
    throw new Error('Failed to find tag by slug');
  }
}

export async function findTagGroupByName(
  orgId: string,
  name: string,
  dbClient: DbOrTxClient = db,
  excludeId?: string
): Promise<TTagGroup | null> {
  try {
    const [result] = await dbClient
      .select()
      .from(schema.tagGroup)
      .where(
        and(
          eq(schema.tagGroup.organizationId, orgId),
          sql`lower(${schema.tagGroup.name}) = lower(${name.trim()})`,
          excludeId ? ne(schema.tagGroup.id, excludeId) : undefined
        )
      )
      .limit(1);

    return result ?? null;
  } catch (error) {
    console.error('findTagGroupByName error:', error);
    throw new Error('Failed to find tag group by name');
  }
}

export async function findTagByName(
  orgId: string,
  name: string,
  dbClient: DbOrTxClient = db,
  excludeId?: string
): Promise<TTag | null> {
  try {
    const [result] = await dbClient
      .select()
      .from(schema.tag)
      .where(
        and(
          eq(schema.tag.organizationId, orgId),
          sql`lower(${schema.tag.name}) = lower(${name.trim()})`,
          excludeId ? ne(schema.tag.id, excludeId) : undefined
        )
      )
      .limit(1);

    return result ?? null;
  } catch (error) {
    console.error('findTagByName error:', error);
    throw new Error('Failed to find tag by name');
  }
}

// Serializes tag and tag group creates and renames within an organization until the transaction ends.
export async function lockOrganizationTags(orgId: string, dbClient: DbOrTxClient) {
  await dbClient.execute(sql`select pg_advisory_xact_lock(hashtext(${`tags:${orgId}`}))`);
}

export async function getTagGroupById(
  orgId: string,
  groupId: string,
  dbClient: DbOrTxClient = db
): Promise<TTagGroup | null> {
  try {
    const [result] = await dbClient
      .select()
      .from(schema.tagGroup)
      .where(and(eq(schema.tagGroup.organizationId, orgId), eq(schema.tagGroup.id, groupId)))
      .limit(1);

    return result ?? null;
  } catch (error) {
    console.error('getTagGroupById error:', error);
    throw new Error('Failed to get tag group by id');
  }
}

export async function getTagById(orgId: string, tagId: string, dbClient: DbOrTxClient = db): Promise<TTag | null> {
  try {
    const [result] = await dbClient
      .select()
      .from(schema.tag)
      .where(and(eq(schema.tag.organizationId, orgId), eq(schema.tag.id, tagId)))
      .limit(1);

    return result ?? null;
  } catch (error) {
    console.error('getTagById error:', error);
    throw new Error('Failed to get tag by id');
  }
}

export async function getTagsByIds(orgId: string, tagIds: string[], dbClient: DbOrTxClient = db): Promise<TTag[]> {
  try {
    if (tagIds.length === 0) {
      return [];
    }

    return dbClient
      .select()
      .from(schema.tag)
      .where(and(eq(schema.tag.organizationId, orgId), inArray(schema.tag.id, tagIds)));
  } catch (error) {
    console.error('getTagsByIds error:', error);
    throw new Error('Failed to get tags by ids');
  }
}

export async function searchOrgTagsAndGroups(orgId: string, search: string, limit: number): Promise<TSearchOrgTag[]> {
  try {
    const searchValue = `%${search.trim()}%`;
    const [groups, tags] = await Promise.all([
      db
        .select({
          id: schema.tagGroup.id,
          name: schema.tagGroup.name,
          slug: schema.tagGroup.slug,
          description: schema.tagGroup.description
        })
        .from(schema.tagGroup)
        .where(and(eq(schema.tagGroup.organizationId, orgId), ilike(schema.tagGroup.name, searchValue)))
        .orderBy(asc(schema.tagGroup.name))
        .limit(limit),
      db
        .select({
          id: schema.tag.id,
          name: schema.tag.name,
          slug: schema.tag.slug,
          description: schema.tag.description,
          color: schema.tag.color,
          groupName: schema.tagGroup.name
        })
        .from(schema.tag)
        .innerJoin(schema.tagGroup, eq(schema.tag.groupId, schema.tagGroup.id))
        .where(and(eq(schema.tag.organizationId, orgId), ilike(schema.tag.name, searchValue)))
        .orderBy(asc(schema.tag.name))
        .limit(limit)
    ]);

    return [
      ...groups.map((group): TSearchOrgTag => ({ ...group, kind: 'group', color: null, groupName: null })),
      ...tags.map((tag): TSearchOrgTag => ({ ...tag, kind: 'tag' }))
    ].slice(0, limit);
  } catch (error) {
    console.error('searchOrgTagsAndGroups error:', error);
    throw new Error('Failed to search tags and tag groups');
  }
}

export async function createTagGroup(data: TNewTagGroup, dbClient: DbOrTxClient = db): Promise<TTagGroup> {
  try {
    const [result] = await dbClient.insert(schema.tagGroup).values(data).returning();

    return result;
  } catch (error) {
    console.error('createTagGroup error:', error);
    throw new Error('Failed to create tag group');
  }
}

export async function updateTagGroup(
  orgId: string,
  groupId: string,
  data: Partial<TTagGroup>,
  dbClient: DbOrTxClient = db
): Promise<TTagGroup | null> {
  try {
    const [result] = await dbClient
      .update(schema.tagGroup)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.tagGroup.organizationId, orgId), eq(schema.tagGroup.id, groupId)))
      .returning();

    return result ?? null;
  } catch (error) {
    console.error('updateTagGroup error:', error);
    throw new Error('Failed to update tag group');
  }
}

export async function createTag(data: TNewTag, dbClient: DbOrTxClient = db): Promise<TTag> {
  try {
    const [result] = await dbClient.insert(schema.tag).values(data).returning();

    return result;
  } catch (error) {
    console.error('createTag error:', error);
    throw new Error('Failed to create tag');
  }
}

export async function updateTag(
  orgId: string,
  tagId: string,
  data: Partial<TTag>,
  dbClient: DbOrTxClient = db
): Promise<TTag | null> {
  try {
    const [result] = await dbClient
      .update(schema.tag)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.tag.organizationId, orgId), eq(schema.tag.id, tagId)))
      .returning();

    return result ?? null;
  } catch (error) {
    console.error('updateTag error:', error);
    throw new Error('Failed to update tag');
  }
}

export async function getTagGroupsWithTags(
  orgId: string,
  options: GetTagGroupsWithTagsOptions = {}
): Promise<TTagGroupWithTags[]> {
  try {
    const { onlyPublishedCourses = false } = options;

    const courseJoinConditions = [
      eq(schema.tagAssignment.courseId, schema.course.id),
      eq(schema.course.status, 'ACTIVE')
    ];
    if (onlyPublishedCourses) {
      courseJoinConditions.push(eq(schema.course.isPublished, true));
      courseJoinConditions.push(eq(schema.course.isPrivate, false));
    }

    const [groups, tags] = await Promise.all([
      db
        .select()
        .from(schema.tagGroup)
        .where(eq(schema.tagGroup.organizationId, orgId))
        .orderBy(asc(schema.tagGroup.order), asc(schema.tagGroup.name)),
      db
        .select({
          tag: schema.tag,
          courseCount: sql<number>`COUNT(DISTINCT ${schema.course.id})`.as('course_count'),
          pathCount: sql<number>`(
            SELECT COUNT(*)::int
            FROM ${schema.learningPathTagAssignment} lpta
            JOIN ${schema.learningPath} lp ON lp.id = lpta.learning_path_id
            WHERE lpta.tag_id = ${schema.tag.id}
              AND lp.status = 'ACTIVE'
              ${onlyPublishedCourses ? sql`AND lp.is_published AND NOT lp.is_private` : sql``}
          )`.as('path_count')
        })
        .from(schema.tag)
        .leftJoin(schema.tagAssignment, eq(schema.tag.id, schema.tagAssignment.tagId))
        .leftJoin(schema.course, and(...courseJoinConditions))
        .where(eq(schema.tag.organizationId, orgId))
        .groupBy(schema.tag.id)
        .orderBy(asc(schema.tag.name))
    ]);

    const groupedTags = new Map<string, TTagWithCourseCount[]>();

    for (const row of tags) {
      const tagWithCount: TTagWithCourseCount = {
        ...row.tag,
        courseCount: Number(row.courseCount),
        pathCount: Number(row.pathCount)
      };

      const existing = groupedTags.get(row.tag.groupId) ?? [];
      existing.push(tagWithCount);
      groupedTags.set(row.tag.groupId, existing);
    }

    return groups.map((group) => ({
      ...group,
      tags: groupedTags.get(group.id) ?? []
    }));
  } catch (error) {
    console.error('getTagGroupsWithTags error:', error);
    throw new Error('Failed to get tag groups with tags');
  }
}

export async function countTagsByOrg(orgId: string): Promise<number> {
  try {
    const [countRow] = await db
      .select({ count: count(schema.tag.id) })
      .from(schema.tag)
      .innerJoin(schema.tagGroup, eq(schema.tag.groupId, schema.tagGroup.id))
      .where(eq(schema.tag.organizationId, orgId));

    return Number(countRow?.count ?? 0);
  } catch (error) {
    console.error('countTagsByOrg error:', error);
    throw new Error(
      `Failed to count tags for org "${orgId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getCourseIdsByTagSlugs(orgId: string, tagSlugs: string[]): Promise<string[]> {
  try {
    const normalizedTagSlugs = Array.from(new Set(tagSlugs.map((slug) => slug.trim()).filter(Boolean)));

    if (normalizedTagSlugs.length === 0) {
      return [];
    }

    const rows = await db
      .selectDistinct({
        courseId: schema.tagAssignment.courseId
      })
      .from(schema.tagAssignment)
      .innerJoin(schema.tag, eq(schema.tagAssignment.tagId, schema.tag.id))
      .innerJoin(schema.course, eq(schema.tagAssignment.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(
        and(
          eq(schema.tag.organizationId, orgId),
          eq(schema.group.organizationId, orgId),
          eq(schema.course.status, 'ACTIVE'),
          inArray(schema.tag.slug, normalizedTagSlugs)
        )
      );

    return rows.map((row) => row.courseId);
  } catch (error) {
    console.error('getCourseIdsByTagSlugs error:', error);
    throw new Error('Failed to get course ids by tag slugs');
  }
}

export type TRelatedCoursesOptions = { excludeProfileId?: string; pricing?: 'free' | 'paid'; limit: number };

/**
 * Published courses in the org that share at least one of `tagIds`, most shared tags first, then newest.
 */
export async function getRelatedCourses(
  orgId: string,
  courseId: string,
  tagIds: string[],
  options: TRelatedCoursesOptions
) {
  try {
    if (tagIds.length === 0) {
      return [];
    }

    const sharedTagCount = countDistinct(schema.tagAssignment.tagId);
    const conditions = [
      eq(schema.group.organizationId, orgId),
      inArray(schema.tagAssignment.tagId, tagIds),
      ne(schema.course.id, courseId),
      eq(schema.course.status, 'ACTIVE'),
      eq(schema.course.isPublished, true),
      eq(schema.course.isPrivate, false),
      eq(schema.course.isTemplate, false)
    ];

    if (options.pricing === 'paid') {
      conditions.push(gt(schema.course.cost, 0));
    } else if (options.pricing === 'free') {
      conditions.push(or(isNull(schema.course.cost), eq(schema.course.cost, 0))!);
    }

    if (options.excludeProfileId) {
      conditions.push(
        notExists(
          db
            .select({ id: schema.groupmember.id })
            .from(schema.groupmember)
            .where(
              and(
                eq(schema.groupmember.groupId, schema.course.groupId),
                eq(schema.groupmember.profileId, options.excludeProfileId)
              )
            )
        ),
        notExists(
          db
            .select({ id: schema.programMember.id })
            .from(schema.programCourse)
            .innerJoin(schema.program, eq(schema.programCourse.programId, schema.program.id))
            .innerJoin(schema.programMember, eq(schema.programMember.programId, schema.program.id))
            .where(
              and(
                eq(schema.programCourse.courseId, schema.course.id),
                eq(schema.program.organizationId, orgId),
                eq(schema.program.status, 'ACTIVE'),
                eq(schema.programMember.profileId, options.excludeProfileId)
              )
            )
        )
      );
    }

    return await db
      .select({
        id: schema.course.id,
        title: schema.course.title,
        slug: schema.course.slug,
        type: schema.course.type,
        cost: schema.course.cost,
        currency: schema.course.currency,
        bannerImage: schema.course.bannerImage
      })
      .from(schema.tagAssignment)
      .innerJoin(schema.course, eq(schema.tagAssignment.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(and(...conditions))
      .groupBy(schema.course.id)
      .orderBy(desc(sharedTagCount), desc(schema.course.createdAt), desc(schema.course.id))
      .limit(options.limit);
  } catch (error) {
    console.error('getRelatedCourses error:', error);
    throw new Error('Failed to get related courses');
  }
}

export async function getCourseOrganizationId(courseId: string, dbClient: DbOrTxClient = db): Promise<string | null> {
  try {
    const [row] = await dbClient
      .select({
        organizationId: schema.group.organizationId
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return row?.organizationId ?? null;
  } catch (error) {
    console.error('getCourseOrganizationId error:', error);
    throw new Error('Failed to get course organization id');
  }
}

export async function getCourseTagsForOrganization(
  orgId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TTag[]> {
  try {
    const rows = await dbClient
      .select({ tag: schema.tag })
      .from(schema.tagAssignment)
      .innerJoin(schema.tag, eq(schema.tagAssignment.tagId, schema.tag.id))
      .where(and(eq(schema.tag.organizationId, orgId), eq(schema.tagAssignment.courseId, courseId)))
      .orderBy(asc(schema.tag.name));

    return rows.map((row) => row.tag);
  } catch (error) {
    console.error('getCourseTagsForOrganization error:', error);
    throw new Error('Failed to get course tags for organization');
  }
}

export async function getCourseTagsByCourseIdsForOrganization(
  orgId: string,
  courseIds: string[]
): Promise<Record<string, TCourseTagPreview[]>> {
  try {
    const normalizedCourseIds = Array.from(new Set(courseIds.map((id) => id.trim()).filter(Boolean)));
    if (normalizedCourseIds.length === 0) {
      return {};
    }

    const rows = await db
      .select({
        courseId: schema.tagAssignment.courseId,
        tagId: schema.tag.id,
        tagName: schema.tag.name,
        tagSlug: schema.tag.slug,
        tagColor: schema.tag.color
      })
      .from(schema.tagAssignment)
      .innerJoin(schema.tag, eq(schema.tagAssignment.tagId, schema.tag.id))
      .where(and(eq(schema.tag.organizationId, orgId), inArray(schema.tagAssignment.courseId, normalizedCourseIds)))
      .orderBy(asc(schema.tag.name));

    const grouped: Record<string, TCourseTagPreview[]> = {};
    for (const row of rows) {
      grouped[row.courseId] ??= [];
      grouped[row.courseId].push({
        id: row.tagId,
        name: row.tagName,
        slug: row.tagSlug,
        color: row.tagColor
      });
    }

    return grouped;
  } catch (error) {
    console.error('getCourseTagsByCourseIdsForOrganization error:', error);
    throw new Error('Failed to get course tags by course ids for organization');
  }
}

export async function replaceCourseTagAssignments(
  courseId: string,
  tagIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TTagAssignment[]> {
  try {
    const normalizedTagIds = Array.from(new Set(tagIds));

    const replaceAssignments = async (transactionClient: DbOrTxClient) => {
      await transactionClient.delete(schema.tagAssignment).where(eq(schema.tagAssignment.courseId, courseId));

      if (normalizedTagIds.length === 0) {
        return [];
      }

      return transactionClient
        .insert(schema.tagAssignment)
        .values(
          normalizedTagIds.map((tagId) => ({
            courseId,
            tagId
          }))
        )
        .returning();
    };

    if (dbClient === db) {
      return db.transaction((tx) => replaceAssignments(tx));
    }

    return replaceAssignments(dbClient);
  } catch (error) {
    console.error('replaceCourseTagAssignments error:', error);
    throw new Error('Failed to replace course tag assignments');
  }
}
