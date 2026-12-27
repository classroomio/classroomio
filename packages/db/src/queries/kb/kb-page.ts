import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, type DbOrTxClient } from '../../drizzle';
import * as schema from '../../schema';
import type { KbPageVideoAnchor } from '../../schema';
import type { TNewKbPage, TNewKbPageVersion, TKbPage, TKbPageStatus, TKbSpaceVisibility } from '../../types';
import type { TKbPageListScope } from '@cio/utils/validation/kb';
import { kbPageReadableByReaderCondition, type KbReaderScope } from './reader-scope';

export type KbPageListRow = TKbPage & {
  courseTitle: string | null;
  lessonTitle: string | null;
  ownerFullname: string | null;
  ownerAvatarUrl: string | null;
  spaceName: string | null;
  spaceIcon: string | null;
  spaceVisibility: TKbSpaceVisibility | null;
};

export const kbPageListSelect = {
  id: schema.kbPage.id,
  organizationId: schema.kbPage.organizationId,
  ownerId: schema.kbPage.ownerId,
  title: schema.kbPage.title,
  content: schema.kbPage.content,
  plainText: schema.kbPage.plainText,
  origin: schema.kbPage.origin,
  visibility: schema.kbPage.visibility,
  slug: schema.kbPage.slug,
  isPinned: schema.kbPage.isPinned,
  isTemplate: schema.kbPage.isTemplate,
  courseId: schema.kbPage.courseId,
  lessonId: schema.kbPage.lessonId,
  videoAnchors: schema.kbPage.videoAnchors,
  convertedCourseId: schema.kbPage.convertedCourseId,
  parentId: schema.kbPage.parentId,
  sortOrder: schema.kbPage.sortOrder,
  coverImageUrl: schema.kbPage.coverImageUrl,
  icon: schema.kbPage.icon,
  spaceId: schema.kbPage.spaceId,
  status: schema.kbPage.status,
  verifiedUntil: schema.kbPage.verifiedUntil,
  verifiedAt: schema.kbPage.verifiedAt,
  verifiedBy: schema.kbPage.verifiedBy,
  createdAt: schema.kbPage.createdAt,
  updatedAt: schema.kbPage.updatedAt,
  updatedBy: schema.kbPage.updatedBy,
  deletedAt: schema.kbPage.deletedAt,
  courseTitle: schema.course.title,
  lessonTitle: schema.lesson.title,
  ownerFullname: schema.profile.fullname,
  ownerAvatarUrl: schema.profile.avatarUrl,
  spaceName: schema.kbSpace.name,
  spaceIcon: schema.kbSpace.icon,
  spaceVisibility: schema.kbSpace.visibility
};

export type SidebarKbPageRow = KbPageListRow & {
  isFavorited: boolean;
};

/** Workspace pages the owner holds toward the plan limit. The welcome page every organization gets is free. */
export async function countOrganizationKbPagesByOwner(organizationId: string, ownerId: string): Promise<number> {
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.kbPage)
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          eq(schema.kbPage.ownerId, ownerId),
          eq(schema.kbPage.origin, 'organization'),
          eq(schema.kbPage.isTemplate, false),
          isNull(schema.kbPage.deletedAt),
          sql`${schema.kbPage.id}::text IS DISTINCT FROM (SELECT ${schema.organization.settings} -> 'kb' ->> 'welcomePageId' FROM ${schema.organization} WHERE ${schema.organization.id} = ${organizationId})`
        )
      );

    return row?.count ?? 0;
  } catch (error) {
    console.error('countOrganizationKbPagesByOwner error:', error);
    throw new Error('Failed to count workspace pages');
  }
}

export async function listKbPagesByOwner(params: {
  organizationId: string;
  ownerId: string;
  origin?: 'organization' | 'lesson_capture';
  courseId?: string;
  lessonId?: string;
  search?: string;
  tagId?: string;
}): Promise<KbPageListRow[]> {
  return listAccessibleKbPages({
    organizationId: params.organizationId,
    userId: params.ownerId,
    isTeamMember: false,
    scope: 'mine',
    origin: params.origin,
    courseId: params.courseId,
    lessonId: params.lessonId,
    search: params.search,
    tagId: params.tagId
  });
}

