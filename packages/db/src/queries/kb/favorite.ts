import { and, eq } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import type { TKbPageFavorite } from '../../types';

export async function addKbPageFavorite(profileId: string, kbPageId: string): Promise<TKbPageFavorite> {
  try {
    const [row] = await db
      .insert(schema.kbPageFavorite)
      .values({ profileId, kbPageId })
      .onConflictDoNothing()
      .returning();

    if (row) {
      return row;
    }

    const [existing] = await db
      .select()
      .from(schema.kbPageFavorite)
      .where(and(eq(schema.kbPageFavorite.profileId, profileId), eq(schema.kbPageFavorite.kbPageId, kbPageId)))
      .limit(1);

    if (!existing) {
      throw new Error('Failed to add page favorite');
    }

    return existing;
  } catch (error) {
    console.error('addKbPageFavorite error:', error);
    throw new Error('Failed to add page favorite');
  }
}

export async function removeKbPageFavorite(profileId: string, kbPageId: string): Promise<void> {
  try {
    await db
      .delete(schema.kbPageFavorite)
      .where(and(eq(schema.kbPageFavorite.profileId, profileId), eq(schema.kbPageFavorite.kbPageId, kbPageId)));
  } catch (error) {
    console.error('removeKbPageFavorite error:', error);
    throw new Error('Failed to remove page favorite');
  }
}

export async function listFavoriteKbPageIds(profileId: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ kbPageId: schema.kbPageFavorite.kbPageId })
      .from(schema.kbPageFavorite)
      .where(eq(schema.kbPageFavorite.profileId, profileId));

    return rows.map((row) => row.kbPageId);
  } catch (error) {
    console.error('listFavoriteKbPageIds error:', error);
    throw new Error('Failed to list favorite page ids');
  }
}

export async function isKbPageFavorited(profileId: string, kbPageId: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ id: schema.kbPageFavorite.id })
      .from(schema.kbPageFavorite)
      .where(and(eq(schema.kbPageFavorite.profileId, profileId), eq(schema.kbPageFavorite.kbPageId, kbPageId)))
      .limit(1);

    return Boolean(row);
  } catch (error) {
    console.error('isKbPageFavorited error:', error);
    throw new Error('Failed to check page favorite');
  }
}
