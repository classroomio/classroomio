import * as z from 'zod';

import { isAllowedHref } from '../shared/safe-href';
import { SLUG_REGEX, ZCourseSlug, ZSlug } from '../shared/slug';

export const SITE_LINK_KINDS = ['page', 'course', 'post', 'url', 'anchor', 'email', 'tel'] as const;
export type TSiteLinkKind = (typeof SITE_LINK_KINDS)[number];

export const SITE_PAGE_PATH_MAX_LENGTH = 200;
export const SITE_PAGE_PATH_MAX_SEGMENTS = 5;

/**
 * Whether `value` is one or more kebab-case segments joined by `/`, for example
 * `bootcamps/business-analysis-bootcamp`. No leading or trailing slash.
 */
export function isSitePagePath(value: string): boolean {
  if (value.length === 0 || value.length > SITE_PAGE_PATH_MAX_LENGTH) return false;

  const segments = value.split('/');

  return segments.length <= SITE_PAGE_PATH_MAX_SEGMENTS && segments.every((segment) => SLUG_REGEX.test(segment));
}

const ZSitePageLinkValue = z
  .string()
  .max(SITE_PAGE_PATH_MAX_LENGTH)
  .refine((value) => value === '' || isSitePagePath(value), { message: 'Page link must be a page path' });

const ZSiteUrlLinkValue = z
  .string()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value.trim()) && isAllowedHref(value), {
    message: 'URL must be an http or https link'
  });

export const ZSiteLink = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('page'), value: ZSitePageLinkValue }),
  z.object({ kind: z.literal('course'), value: ZCourseSlug }),
  z.object({ kind: z.literal('post'), value: ZSlug }),
  z.object({ kind: z.literal('url'), value: ZSiteUrlLinkValue }),
  z.object({ kind: z.literal('anchor'), value: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/) }),
  z.object({ kind: z.literal('email'), value: z.email().max(254) }),
  z.object({ kind: z.literal('tel'), value: z.string().regex(/^\+?[0-9 ()\-.]{3,32}$/) })
]);
export type TSiteLink = z.infer<typeof ZSiteLink>;
