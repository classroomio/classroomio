import * as z from 'zod';

import { ZSlug } from '../shared/slug';
import { SITE_PICKED_ITEMS_MAX } from './data-query';
import { SITE_FORM_FIELDS_MAX } from './blocks/form';
import { ZSiteItemId } from './shared';

const ZPositiveIntQuery = (max: number, fallback: string) =>
  z.string().default(fallback).transform(Number).pipe(z.number().int().min(1).max(max));

export const SITE_FORM_HONEYPOT_FIELD = 'cio_website';
export const SITE_FORM_FIELD_VALUE_MAX_LENGTH = 5000;
export const SITE_FORM_BODY_MAX_BYTES = 32 * 1024;
export const SITE_FORM_SUBMISSIONS_EXPORT_MAX_ROWS = 10_000;
export const SITE_PATH_QUERY_MAX_LENGTH = 300;

export const ZSitePageParam = z.object({ pageId: z.uuid() });

export const ZSiteBlockItemsParam = z.object({ pageId: z.uuid(), blockId: ZSiteItemId });

export const ZSiteRevisionParam = z.object({ revisionId: z.uuid() });

export const ZReplaceSiteBlockItems = z.object({
  courseIds: z.array(z.uuid()).max(SITE_PICKED_ITEMS_MAX)
});
export type TReplaceSiteBlockItems = z.infer<typeof ZReplaceSiteBlockItems>;

export const ZListSiteRevisionsQuery = z.object({
  page: ZPositiveIntQuery(10_000, '1'),
  limit: ZPositiveIntQuery(100, '20')
});
export type TListSiteRevisionsQuery = z.infer<typeof ZListSiteRevisionsQuery>;

export const ZListSiteFormSubmissionsQuery = z.object({
  pageId: z.uuid().optional(),
  blockId: ZSiteItemId.optional(),
  page: ZPositiveIntQuery(10_000, '1'),
  limit: ZPositiveIntQuery(100, '20')
});
export type TListSiteFormSubmissionsQuery = z.infer<typeof ZListSiteFormSubmissionsQuery>;

export const ZExportSiteFormSubmissionsQuery = ZListSiteFormSubmissionsQuery.pick({ pageId: true, blockId: true });
export type TExportSiteFormSubmissionsQuery = z.infer<typeof ZExportSiteFormSubmissionsQuery>;

const ZPublicSiteOrgQuery = z.object({
  siteName: z.string().trim().min(1).max(63).optional(),
  organizationId: z.uuid().optional()
});

function hasExactlyOneOrg(query: { siteName?: string; organizationId?: string }) {
  return Number(Boolean(query.siteName)) + Number(Boolean(query.organizationId)) === 1;
}

const exactlyOneOrgMessage = { message: 'Pass either siteName or organizationId' };

export const ZPublicSitePageQuery = ZPublicSiteOrgQuery.extend({
  path: z
    .string()
    .max(SITE_PATH_QUERY_MAX_LENGTH)
    .regex(/^[A-Za-z0-9\-._~/]*$/, { message: 'Path contains unsupported characters' })
    .default('')
}).refine(hasExactlyOneOrg, exactlyOneOrgMessage);
export type TPublicSitePageQuery = z.infer<typeof ZPublicSitePageQuery>;

export const ZPublicSitePostQuery = ZPublicSiteOrgQuery.extend({ slug: ZSlug }).refine(
  hasExactlyOneOrg,
  exactlyOneOrgMessage
);
export type TPublicSitePostQuery = z.infer<typeof ZPublicSitePostQuery>;

export const ZSitePostPreviewQuery = z.object({
  postId: z.uuid(),
  token: z.string().min(1).max(1024)
});
export type TSitePostPreviewQuery = z.infer<typeof ZSitePostPreviewQuery>;

export const ZPublicSiteCourseSlug = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9\-._~]+$/, { message: 'Course slug contains unsupported characters' });

export const ZPublicSiteCourseQuery = ZPublicSiteOrgQuery.extend({ slug: ZPublicSiteCourseSlug }).refine(
  hasExactlyOneOrg,
  exactlyOneOrgMessage
);
export type TPublicSiteCourseQuery = z.infer<typeof ZPublicSiteCourseQuery>;

export const ZPublicSiteCourseEnrollmentQuery = z.object({ organizationId: z.uuid(), slug: ZPublicSiteCourseSlug });
export type TPublicSiteCourseEnrollmentQuery = z.infer<typeof ZPublicSiteCourseEnrollmentQuery>;

export const ZPublicSiteSitemapQuery = ZPublicSiteOrgQuery.refine(hasExactlyOneOrg, exactlyOneOrgMessage);
export type TPublicSiteSitemapQuery = z.infer<typeof ZPublicSiteSitemapQuery>;

export const ZSitePreviewQuery = z.object({
  pageId: z.uuid(),
  token: z.string().min(1).max(1024)
});
export type TSitePreviewQuery = z.infer<typeof ZSitePreviewQuery>;

export const ZPublicSiteFormParam = z.object({ pageId: z.uuid(), blockId: ZSiteItemId });

export const ZSubmitSiteForm = z.object({
  fields: z
    .record(z.string().min(1).max(64), z.union([z.string().max(SITE_FORM_FIELD_VALUE_MAX_LENGTH), z.boolean()]))
    .refine((fields) => Object.keys(fields).length <= SITE_FORM_FIELDS_MAX, {
      message: `A form has at most ${SITE_FORM_FIELDS_MAX} fields`
    }),
  [SITE_FORM_HONEYPOT_FIELD]: z.string().max(200).optional()
});
export type TSubmitSiteForm = z.infer<typeof ZSubmitSiteForm>;

export const SITE_PUBLISH_CHECK_CODES = [
  'BROKEN_PAGE_LINK',
  'BROKEN_COURSE_LINK',
  'BROKEN_POST_LINK',
  'BROKEN_ANCHOR_LINK',
  'MISSING_ALT_TEXT',
  'FORM_WITHOUT_FIELDS',
  'FORM_FIELD_INCOMPLETE',
  'PLAN_GATED_BLOCK',
  'PLAN_GATED_THEME',
  'PLAN_GATED_PAGES',
  'EMPTY_SEO_DESCRIPTION',
  'PICKED_COURSE_UNAVAILABLE',
  'PICKED_POST_UNAVAILABLE',
  'POSTS_HOME_MISSING',
  'FORM_WITHOUT_RECIPIENT'
] as const;
export type TSitePublishCheckCode = (typeof SITE_PUBLISH_CHECK_CODES)[number];

export type TSitePublishCheck = {
  code: TSitePublishCheckCode;
  pageId: string | null;
  blockId: string | null;
  detail: string | null;
};

export type TSitePublishChecks = {
  errors: TSitePublishCheck[];
  warnings: TSitePublishCheck[];
};
