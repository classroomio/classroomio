import { and, asc, eq, inArray } from 'drizzle-orm';

import * as schema from '@db/schema';
import { db } from '@db/drizzle';
import type { TNewKbPageTagAssignment, TKbPageTagAssignment, TTag } from '@db/types';

export interface TKbPageTagPreview {
  id: string;
  name: string;
  slug: string;
  color: string;
}

export async function getKbPageTagsForOrganization(orgId: string, kbPageId: string): Promise<TTag[]> {
  try {
    const rows = await db
      .select({ tag: schema.tag })
      .from(schema.kbPageTagAssignment)
      .innerJoin(schema.tag, eq(schema.kbPageTagAssignment.tagId, schema.tag.id))
      .where(and(eq(schema.tag.organizationId, orgId), eq(schema.kbPageTagAssignment.kbPageId, kbPageId)))
      .orderBy(asc(schema.tag.name));

    return rows.map((row) => row.tag);
  } catch (error) {
    console.error('getKbPageTagsForOrganization error:', error);
    throw new Error('Failed to get page tags for organization');
  }
}

export async function getKbPageTagsByKbPageIdsForOrganization(
  orgId: string,
  kbPageIds: string[]
): Promise<Record<string, TKbPageTagPreview[]>> {
  try {
    const normalizedKbPageIds = Array.from(new Set(kbPageIds.map((id) => id.trim()).filter(Boolean)));
    if (normalizedKbPageIds.length === 0) {
      return {};
    }

    const rows = await db
      .select({
        kbPageId: schema.kbPageTagAssignment.kbPageId,
        tagId: schema.tag.id,
        tagName: schema.tag.name,
        tagSlug: schema.tag.slug,
        tagColor: schema.tag.color
      })
      .from(schema.kbPageTagAssignment)
      .innerJoin(schema.tag, eq(schema.kbPageTagAssignment.tagId, schema.tag.id))
      .where(
        and(eq(schema.tag.organizationId, orgId), inArray(schema.kbPageTagAssignment.kbPageId, normalizedKbPageIds))
      )
      .orderBy(asc(schema.tag.name));

    const grouped: Record<string, TKbPageTagPreview[]> = {};
    for (const row of rows) {
      grouped[row.kbPageId] ??= [];
      grouped[row.kbPageId].push({
        id: row.tagId,
        name: row.tagName,
        slug: row.tagSlug,
        color: row.tagColor
      });
    }

    return grouped;
  } catch (error) {
    console.error('getKbPageTagsByKbPageIdsForOrganization error:', error);
    throw new Error('Failed to get page tags by page ids for organization');
  }
}

export async function replaceKbPageTagAssignments(kbPageId: string, tagIds: string[]): Promise<TKbPageTagAssignment[]> {
  try {
    const normalizedTagIds = Array.from(new Set(tagIds));

    return db.transaction(async (tx) => {
      await tx.delete(schema.kbPageTagAssignment).where(eq(schema.kbPageTagAssignment.kbPageId, kbPageId));

      if (normalizedTagIds.length === 0) {
        return [];
      }

      return tx
        .insert(schema.kbPageTagAssignment)
        .values(
          normalizedTagIds.map(
            (tagId): TNewKbPageTagAssignment => ({
              kbPageId,
              tagId
            })
          )
        )
        .returning();
    });
  } catch (error) {
    console.error('replaceKbPageTagAssignments error:', error);
    throw new Error('Failed to replace page tag assignments');
  }
}

export async function getKbPageIdsByTagId(orgId: string, ownerId: string, tagId: string): Promise<string[]> {
  try {
    const rows = await db
      .selectDistinct({
        kbPageId: schema.kbPageTagAssignment.kbPageId
      })
      .from(schema.kbPageTagAssignment)
      .innerJoin(schema.tag, eq(schema.kbPageTagAssignment.tagId, schema.tag.id))
      .innerJoin(schema.kbPage, eq(schema.kbPageTagAssignment.kbPageId, schema.kbPage.id))
      .where(
        and(
          eq(schema.tag.organizationId, orgId),
          eq(schema.tag.id, tagId),
          eq(schema.kbPage.ownerId, ownerId),
          eq(schema.kbPage.organizationId, orgId)
        )
      );

    return rows.map((row) => row.kbPageId);
  } catch (error) {
    console.error('getKbPageIdsByTagId error:', error);
    throw new Error('Failed to get page ids by tag id');
  }
}
