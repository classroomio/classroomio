import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { resolveSlugCollision, slugifyTitle } from '@cio/utils/validation/shared';
import { db, type DbOrTxClient } from '../../drizzle';
import * as schema from '../../schema';
import type { TKbSpace, TKbSpaceVisibility, TNewKbSpace } from '../../types';

export async function listKbSpaces(
  organizationId: string,
  visibilities?: TKbSpaceVisibility[],
  dbClient: DbOrTxClient = db
): Promise<TKbSpace[]> {
  try {
    const conditions = [eq(schema.kbSpace.organizationId, organizationId)];

    if (visibilities) {
      conditions.push(inArray(schema.kbSpace.visibility, visibilities));
    }

    return dbClient
      .select()
      .from(schema.kbSpace)
      .where(and(...conditions))
      .orderBy(asc(schema.kbSpace.sortOrder), asc(schema.kbSpace.createdAt));
  } catch (error) {
    console.error('listKbSpaces error:', error);
    throw new Error('Failed to list spaces');
  }
}

export async function getKbSpaceById(spaceId: string): Promise<TKbSpace | null> {
  try {
    const [row] = await db.select().from(schema.kbSpace).where(eq(schema.kbSpace.id, spaceId)).limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbSpaceById error:', error);
    throw new Error('Failed to get space');
  }
}

export async function getKbSpaceForOrganization(organizationId: string, spaceId: string): Promise<TKbSpace | null> {
  try {
    const [row] = await db
      .select()
      .from(schema.kbSpace)
      .where(and(eq(schema.kbSpace.id, spaceId), eq(schema.kbSpace.organizationId, organizationId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbSpaceForOrganization error:', error);
    throw new Error('Failed to get space');
  }
}

export async function getNextKbSpaceSortOrder(organizationId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ max: sql<number>`coalesce(max(${schema.kbSpace.sortOrder}), -1)` })
      .from(schema.kbSpace)
      .where(eq(schema.kbSpace.organizationId, organizationId));

    return (row?.max ?? -1) + 1;
  } catch (error) {
    console.error('getNextKbSpaceSortOrder error:', error);
    throw new Error('Failed to get space order');
  }
}

/** A help-site address for a new space from its name, unique in the organization. */
async function pickKbSpaceSlug(organizationId: string, name: string, dbClient: DbOrTxClient): Promise<string> {
  const rows = await dbClient
    .select({ slug: schema.kbSpace.slug })
    .from(schema.kbSpace)
    .where(eq(schema.kbSpace.organizationId, organizationId));
  const takenSlugs = rows.map((row) => row.slug);

  return resolveSlugCollision(slugifyTitle(name), takenSlugs);
}

/**
 * Creates a space with a slug picked from its name. The slug never changes afterwards, so renaming keeps its URL.
 * A per-organization lock makes two spaces created at once pick different slugs.
 */
export async function createKbSpace(values: Omit<TNewKbSpace, 'slug'>, dbClient: DbOrTxClient = db): Promise<TKbSpace> {
  try {
    const row = await dbClient.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`kb_space_slug:${values.organizationId}`}))`);
      const slug = await pickKbSpaceSlug(values.organizationId, values.name, tx);
      const [inserted] = await tx
        .insert(schema.kbSpace)
        .values({ ...values, slug })
        .returning();

      return inserted;
    });

    if (!row) {
      throw new Error('Insert returned no row');
    }

    return row;
  } catch (error) {
    console.error('createKbSpace error:', error);
    throw new Error('Failed to create space');
  }
}

export async function updateKbSpace(
  organizationId: string,
  spaceId: string,
  values: Partial<Pick<TKbSpace, 'name' | 'icon' | 'visibility'>>
): Promise<TKbSpace | null> {
  try {
    const [row] = await db
      .update(schema.kbSpace)
      .set({ ...values, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.kbSpace.id, spaceId), eq(schema.kbSpace.organizationId, organizationId)))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateKbSpace error:', error);
    throw new Error('Failed to update space');
  }
}

/** Writes each space's position from its index in `spaceIds`. Ids from another organization are ignored. */
export async function reorderKbSpaces(organizationId: string, spaceIds: string[]): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      for (const [index, spaceId] of spaceIds.entries()) {
        await tx
          .update(schema.kbSpace)
          .set({ sortOrder: index, updatedAt: new Date().toISOString() })
          .where(and(eq(schema.kbSpace.id, spaceId), eq(schema.kbSpace.organizationId, organizationId)));
      }
    });
  } catch (error) {
    console.error('reorderKbSpaces error:', error);
    throw new Error('Failed to reorder spaces');
  }
}
