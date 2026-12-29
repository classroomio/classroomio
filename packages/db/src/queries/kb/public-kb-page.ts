import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import { resolveSlugCollision, slugifyTitle } from '@cio/utils/validation/shared';
import {
  getPublicKbPageByOrgSiteAndSlug,
  listPublicKbPageSlugsForOrganization,
  type PublicKbPageView
} from './kb-page';
import { kbPageReadableByReaderCondition, kbReaderSpaceVisibilities, type KbReaderScope } from './reader-scope';

export type PublicKbPageBreadcrumb = {
  title: string;
  slug: string;
};

export type PublicKbPageOutlineItem = {
  id: string;
  parentId: string | null;
  title: string;
  slug: string;
  sortOrder: number;
  depth: number;
};

export type PublicKbPageChildItem = {
  id: string;
  title: string;
  slug: string;
  sortOrder: number;
};

export interface PublicKbPagePageView extends PublicKbPageView {
  parentId: string | null;
  spaceId: string | null;
  rootTitle: string;
  rootSlug: string;
  breadcrumbs: PublicKbPageBreadcrumb[];
  children: PublicKbPageChildItem[];
  outline: PublicKbPageOutlineItem[];
}

type PublicKbPageRow = {
  id: string;
  parentId: string | null;
  spaceId: string | null;
  title: string;
  slug: string;
  sortOrder: number;
  icon: string | null;
  excerpt: string;
  updatedAt: string;
};

export type PublicKbSitePage = PublicKbPageRow;

export type PublicKbSiteSpace = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  visibility: 'team' | 'members' | 'anyone';
  sortOrder: number;
};

export type PublicKbSiteView = {
  readerScope: KbReaderScope;
  hiddenMemberPageCount: number;
  spaces: PublicKbSiteSpace[];
  org: {
    id: string;
    name: string;
    siteName: string | null;
    avatarUrl: string | null;
    landingTheme: string | null;
    kbSite: unknown;
  };
  pages: PublicKbSitePage[];
};

const PUBLIC_KB_PAGE_EXCERPT_LENGTH = 160;

export async function listPublicKbPageRowsForOrganization(
  organizationId: string,
  scope: KbReaderScope
): Promise<PublicKbPageRow[]> {
  const rows = await db
    .select({
      id: schema.kbPage.id,
      parentId: schema.kbPage.parentId,
      spaceId: schema.kbPage.spaceId,
      title: schema.kbPage.title,
      slug: schema.kbPage.slug,
      sortOrder: schema.kbPage.sortOrder,
      icon: schema.kbPage.icon,
      excerpt: sql<string>`left(${schema.kbPage.plainText}, ${PUBLIC_KB_PAGE_EXCERPT_LENGTH})`,
      updatedAt: schema.kbPage.updatedAt
    })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, organizationId),
        kbPageReadableByReaderCondition(scope),
        sql`${schema.kbPage.slug} IS NOT NULL`
      )
    );

  return rows
    .filter((row): row is PublicKbPageRow => Boolean(row.slug))
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      spaceId: row.spaceId,
      title: row.title,
      slug: row.slug!,
      sortOrder: row.sortOrder,
      icon: row.icon,
      excerpt: row.excerpt ?? '',
      updatedAt: row.updatedAt
    }));
}

function findRootId(rows: Map<string, PublicKbPageRow>, kbPageId: string): string | null {
  let current: string | null = kbPageId;
  const visited = new Set<string>();

  while (current) {
    if (visited.has(current)) {
      return null;
    }

    visited.add(current);

    const row = rows.get(current);
    if (!row) {
      return null;
    }

    if (!row.parentId || !rows.has(row.parentId)) {
      return row.id;
    }

    current = row.parentId;
  }

  return null;
}

function buildBreadcrumbs(
  rows: Map<string, PublicKbPageRow>,
  rootId: string,
  kbPageId: string
): PublicKbPageBreadcrumb[] {
  const chain: PublicKbPageBreadcrumb[] = [];
  let current: string | null = kbPageId;
  const visited = new Set<string>();

  while (current) {
    if (visited.has(current)) {
      break;
    }

    visited.add(current);

    const row = rows.get(current);
    if (!row) {
      break;
    }

    chain.unshift({ title: row.title, slug: row.slug });

    if (current === rootId) {
      break;
    }

    current = row.parentId;
  }

  return chain;
}

function isDescendantOfRoot(rows: Map<string, PublicKbPageRow>, rootId: string, kbPageId: string): boolean {
  if (kbPageId === rootId) {
    return true;
  }

  let current: string | null = kbPageId;
  const visited = new Set<string>();

  while (current) {
    if (current === rootId) {
      return true;
    }

    if (visited.has(current)) {
      return false;
    }

    visited.add(current);
    current = rows.get(current)?.parentId ?? null;
  }

  return false;
}