export async function listAccessibleKbPages(params: {
  organizationId: string;
  userId: string;
  isTeamMember: boolean;
  scope?: TKbPageListScope;
  origin?: 'organization' | 'lesson_capture';
  courseId?: string;
  lessonId?: string;
  search?: string;
  tagId?: string;
  isTemplate?: boolean;
}): Promise<KbPageListRow[]> {
  try {
    const scope = params.isTeamMember ? (params.scope ?? 'mine') : 'mine';
    const conditions = [eq(schema.kbPage.organizationId, params.organizationId), isNull(schema.kbPage.deletedAt)];

    if (scope === 'mine') {
      conditions.push(eq(schema.kbPage.ownerId, params.userId));
    } else if (scope === 'team') {
      conditions.push(ne(schema.kbPage.visibility, 'private'));
      conditions.push(eq(schema.kbPage.origin, 'organization'));
      conditions.push(ne(schema.kbPage.ownerId, params.userId));
    } else {
      conditions.push(
        or(
          eq(schema.kbPage.ownerId, params.userId),
          and(ne(schema.kbPage.visibility, 'private'), eq(schema.kbPage.origin, 'organization'))
        )!
      );
    }

    if (params.isTemplate === true) {
      conditions.push(eq(schema.kbPage.isTemplate, true));
      conditions.push(eq(schema.kbPage.origin, 'organization'));
    } else if (params.isTemplate === false) {
      conditions.push(eq(schema.kbPage.isTemplate, false));
    } else if (scope !== 'team') {
      conditions.push(eq(schema.kbPage.isTemplate, false));
    }

    if (params.origin) {
      conditions.push(eq(schema.kbPage.origin, params.origin));
    }

    if (params.courseId) {
      conditions.push(eq(schema.kbPage.courseId, params.courseId));
    }

    if (params.lessonId) {
      conditions.push(eq(schema.kbPage.lessonId, params.lessonId));
    }

    if (params.search?.trim()) {
      const term = `%${params.search.trim()}%`;
      conditions.push(or(ilike(schema.kbPage.title, term), ilike(schema.kbPage.plainText, term))!);
    }

    if (params.tagId) {
      conditions.push(eq(schema.kbPageTagAssignment.tagId, params.tagId));
    }

    const query = db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id));

    if (params.tagId) {
      return query
        .innerJoin(schema.kbPageTagAssignment, eq(schema.kbPageTagAssignment.kbPageId, schema.kbPage.id))
        .where(and(...conditions))
        .orderBy(desc(schema.kbPage.updatedAt));
    }

    return query.where(and(...conditions)).orderBy(desc(schema.kbPage.updatedAt));
  } catch (error) {
    console.error('listAccessibleKbPages error:', error);
    throw new Error('Failed to list pages');
  }
}

export async function listKbPagesForSidebar(params: {
  organizationId: string;
  userId: string;
}): Promise<SidebarKbPageRow[]> {
  try {
    const readableCondition = or(
      eq(schema.kbPage.ownerId, params.userId),
      eq(schema.kbPage.visibility, 'team'),
      eq(schema.kbPage.visibility, 'public'),
      sql`EXISTS (
        SELECT 1 FROM ${schema.kbPageShare}
        WHERE ${schema.kbPageShare.kbPageId} = ${schema.kbPage.id}
          AND ${schema.kbPageShare.profileId} = ${params.userId}
      )`
    )!;

    const rows = await db
      .select({
        ...kbPageListSelect,
        isFavorited: sql<boolean>`CASE WHEN ${schema.kbPageFavorite.id} IS NULL THEN false ELSE true END`
      })
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .leftJoin(
        schema.kbPageFavorite,
        and(eq(schema.kbPageFavorite.kbPageId, schema.kbPage.id), eq(schema.kbPageFavorite.profileId, params.userId))
      )
      .where(
        and(
          eq(schema.kbPage.organizationId, params.organizationId),
          eq(schema.kbPage.origin, 'organization'),
          eq(schema.kbPage.isTemplate, false),
          isNull(schema.kbPage.deletedAt),
          readableCondition
        )
      )
      .orderBy(asc(schema.kbPage.parentId), asc(schema.kbPage.sortOrder), desc(schema.kbPage.updatedAt));

    return rows;
  } catch (error) {
    console.error('listKbPagesForSidebar error:', error);
    throw new Error('Failed to list pages for sidebar');
  }
}

