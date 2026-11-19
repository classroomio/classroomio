import * as z from 'zod';

import { SITE_PAGE_ACCESS_VALUES, SITE_SNAPSHOT_VERSION } from '../../constants/site';
import { ZSiteChrome } from './chrome';
import { ZSitePageDocument } from './document';
import { SITE_PICKED_ITEMS_MAX } from './data-query';
import { ZSiteItemId } from './shared';
import { ZSitePageKind, ZSitePageSeo, ZSiteRedirect } from './page';
import { ZSiteTheme } from './theme';

const ZSiteSnapshotPageMeta = z.object({
  id: z.uuid(),
  kind: ZSitePageKind,
  slug: z.string().max(200),
  title: z.string(),
  seo: ZSitePageSeo,
  showInNav: z.boolean(),
  access: z.enum(SITE_PAGE_ACCESS_VALUES)
});

/**
 * The hand-picked courses of each data block, as ordered course ids keyed by block id, frozen at publish time.
 */
export const ZSitePicks = z.record(ZSiteItemId, z.array(z.uuid()).max(SITE_PICKED_ITEMS_MAX));
export type TSitePicks = z.infer<typeof ZSitePicks>;

export const ZSiteSnapshotPage = ZSiteSnapshotPageMeta.extend({
  document: ZSitePageDocument,
  picks: ZSitePicks.default({})
});
export type TSiteSnapshotPage = z.infer<typeof ZSiteSnapshotPage>;

/**
 * The whole published site, read in one query by the renderer.
 */
export const ZSiteSnapshot = z.object({
  version: z.literal(SITE_SNAPSHOT_VERSION),
  publishedAt: z.string(),
  theme: ZSiteTheme,
  chrome: ZSiteChrome,
  pages: z.array(ZSiteSnapshotPage),
  redirects: z.array(ZSiteRedirect)
});
export type TSiteSnapshot = z.infer<typeof ZSiteSnapshot>;

export const ZSiteRevisionPage = ZSiteSnapshotPageMeta.extend({
  contentHash: z.string(),
  document: ZSitePageDocument.optional(),
  picks: ZSitePicks.optional()
});
export type TSiteRevisionPage = z.infer<typeof ZSiteRevisionPage>;

/**
 * What a revision stores: theme, chrome, redirects, and every page's metadata and content hash.
 * A page's document is stored only when its content changed since the previous revision.
 */
export const ZSiteRevisionSnapshot = z.object({
  version: z.literal(SITE_SNAPSHOT_VERSION),
  publishedAt: z.string(),
  theme: ZSiteTheme,
  chrome: ZSiteChrome,
  pages: z.array(ZSiteRevisionPage),
  redirects: z.array(ZSiteRedirect)
});
export type TSiteRevisionSnapshot = z.infer<typeof ZSiteRevisionSnapshot>;
