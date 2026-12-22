import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import { resolveSlugCollision, slugifyTitle } from '@cio/utils/validation/shared';
import {
  getPublicKbPageByOrgSiteAndSlug,
  listPublicKbPageSlugsForOrganization,
  type PublicKbPageView
} from './kb-page';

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
  rootTitle: string;
  rootSlug: string;
  breadcrumbs: PublicKbPageBreadcrumb[];
  children: PublicKbPageChildItem[];
  outline: PublicKbPageOutlineItem[];
}

type PublicKbPageRow = {
  id: string;
  parentId: string | null;
  title: string;
  slug: string;
  sortOrder: number;
  icon: string | null;
  excerpt: string;
};

export type PublicKbSitePage = PublicKbPageRow;

export type PublicKbSiteView = {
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

async function listPublicKbPageRowsForOrganization(organizationId: string): Promise<PublicKbPageRow[]> {
  const rows = await db
    .select({
      id: schema.kbPage.id,
      parentId: schema.kbPage.parentId,
      title: schema.kbPage.title,
      slug: schema.kbPage.slug,
      sortOrder: schema.kbPage.sortOrder,
      icon: schema.kbPage.icon,
      excerpt: sql<string>`left(${schema.kbPage.plainText}, ${PUBLIC_KB_PAGE_EXCERPT_LENGTH})`
    })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, organizationId),
        eq(schema.kbPage.visibility, 'public'),
        eq(schema.kbPage.origin, 'organization'),
        eq(schema.kbPage.isTemplate, false),
        isNull(schema.kbPage.deletedAt),
        sql`${schema.kbPage.slug} IS NOT NULL`
      )
    );

  return rows
    .filter((row): row is PublicKbPageRow => Boolean(row.slug))
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      title: row.title,
      slug: row.slug!,
      sortOrder: row.sortOrder,
      icon: row.icon,
      excerpt: row.excerpt ?? ''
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
  kbPageSlug: string
): Promise<PublicKbPagePageView | null> {
  const kbPage = await getPublicKbPageByOrgSiteAndSlug(siteName, kbPageSlug);

  if (!kbPage) {
    return null;
  }

  const [meta] = await db
    .select({
      id: schema.kbPage.id,
      parentId: schema.kbPage.parentId,
      organizationId: schema.kbPage.organizationId
    })
    .from(schema.kbPage)
    .where(eq(schema.kbPage.id, kbPage.id))
    .limit(1);

  if (!meta) {
    return null;
  }

  const rowsList = await listPublicKbPageRowsForOrganization(meta.organizationId);
  const rows = new Map(rowsList.map((row) => [row.id, row]));

  if (!rows.has(kbPage.id)) {
    rows.set(kbPage.id, {
      id: kbPage.id,
      parentId: meta.parentId,
      title: kbPage.title,
      slug: kbPage.slug,
      sortOrder: 0,
      icon: kbPage.icon,
      excerpt: ''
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
          eq(schema.kbPage.visibility, 'public'),
          isNull(schema.kbPage.deletedAt),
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

export async function getPublicKbSiteByOrgSiteName(siteName: string): Promise<PublicKbSiteView | null> {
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

  const rows = await listPublicKbPageRowsForOrganization(org.id);
  const publicIds = new Set(rows.map((row) => row.id));
  const pages = rows.map((row) => ({
    ...row,
    parentId: row.parentId && publicIds.has(row.parentId) ? row.parentId : null
  }));
  const landingTheme = (org.landingpage as { theme?: unknown } | null)?.theme;

  return {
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