export async function listKbPageChildren(kbPageId: string): Promise<KbPageListRow[]> {
  try {
    return db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(and(eq(schema.kbPage.parentId, kbPageId), isNull(schema.kbPage.deletedAt)))
      .orderBy(asc(schema.kbPage.sortOrder), desc(schema.kbPage.updatedAt));
  } catch (error) {
    console.error('listKbPageChildren error:', error);
    throw new Error('Failed to list page children');
  }
}

/** Every live page below a page, parents before their children and siblings in sort order. */
export async function listKbPageDescendants(kbPageId: string): Promise<KbPageListRow[]> {
  try {
    const descendants: KbPageListRow[] = [];
    const visited = new Set([kbPageId]);
    let parentIds = [kbPageId];

    while (parentIds.length > 0) {
      const children = await db
        .select(kbPageListSelect)
        .from(schema.kbPage)
        .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
        .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
        .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
        .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
        .where(and(inArray(schema.kbPage.parentId, parentIds), isNull(schema.kbPage.deletedAt)))
        .orderBy(asc(schema.kbPage.sortOrder), desc(schema.kbPage.updatedAt));
      const unvisited = children.filter((child) => !visited.has(child.id));

      unvisited.forEach((child) => visited.add(child.id));
      descendants.push(...unvisited);
      parentIds = unvisited.map((child) => child.id);
    }

    return descendants;
  } catch (error) {
    console.error('listKbPageDescendants error:', error);
    throw new Error('Failed to list page descendants');
  }
}

/** Links the page to the course it was converted into, unless another conversion linked it first. */
export async function claimKbPageConvertedCourse(kbPageId: string, courseId: string): Promise<boolean> {
  try {
    const claimed = await db
      .update(schema.kbPage)
      .set({ convertedCourseId: courseId, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.kbPage.id, kbPageId), isNull(schema.kbPage.convertedCourseId)))
      .returning({ id: schema.kbPage.id });

    return claimed.length > 0;
  } catch (error) {
    console.error('claimKbPageConvertedCourse error:', error);
    throw new Error('Failed to link page to course');
  }
}

export async function listTrashedKbPages(ownerId: string, organizationId: string): Promise<KbPageListRow[]> {
  try {
    return db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          eq(schema.kbPage.ownerId, ownerId),
          eq(schema.kbPage.origin, 'organization'),
          isNotNull(schema.kbPage.deletedAt)
        )
      )
      .orderBy(desc(schema.kbPage.deletedAt));
  } catch (error) {
    console.error('listTrashedKbPages error:', error);
    throw new Error('Failed to list trashed pages');
  }
}

export async function restoreKbPage(kbPageId: string): Promise<TKbPage | null> {
  try {
    const [row] = await db
      .update(schema.kbPage)
      .set({ deletedAt: null, updatedAt: new Date().toISOString() })
      .where(eq(schema.kbPage.id, kbPageId))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('restoreKbPage error:', error);
    throw new Error('Failed to restore page');
  }
}

export async function hardDeleteKbPage(kbPageId: string): Promise<void> {
  try {
    await db.delete(schema.kbPage).where(eq(schema.kbPage.id, kbPageId));
  } catch (error) {
    console.error('hardDeleteKbPage error:', error);
    throw new Error('Failed to permanently delete page');
  }
}

/** Moves every descendant of a page to the page's visibility and space, and to `status` when given. */
export async function cascadeKbPagePlacement(
  kbPageId: string,
  placement: Pick<TKbPage, 'visibility' | 'spaceId'> & { status?: TKbPage['status'] },
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    const queue = [kbPageId];

    while (queue.length > 0) {
      const currentId = queue.shift()!;

      const children = await dbClient
        .select({ id: schema.kbPage.id })
        .from(schema.kbPage)
        .where(and(eq(schema.kbPage.parentId, currentId), isNull(schema.kbPage.deletedAt)));

      const childIds = children.map((child) => child.id);

      if (childIds.length === 0) {
        continue;
      }

      await dbClient
        .update(schema.kbPage)
        .set({
          visibility: placement.visibility,
          spaceId: placement.spaceId,
          ...(placement.status ? { status: placement.status } : {}),
          updatedAt: new Date().toISOString()
        })
        .where(inArray(schema.kbPage.id, childIds));

      queue.push(...childIds);
    }
  } catch (error) {
    console.error('cascadeKbPagePlacement error:', error);
    throw new Error('Failed to move child pages');
  }
}