function flattenOutline(rows: Map<string, PublicKbPageRow>, rootId: string): PublicKbPageOutlineItem[] {
  const childrenByParent = new Map<string, PublicKbPageRow[]>();

  for (const row of rows.values()) {
    if (!isDescendantOfRoot(rows, rootId, row.id)) {
      continue;
    }

    const key = row.parentId ?? '';
    const bucket = childrenByParent.get(key) ?? [];
    bucket.push(row);
    childrenByParent.set(key, bucket);
  }

  for (const bucket of childrenByParent.values()) {
    bucket.sort((left, right) => left.sortOrder - right.sortOrder || left.title.localeCompare(right.title));
  }

  const outline: PublicKbPageOutlineItem[] = [];

  const visit = (kbPageId: string, depth: number) => {
    const row = rows.get(kbPageId);

    if (!row) {
      return;
    }

    outline.push({
      id: row.id,
      parentId: row.parentId,
      title: row.title,
      slug: row.slug,
      sortOrder: row.sortOrder,
      depth
    });

    const children = childrenByParent.get(kbPageId) ?? [];

    for (const child of children) {
      visit(child.id, depth + 1);
    }
  };

  visit(rootId, 0);

  return outline;
}

export async function ensurePublicSlugsForSubtree(organizationId: string, rootKbPageId: string): Promise<void> {
  const takenSlugs = new Set(await listPublicKbPageSlugsForOrganization(organizationId));
  const queue = [rootKbPageId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;

    const children = await db
      .select({
        id: schema.kbPage.id,
        title: schema.kbPage.title,
        slug: schema.kbPage.slug
      })
      .from(schema.kbPage)
      .where(and(eq(schema.kbPage.parentId, currentId), isNull(schema.kbPage.deletedAt)));

    for (const child of children) {
      if (!child.slug) {
        const nextSlug = resolveSlugCollision(slugifyTitle(child.title), Array.from(takenSlugs));
        takenSlugs.add(nextSlug);

        await db
          .update(schema.kbPage)
          .set({ slug: nextSlug, updatedAt: new Date().toISOString() })
          .where(eq(schema.kbPage.id, child.id));
      } else {
        takenSlugs.add(child.slug);
      }

      queue.push(child.id);
    }
  }
}

export async function getPublicKbPagePageByOrgSiteAndSlug(
  siteName: string,
  kbPageSlug: string,
  scope: KbReaderScope
): Promise<PublicKbPagePageView | null> {
  const kbPage = await getPublicKbPageByOrgSiteAndSlug(siteName, kbPageSlug, scope);

  if (!kbPage) {
    return null;
  }

  const [meta] = await db
    .select({
      id: schema.kbPage.id,
      parentId: schema.kbPage.parentId,
      spaceId: schema.kbPage.spaceId,
      organizationId: schema.kbPage.organizationId
    })
    .from(schema.kbPage)
    .where(eq(schema.kbPage.id, kbPage.id))
    .limit(1);

  if (!meta) {
    return null;
  }

  const rowsList = await listPublicKbPageRowsForOrganization(meta.organizationId, scope);
  const rows = new Map(rowsList.map((row) => [row.id, row]));

  if (!rows.has(kbPage.id)) {
    rows.set(kbPage.id, {
      id: kbPage.id,
      parentId: meta.parentId,
      spaceId: meta.spaceId,
      title: kbPage.title,
      slug: kbPage.slug,
      sortOrder: 0,
      icon: kbPage.icon,
      excerpt: '',
      updatedAt: kbPage.updatedAt
    });
  }

  const rootId = findRootId(rows, kbPage.id);

  if (!rootId) {
    return null;
  }

  const root = rows.get(rootId)!;
  const breadcrumbs = buildBreadcrumbs(rows, rootId, kbPage.id);
  const outline = flattenOutline(rows, rootId);

  const children = (
    await db
      .select({
        id: schema.kbPage.id,
        title: schema.kbPage.title,
        slug: schema.kbPage.slug,
        sortOrder: schema.kbPage.sortOrder
      })
      .from(schema.kbPage)
      .where(
        and(
          eq(schema.kbPage.parentId, kbPage.id),
          kbPageReadableByReaderCondition(scope),
          sql`${schema.kbPage.slug} IS NOT NULL`
        )
      )
      .orderBy(schema.kbPage.sortOrder)
  )
    .filter((row): row is PublicKbPageChildItem => Boolean(row.slug))
    .map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug!,
      sortOrder: row.sortOrder
    }));

  return {
    ...kbPage,
    parentId: meta.parentId,
    spaceId: meta.spaceId,
    rootTitle: root.title,
    rootSlug: root.slug,
    breadcrumbs,
    children,
    outline
  };
}

