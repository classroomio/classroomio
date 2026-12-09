import { and, asc, eq, inArray } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

import * as schema from '../../schema';

export interface TLearningPathTag {
  id: string;
  name: string;
  slug: string;
  color: string | null;
  groupId: string;
}

/** Ids of the tags on a path. */
export async function getLearningPathTagIds(learningPathId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  try {
    const rows = await dbClient
      .select({ tagId: schema.learningPathTagAssignment.tagId })
      .from(schema.learningPathTagAssignment)
      .where(eq(schema.learningPathTagAssignment.learningPathId, learningPathId));

    return rows.map((row) => row.tagId);
  } catch (error) {
    console.error('getLearningPathTagIds error:', error);
    throw new Error(`Failed to get learning path tags: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Tags of each path, by name, for path cards. Paths without tags map to []. */
export async function getLearningPathTagsByPathIds(
  learningPathIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, TLearningPathTag[]>> {
  const tagsByPath = new Map<string, TLearningPathTag[]>(learningPathIds.map((pathId) => [pathId, []]));
  if (learningPathIds.length === 0) return tagsByPath;

  try {
    const rows = await dbClient
      .select({
        learningPathId: schema.learningPathTagAssignment.learningPathId,
        id: schema.tag.id,
        name: schema.tag.name,
        slug: schema.tag.slug,
        color: schema.tag.color,
        groupId: schema.tag.groupId
      })
      .from(schema.learningPathTagAssignment)
      .innerJoin(schema.tag, eq(schema.tag.id, schema.learningPathTagAssignment.tagId))
      .where(inArray(schema.learningPathTagAssignment.learningPathId, learningPathIds))
      .orderBy(asc(schema.tag.name));

    for (const { learningPathId, ...tag } of rows) {
      tagsByPath.get(learningPathId)?.push(tag);
    }

    return tagsByPath;
  } catch (error) {
    console.error('getLearningPathTagsByPathIds error:', error);
    throw new Error(`Failed to get learning path tags: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Replaces a path's tags with exactly `tagIds`. */
export async function replaceLearningPathTagAssignments(
  learningPathId: string,
  tagIds: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  const uniqueTagIds = [...new Set(tagIds)];

  const replace = async (tx: DbOrTxClient) => {
    await tx
      .delete(schema.learningPathTagAssignment)
      .where(eq(schema.learningPathTagAssignment.learningPathId, learningPathId));

    if (uniqueTagIds.length > 0) {
      await tx
        .insert(schema.learningPathTagAssignment)
        .values(uniqueTagIds.map((tagId) => ({ learningPathId, tagId })));
    }

    return uniqueTagIds;
  };

  try {
    return await (dbClient === db ? db.transaction(replace) : replace(dbClient));
  } catch (error) {
    console.error('replaceLearningPathTagAssignments error:', error);
    throw new Error(
      `Failed to replace learning path tags: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Ids of an org's paths carrying any tag with one of these slugs. */
export async function getLearningPathIdsByTagSlugs(
  organizationId: string,
  tagSlugs: string[],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (tagSlugs.length === 0) return [];

  try {
    const rows = await dbClient
      .selectDistinct({ learningPathId: schema.learningPathTagAssignment.learningPathId })
      .from(schema.learningPathTagAssignment)
      .innerJoin(schema.tag, eq(schema.tag.id, schema.learningPathTagAssignment.tagId))
      .innerJoin(schema.learningPath, eq(schema.learningPath.id, schema.learningPathTagAssignment.learningPathId))
      .where(and(eq(schema.learningPath.organizationId, organizationId), inArray(schema.tag.slug, tagSlugs)));

    return rows.map((row) => row.learningPathId);
  } catch (error) {
    console.error('getLearningPathIdsByTagSlugs error:', error);
    throw new Error(`Failed to get learning paths by tag: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
