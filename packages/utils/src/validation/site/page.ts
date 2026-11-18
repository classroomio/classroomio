import * as z from 'zod';

import { SITE_PAGE_ACCESS_VALUES, SITE_PAGE_KIND_VALUES, isReservedSiteSlug } from '../../constants/site';
import { ZSitePageDocument } from './document';
import { isSitePagePath } from './link';
import { ZSiteImage } from './shared';

export const SITE_PAGE_TITLE_MAX_LENGTH = 120;
export const SITE_REDIRECTS_MAX = 500;
export const SITE_PUBLISH_PAGES_MAX = 60;

export const ZSitePageSlug = z
  .string()
  .refine(isSitePagePath, { message: 'Slug must be one or more lowercase path segments separated by /' })
  .refine((slug) => !isReservedSiteSlug(slug), { message: 'This slug is reserved by the platform' });

export const ZSitePageSeo = z.object({
  title: z.string().max(70).optional(),
  description: z.string().max(320).optional(),
  ogImage: ZSiteImage.optional(),
  noindex: z.boolean().optional(),
  canonicalUrl: z
    .string()
    .max(2048)
    .refine((value) => /^https:\/\//i.test(value.trim()), { message: 'Canonical URL must start with https://' })
    .optional()
});
export type TSitePageSeo = z.infer<typeof ZSitePageSeo>;

export const ZSitePageSettings = z.object({
  title: z.string().trim().min(1).max(SITE_PAGE_TITLE_MAX_LENGTH),
  slug: ZSitePageSlug,
  seo: ZSitePageSeo.default({}),
  showInNav: z.boolean().default(false),
  access: z.enum(SITE_PAGE_ACCESS_VALUES).default('public')
});
export type TSitePageSettings = z.infer<typeof ZSitePageSettings>;

export const ZSitePageKind = z.enum(SITE_PAGE_KIND_VALUES);

export const ZSaveSitePageDraft = z.object({
  document: ZSitePageDocument,
  expectedVersion: z.number().int().min(1)
});
export type TSaveSitePageDraft = z.infer<typeof ZSaveSitePageDraft>;

export const ZCreateSitePage = ZSitePageSettings.extend({
  source: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('blank') }),
      z.object({ kind: z.literal('duplicate'), pageId: z.uuid() })
    ])
    .default({ kind: 'blank' })
});
export type TCreateSitePage = z.infer<typeof ZCreateSitePage>;

export const ZUpdateSitePageSettings = z.object({
  title: ZSitePageSettings.shape.title.optional(),
  slug: ZSitePageSlug.optional(),
  seo: ZSitePageSeo.optional(),
  showInNav: z.boolean().optional(),
  access: z.enum(SITE_PAGE_ACCESS_VALUES).optional(),
  createRedirect: z.boolean().default(false)
});
export type TUpdateSitePageSettings = z.infer<typeof ZUpdateSitePageSettings>;

export const ZPublishSite = z.object({
  pageIds: z.array(z.uuid()).min(1).max(SITE_PUBLISH_PAGES_MAX).optional(),
  label: z.string().trim().min(1).max(120).optional()
});
export type TPublishSite = z.infer<typeof ZPublishSite>;

export const ZRestoreSiteRevision = z.object({
  pageIds: z.array(z.uuid()).min(1).max(SITE_PUBLISH_PAGES_MAX).optional()
});
export type TRestoreSiteRevision = z.infer<typeof ZRestoreSiteRevision>;

export const ZSiteRedirect = z.object({
  fromPath: z
    .string()
    .max(300)
    .regex(/^\/[A-Za-z0-9\-._~/]+$/, { message: 'From path must start with / and use URL-safe characters' })
    .refine((path) => !isReservedSiteSlug(path), { message: 'This path is reserved by the platform' }),
  toPath: z
    .string()
    .max(2048)
    .refine((path) => (/^\/(?!\/)/.test(path) || /^https:\/\//i.test(path)) && !/[\s\\]/.test(path), {
      message: 'To path must be a path on this site or an https URL'
    }),
  permanent: z.boolean().default(true)
});
export type TSiteRedirect = z.infer<typeof ZSiteRedirect>;

export const ZReplaceSiteRedirects = z
  .object({
    redirects: z.array(ZSiteRedirect).max(SITE_REDIRECTS_MAX)
  })
  .superRefine((body, ctx) => {
    const seenPaths = new Set<string>();

    body.redirects.forEach((redirect, index) => {
      if (seenPaths.has(redirect.fromPath)) {
        ctx.addIssue({ code: 'custom', path: ['redirects', index, 'fromPath'], message: 'Duplicate from path' });
      }

      seenPaths.add(redirect.fromPath);
    });
  });
export type TReplaceSiteRedirects = z.infer<typeof ZReplaceSiteRedirects>;

export const ZCreateSitePreviewToken = z.object({
  pageId: z.uuid()
});
export type TCreateSitePreviewToken = z.infer<typeof ZCreateSitePreviewToken>;