/**
 * Loads everything the public help center needs before a page is opened: the org's branding, its
 * stored site settings and every public page. A public page whose parent is not public is a root.
 */
export async function getOrganizationIdBySiteName(siteName: string): Promise<string | null> {
  const [org] = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(eq(schema.organization.siteName, siteName))
    .limit(1);

  return org?.id ?? null;
}

export async function getPublicKbSiteByOrgSiteName(
  siteName: string,
  scope: KbReaderScope
): Promise<PublicKbSiteView | null> {
  const [org] = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      siteName: schema.organization.siteName,
      avatarUrl: schema.organization.avatarUrl,
      settings: schema.organization.settings,
      landingpage: schema.organization.landingpage
    })
    .from(schema.organization)
    .where(eq(schema.organization.siteName, siteName))
    .limit(1);

  if (!org) {
    return null;
  }

  const rows = await listPublicKbPageRowsForOrganization(org.id, scope);
  const spaces = await db
    .select({
      id: schema.kbSpace.id,
      name: schema.kbSpace.name,
      slug: schema.kbSpace.slug,
      icon: schema.kbSpace.icon,
      visibility: schema.kbSpace.visibility,
      sortOrder: schema.kbSpace.sortOrder
    })
    .from(schema.kbSpace)
    .where(
      and(
        eq(schema.kbSpace.organizationId, org.id),
        inArray(schema.kbSpace.visibility, kbReaderSpaceVisibilities(scope))
      )
    )
    .orderBy(schema.kbSpace.sortOrder);
  const hiddenMemberPageCount = scope === 'anonymous' ? await countMemberOnlyKbPages(org.id) : 0;
  const publicIds = new Set(rows.map((row) => row.id));
  const pages = rows.map((row) => ({
    ...row,
    parentId: row.parentId && publicIds.has(row.parentId) ? row.parentId : null
  }));
  const landingTheme = (org.landingpage as { theme?: unknown } | null)?.theme;

  return {
    readerScope: scope,
    hiddenMemberPageCount,
    spaces,
    org: {
      id: org.id,
      name: org.name,
      siteName: org.siteName,
      avatarUrl: org.avatarUrl,
      landingTheme: typeof landingTheme === 'string' ? landingTheme : null,
      kbSite: org.settings?.kb?.site ?? null
    },
    pages
  };
}

/** Published pages only signed-in members can read, so the help site can tell visitors to sign in. */
async function countMemberOnlyKbPages(organizationId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.kbPage)
    .innerJoin(schema.kbSpace, eq(schema.kbSpace.id, schema.kbPage.spaceId))
    .where(
      and(
        eq(schema.kbPage.organizationId, organizationId),
        eq(schema.kbSpace.visibility, 'members'),
        kbPageReadableByReaderCondition('member')
      )
    );

  return row?.count ?? 0;
}

/** Gives a page a help-site slug if it has none, so publishing a page makes it reachable. */
export async function ensureKbPageSlug(organizationId: string, kbPageId: string): Promise<void> {
  const [row] = await db
    .select({ title: schema.kbPage.title, slug: schema.kbPage.slug })
    .from(schema.kbPage)
    .where(eq(schema.kbPage.id, kbPageId))
    .limit(1);

  if (!row || row.slug) {
    return;
  }

  const takenSlugs = await listPublicKbPageSlugsForOrganization(organizationId, kbPageId);
  const slug = resolveSlugCollision(slugifyTitle(row.title), takenSlugs);

  await db.update(schema.kbPage).set({ slug }).where(eq(schema.kbPage.id, kbPageId));
}

/** Gives every published page in a space a slug, for when the space opens to members or anyone. */
export async function ensureKbSpaceSlugs(organizationId: string, spaceId: string): Promise<void> {
  const rows = await db
    .select({ id: schema.kbPage.id })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.spaceId, spaceId),
        eq(schema.kbPage.status, 'published'),
        isNull(schema.kbPage.deletedAt),
        sql`${schema.kbPage.slug} IS NULL`
      )
    );

  for (const row of rows) {
    await ensureKbPageSlug(organizationId, row.id);
  }
}

/** Whether an anonymous visitor can read at least one published help page of the organization. */
export async function organizationHasPublicKbPage(organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.kbPage.id })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, organizationId),
        kbPageReadableByReaderCondition('anonymous'),
        isNotNull(schema.kbPage.slug)
      )
    )
    .limit(1);

  return Boolean(row);
}