export async function wouldCreateCycle(kbPageId: string, newParentId: string | null): Promise<boolean> {
  if (!newParentId) {
    return false;
  }

  if (kbPageId === newParentId) {
    return true;
  }

  try {
    let current: string | null = newParentId;
    const visited = new Set<string>();

    while (current) {
      if (current === kbPageId) {
        return true;
      }

      if (visited.has(current)) {
        return false;
      }

      visited.add(current);

      const [row] = await db
        .select({ parentId: schema.kbPage.parentId })
        .from(schema.kbPage)
        .where(eq(schema.kbPage.id, current))
        .limit(1);

      current = row?.parentId ?? null;
    }

    return false;
  } catch (error) {
    console.error('wouldCreateCycle error:', error);
    throw new Error('Failed to check page parent cycle');
  }
}

export async function getMaxChildSortOrder(parentId: string): Promise<number> {
  try {
    const [row] = await db
      .select({ max: sql<number>`coalesce(max(${schema.kbPage.sortOrder}), -1)` })
      .from(schema.kbPage)
      .where(and(eq(schema.kbPage.parentId, parentId), isNull(schema.kbPage.deletedAt)));

    return row?.max ?? -1;
  } catch (error) {
    console.error('getMaxChildSortOrder error:', error);
    throw new Error('Failed to get max child sort order');
  }
}

export async function getKbPageById(kbPageId: string): Promise<KbPageListRow | null> {
  try {
    const [row] = await db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(and(eq(schema.kbPage.id, kbPageId), isNull(schema.kbPage.deletedAt)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbPageById error:', error);
    throw new Error('Failed to get page');
  }
}

/**
 * Organization pages whose text holds an inline link to the page, marked by `data-kb-page-link="<id>"`.
 * Callers filter the rows by what the reader may open.
 */
export async function listKbPagesLinkingTo(organizationId: string, kbPageId: string): Promise<KbPageListRow[]> {
  const linkMarker = `%data-kb-page-link="${kbPageId}"%`;

  try {
    return await db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          eq(schema.kbPage.origin, 'organization'),
          eq(schema.kbPage.isTemplate, false),
          ne(schema.kbPage.id, kbPageId),
          isNull(schema.kbPage.deletedAt),
          ilike(schema.kbPage.content, linkMarker)
        )
      )
      .orderBy(asc(schema.kbPage.title));
  } catch (error) {
    console.error('listKbPagesLinkingTo error:', error);
    throw new Error('Failed to list linking pages');
  }
}

