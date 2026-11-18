import * as z from 'zod';

import { SITE_PAGE_ACCESS_VALUES } from '../../constants/site';
import { ZSiteChrome } from './chrome';
import { ZSitePageDocument } from './document';
import { ZSitePageKind, ZSitePageSeo, ZSiteRedirect } from './page';
import { ZSiteTheme } from './theme';

export const SITE_SNAPSHOT_VERSION = 1;

const ZSiteSnapshotPageMeta = z.object({
  id: z.uuid(),
  kind: ZSitePageKind,
  slug: z.string().max(200),
  title: z.string(),
  seo: ZSitePageSeo,
  showInNav: z.boolean(),
  access: z.enum(SITE_PAGE_ACCESS_VALUES)
});

export const ZSiteSnapshotPage = ZSiteSnapshotPageMeta.extend({
  document: ZSitePageDocument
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
  document: ZSitePageDocument.optional()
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
