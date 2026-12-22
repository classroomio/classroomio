import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import type { TKbPageSharePermission, TKbPageShare } from '../../types';
import { kbPageListSelect, type KbPageListRow } from './kb-page';

export type KbPageShareGrant = {
  profileId: string;
  permission: TKbPageSharePermission;
};

export type KbPageShareRow = TKbPageShare & {
  profileFullname: string | null;
  profileEmail: string | null;
};

const kbPageShareSelect = {
  id: schema.kbPageShare.id,
  kbPageId: schema.kbPageShare.kbPageId,
  profileId: schema.kbPageShare.profileId,
  sharedBy: schema.kbPageShare.sharedBy,
  permission: schema.kbPageShare.permission,
  createdAt: schema.kbPageShare.createdAt,
  profileFullname: schema.profile.fullname,
  profileEmail: schema.profile.email
};

export async function getKbPageSharePermission(
  kbPageId: string,
  profileId: string
): Promise<TKbPageSharePermission | null> {
  try {
    const [row] = await db
      .select({ permission: schema.kbPageShare.permission })
      .from(schema.kbPageShare)
      .where(and(eq(schema.kbPageShare.kbPageId, kbPageId), eq(schema.kbPageShare.profileId, profileId)))
      .limit(1);

    return row?.permission ?? null;
  } catch (error) {
    console.error('getKbPageSharePermission error:', error);
    throw new Error('Failed to get page share permission');
  }
}

export async function listKbPageShares(kbPageId: string): Promise<KbPageShareRow[]> {
  try {
    return db
      .select(kbPageShareSelect)
      .from(schema.kbPageShare)
      .innerJoin(schema.profile, eq(schema.kbPageShare.profileId, schema.profile.id))
      .where(eq(schema.kbPageShare.kbPageId, kbPageId))
      .orderBy(schema.kbPageShare.createdAt);
  } catch (error) {
    console.error('listKbPageShares error:', error);
    throw new Error('Failed to list page shares');
  }
}

export async function replaceKbPageShares(
  kbPageId: string,
  sharedBy: string,
  grants: KbPageShareGrant[]
): Promise<KbPageShareRow[]> {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(schema.kbPageShare).where(eq(schema.kbPageShare.kbPageId, kbPageId));

      if (grants.length === 0) {
        return;
      }

      await tx.insert(schema.kbPageShare).values(
        grants.map((grant) => ({
          kbPageId,
          profileId: grant.profileId,
          sharedBy,
          permission: grant.permission
        }))
      );
    });

    return listKbPageShares(kbPageId);
  } catch (error) {
    console.error('replaceKbPageShares error:', error);
    throw new Error('Failed to replace page shares');
  }
}

export async function listKbPagesSharedWithUser(organizationId: string, profileId: string): Promise<KbPageListRow[]> {
  try {
    return db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.kbPageShare, eq(schema.kbPageShare.kbPageId, schema.kbPage.id))
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          eq(schema.kbPageShare.profileId, profileId),
          eq(schema.kbPage.visibility, 'private'),
          ne(schema.kbPage.ownerId, profileId),
          eq(schema.kbPage.origin, 'organization'),
          eq(schema.kbPage.isTemplate, false),
          isNull(schema.kbPage.deletedAt)
        )
      )
      .orderBy(desc(schema.kbPage.updatedAt));
  } catch (error) {
    console.error('listKbPagesSharedWithUser error:', error);
    throw new Error('Failed to list pages shared with user');
  }
}

export async function listSharePermissionsForKbPages(
  profileId: string,
  kbPageIds: string[]
): Promise<Map<string, TKbPageSharePermission>> {
  if (kbPageIds.length === 0) {
    return new Map();
  }

  try {
    const rows = await db
      .select({
        kbPageId: schema.kbPageShare.kbPageId,
        permission: schema.kbPageShare.permission
      })
      .from(schema.kbPageShare)
      .where(and(eq(schema.kbPageShare.profileId, profileId), inArray(schema.kbPageShare.kbPageId, kbPageIds)));

    return new Map(rows.map((row) => [row.kbPageId, row.permission]));
  } catch (error) {
    console.error('listSharePermissionsForKbPages error:', error);
    throw new Error('Failed to list share permissions for pages');
  }
}