export async function getKbPageByIdIncludingDeleted(kbPageId: string): Promise<KbPageListRow | null> {
  try {
    const [row] = await db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(eq(schema.kbPage.id, kbPageId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbPageByIdIncludingDeleted error:', error);
    throw new Error('Failed to get page');
  }
}

export async function getLessonCaptureKbPage(params: {
  organizationId: string;
  ownerId: string;
  lessonId: string;
}): Promise<TKbPage | null> {
  try {
    const [row] = await db
      .select()
      .from(schema.kbPage)
      .where(
        and(
          eq(schema.kbPage.organizationId, params.organizationId),
          eq(schema.kbPage.ownerId, params.ownerId),
          eq(schema.kbPage.lessonId, params.lessonId),
          eq(schema.kbPage.origin, 'lesson_capture'),
          isNull(schema.kbPage.deletedAt)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getLessonCaptureKbPage error:', error);
    throw new Error('Failed to get lesson capture page');
  }
}

export async function createKbPage(values: TNewKbPage, dbClient: DbOrTxClient = db): Promise<TKbPage> {
  try {
    const [row] = await dbClient.insert(schema.kbPage).values(values).returning();

    if (!row) {
      throw new Error('Insert returned no row');
    }

    return row;
  } catch (error) {
    console.error('createKbPage error:', error);
    throw new Error('Failed to create page');
  }
}

export async function listKbPageTemplates(organizationId: string): Promise<KbPageListRow[]> {
  try {
    return db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          eq(schema.kbPage.origin, 'organization'),
          eq(schema.kbPage.isTemplate, true),
          isNull(schema.kbPage.deletedAt)
        )
      )
      .orderBy(desc(schema.kbPage.updatedAt));
  } catch (error) {
    console.error('listKbPageTemplates error:', error);
    throw new Error('Failed to list page templates');
  }
}

export async function updateKbPage(
  kbPageId: string,
  values: Partial<
    Pick<
      TKbPage,
      | 'title'
      | 'content'
      | 'plainText'
      | 'videoAnchors'
      | 'visibility'
      | 'slug'
      | 'isPinned'
      | 'isTemplate'
      | 'convertedCourseId'
      | 'updatedBy'
      | 'parentId'
      | 'sortOrder'
      | 'coverImageUrl'
      | 'icon'
      | 'ownerId'
      | 'spaceId'
      | 'status'
      | 'verifiedUntil'
      | 'verifiedAt'
      | 'verifiedBy'
      | 'updatedAt'
    >
  >,
  dbClient: DbOrTxClient = db
): Promise<TKbPage | null> {
  try {
    const [row] = await dbClient.update(schema.kbPage).set(values).where(eq(schema.kbPage.id, kbPageId)).returning();
    return row ?? null;
  } catch (error) {
    console.error('updateKbPage error:', error);
    throw new Error('Failed to update page');
  }
}

export async function softDeleteKbPage(kbPageId: string): Promise<TKbPage | null> {
  try {
    const [row] = await db
      .update(schema.kbPage)
      .set({ deletedAt: sql`timezone('utc'::text, now())` })
      .where(eq(schema.kbPage.id, kbPageId))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('softDeleteKbPage error:', error);
    throw new Error('Failed to delete page');
  }
}

export async function insertKbPageVersion(values: TNewKbPageVersion) {
  try {
    const [row] = await db.insert(schema.kbPageVersion).values(values).returning();
    return row;
  } catch (error) {
    console.error('insertKbPageVersion error:', error);
    throw new Error('Failed to insert page version');
  }
}

export async function getKbPageVersionHistory(kbPageId: string, endRange: number) {
  try {
    return db
      .select()
      .from(schema.kbPageVersion)
      .where(eq(schema.kbPageVersion.kbPageId, kbPageId))
      .orderBy(desc(schema.kbPageVersion.timestamp))
      .limit(endRange + 1);
  } catch (error) {
    console.error('getKbPageVersionHistory error:', error);
    throw new Error('Failed to get page version history');
  }
}

export async function getKbPageVersionById(kbPageId: string, versionId: number) {
  try {
    const [row] = await db
      .select()
      .from(schema.kbPageVersion)
      .where(and(eq(schema.kbPageVersion.kbPageId, kbPageId), eq(schema.kbPageVersion.id, versionId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbPageVersionById error:', error);
    throw new Error('Failed to get page version');
  }
}

export async function listPublicKbPageSlugsForOrganization(
  organizationId: string,
  excludeKbPageId?: string
): Promise<string[]> {
  try {
    const conditions = [
      eq(schema.kbPage.organizationId, organizationId),
      isNull(schema.kbPage.deletedAt),
      sql`${schema.kbPage.slug} IS NOT NULL`
    ];

    if (excludeKbPageId) {
      conditions.push(ne(schema.kbPage.id, excludeKbPageId));
    }

    const rows = await db
      .select({ slug: schema.kbPage.slug })
      .from(schema.kbPage)
      .where(and(...conditions));

    return rows.map((row) => row.slug).filter((slug): slug is string => Boolean(slug));
  } catch (error) {
    console.error('listPublicKbPageSlugsForOrganization error:', error);
    throw new Error('Failed to list public page slugs');
  }
}

/** Organization pages in a space whose verification ran out before `now`, oldest expiry first. */
export async function listKbPagesWithExpiredVerification(
  organizationId: string,
  now: string = new Date().toISOString()
): Promise<KbPageListRow[]> {
  try {
    return db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          eq(schema.kbPage.origin, 'organization'),
          eq(schema.kbPage.isTemplate, false),
          isNull(schema.kbPage.deletedAt),
          isNotNull(schema.kbPage.spaceId),
          lt(schema.kbPage.verifiedUntil, now)
        )
      )
      .orderBy(asc(schema.kbPage.verifiedUntil));
  } catch (error) {
    console.error('listKbPagesWithExpiredVerification error:', error);
    throw new Error('Failed to list pages that need review');
  }
}

export interface PublicKbPageView {
  id: string;
  slug: string;
  title: string;
  icon: string | null;
  coverImageUrl: string | null;
  content: string;
  plainText: string;
  updatedAt: string;
  ownerFullname: string | null;
  verifiedUntil: string | null;
  verifiedByFullname: string | null;
  org: {
    id: string;
    name: string;
    siteName: string | null;
    avatarUrl: string | null;
  };
}

export async function getPublicKbPageByOrgSiteAndSlug(
  siteName: string,
  kbPageSlug: string,
  scope: KbReaderScope
): Promise<PublicKbPageView | null> {
  try {
    const [row] = await db
      .select({
        id: schema.kbPage.id,
        slug: schema.kbPage.slug,
        title: schema.kbPage.title,
        icon: schema.kbPage.icon,
        coverImageUrl: schema.kbPage.coverImageUrl,
        content: schema.kbPage.content,
        plainText: schema.kbPage.plainText,
        updatedAt: schema.kbPage.updatedAt,
        ownerFullname: schema.profile.fullname,
        verifiedUntil: schema.kbPage.verifiedUntil,
        verifiedByFullname: sql<
          string | null
        >`(SELECT ${schema.profile.fullname} FROM ${schema.profile} WHERE ${schema.profile.id} = ${schema.kbPage.verifiedBy})`,
        orgId: schema.organization.id,
        orgName: schema.organization.name,
        orgSiteName: schema.organization.siteName,
        orgAvatarUrl: schema.organization.avatarUrl
      })
      .from(schema.kbPage)
      .innerJoin(schema.organization, eq(schema.kbPage.organizationId, schema.organization.id))
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .where(
        and(
          eq(schema.organization.siteName, siteName),
          eq(schema.kbPage.slug, kbPageSlug),
          kbPageReadableByReaderCondition(scope)
        )
      )
      .limit(1);

    if (!row?.slug) {
      return null;
    }

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      icon: row.icon,
      coverImageUrl: row.coverImageUrl,
      content: row.content,
      plainText: row.plainText,
      updatedAt: row.updatedAt,
      ownerFullname: row.ownerFullname,
      verifiedUntil: row.verifiedUntil,
      verifiedByFullname: row.verifiedByFullname,
      org: {
        id: row.orgId,
        name: row.orgName,
        siteName: row.orgSiteName,
        avatarUrl: row.orgAvatarUrl
      }
    };
  } catch (error) {
    console.error('getPublicKbPageByOrgSiteAndSlug error:', error);
    throw new Error('Failed to get public page');
  }
}

export type { KbPageVideoAnchor };

export type KbPageActorListFilters = {
  organizationId: string;
  userId: string;
  scope: KbReaderScope;
  spaceId?: string;
  status?: TKbPageStatus;
  verificationExpiredBefore?: string;
  inTrash?: boolean;
  limit: number;
  offset: number;
};

/**
 * Organization pages one person may list: their own pages plus the space pages their reader scope covers.
 * Pages in the trash are listed only for their owner. Pages shared one by one are not listed.
 */
function kbPageActorListCondition(filters: KbPageActorListFilters): SQL {
  const conditions: SQL[] = [
    eq(schema.kbPage.organizationId, filters.organizationId),
    eq(schema.kbPage.origin, 'organization'),
    eq(schema.kbPage.isTemplate, false)
  ];

  if (filters.inTrash) {
    conditions.push(eq(schema.kbPage.ownerId, filters.userId), isNotNull(schema.kbPage.deletedAt));
  } else {
    conditions.push(
      isNull(schema.kbPage.deletedAt),
      or(eq(schema.kbPage.ownerId, filters.userId), kbPageReadableByReaderCondition(filters.scope))!
    );
  }

  if (filters.spaceId) {
    conditions.push(eq(schema.kbPage.spaceId, filters.spaceId));
  }

  if (filters.status) {
    conditions.push(eq(schema.kbPage.status, filters.status));
  }

  if (filters.verificationExpiredBefore) {
    conditions.push(
      isNotNull(schema.kbPage.spaceId),
      lt(schema.kbPage.verifiedUntil, filters.verificationExpiredBefore)
    );
  }

  return and(...conditions)!;
}

/** One page of the organization pages a person may list, most recently updated first, with the total count. */
export async function listKbPagesForActor(
  filters: KbPageActorListFilters
): Promise<{ rows: KbPageListRow[]; total: number }> {
  try {
    const condition = kbPageActorListCondition(filters);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.kbPage)
      .where(condition);
    const rows = await db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(condition)
      .orderBy(desc(schema.kbPage.updatedAt), asc(schema.kbPage.id))
      .limit(filters.limit)
      .offset(filters.offset);

    return { rows, total: countRow?.count ?? 0 };
  } catch (error) {
    console.error('listKbPagesForActor error:', error);
    throw new Error('Failed to list pages');
  }
}

/**
 * Puts a page at `position` among the siblings of its new placement and renumbers them 0..n, keeping their current
 * order, and returns the page's final position. Siblings are the workspace pages under the same parent, or at the top
 * level of the same space (of the same owner for private pages), ordered as the sidebar shows them. The page and its
 * siblings are locked in id order first, so concurrent moves under one parent wait for each other instead of
 * deadlocking. Run it inside the transaction that saves the page's new placement.
 */
export async function placeKbPageAmongSiblings(
  kbPage: Pick<TKbPage, 'id' | 'organizationId' | 'parentId' | 'spaceId' | 'visibility' | 'ownerId'>,
  position: number,
  dbClient: DbOrTxClient
): Promise<number> {
  const placementCondition = kbPage.parentId
    ? eq(schema.kbPage.parentId, kbPage.parentId)
    : and(
        isNull(schema.kbPage.parentId),
        kbPage.spaceId
          ? eq(schema.kbPage.spaceId, kbPage.spaceId)
          : and(
              isNull(schema.kbPage.spaceId),
              eq(schema.kbPage.visibility, kbPage.visibility),
              eq(schema.kbPage.ownerId, kbPage.ownerId)
            )
      );
  const siblingCondition = and(
    eq(schema.kbPage.organizationId, kbPage.organizationId),
    eq(schema.kbPage.origin, 'organization'),
    eq(schema.kbPage.isTemplate, false),
    isNull(schema.kbPage.deletedAt),
    ne(schema.kbPage.id, kbPage.id),
    placementCondition
  );

  try {
    await dbClient
      .select({ id: schema.kbPage.id })
      .from(schema.kbPage)
      .where(or(eq(schema.kbPage.id, kbPage.id), siblingCondition))
      .orderBy(asc(schema.kbPage.id))
      .for('update');

    const siblings = await dbClient
      .select({ id: schema.kbPage.id, sortOrder: schema.kbPage.sortOrder })
      .from(schema.kbPage)
      .where(siblingCondition)
      .orderBy(asc(schema.kbPage.sortOrder), desc(schema.kbPage.updatedAt));

    const insertAt = Math.min(Math.max(position, 0), siblings.length);
    const ordered = [...siblings.slice(0, insertAt), { id: kbPage.id, sortOrder: -1 }, ...siblings.slice(insertAt)];

    for (const [index, sibling] of ordered.entries()) {
      if (sibling.sortOrder === index) continue;

      await dbClient.update(schema.kbPage).set({ sortOrder: index }).where(eq(schema.kbPage.id, sibling.id));
    }

    return insertAt;
  } catch (error) {
    console.error('placeKbPageAmongSiblings error:', error);
    throw new Error('Failed to reorder pages');
  }
}
