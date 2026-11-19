import * as z from 'zod';

import { SITE_POSTS_DEFAULT_HOME_PATH, SITE_POST_STATUS_VALUES } from '../../constants/site';
import { ZSlug } from '../shared/slug';
import { ZSitePageSeo, ZSitePageSlug } from './page';
import { ZSiteImage } from './shared';

export const SITE_POST_TITLE_MAX_LENGTH = 200;
export const SITE_POST_EXCERPT_MAX_LENGTH = 320;
export const SITE_POST_BODY_MAX_LENGTH = 200_000;
export const SITE_POST_TAGS_MAX = 8;
export const SITE_POST_RELATED_LIMIT = 3;
export const SITE_POST_WORDS_PER_MINUTE = 220;
export const SITE_POST_SEARCH_MAX_LENGTH = 100;

const ZPositiveIntQuery = (max: number, fallback: string) =>
  z.string().default(fallback).transform(Number).pipe(z.number().int().min(1).max(max));

export const ZSitePostStatus = z.enum(SITE_POST_STATUS_VALUES);

export const ZSitePostContent = z.object({
  title: z.string().trim().min(1).max(SITE_POST_TITLE_MAX_LENGTH),
  slug: ZSlug,
  excerpt: z.string().trim().max(SITE_POST_EXCERPT_MAX_LENGTH).default(''),
  cover: ZSiteImage.nullable().default(null),
  body: z.string().max(SITE_POST_BODY_MAX_LENGTH).default(''),
  seo: ZSitePageSeo.default({}),
  tagIds: z.array(z.uuid()).max(SITE_POST_TAGS_MAX).default([]),
  authorProfileId: z.uuid().nullable().default(null)
});
export type TSitePostContent = z.infer<typeof ZSitePostContent>;

export const ZCreateSitePost = ZSitePostContent.extend({
  slug: ZSlug.optional()
});
export type TCreateSitePost = z.infer<typeof ZCreateSitePost>;

export const ZUpdateSitePost = ZSitePostContent;
export type TUpdateSitePost = z.infer<typeof ZUpdateSitePost>;

export const ZPublishSitePostInput = z.object({
  publishAt: z.iso.datetime({ offset: true }).optional()
});
export type TPublishSitePostInput = z.infer<typeof ZPublishSitePostInput>;

export const ZSitePostParam = z.object({ postId: z.uuid() });

export const ZListSitePostsQuery = z.object({
  status: ZSitePostStatus.optional(),
  q: z.string().trim().max(SITE_POST_SEARCH_MAX_LENGTH).optional(),
  tag: ZSlug.optional(),
  page: ZPositiveIntQuery(10_000, '1'),
  limit: ZPositiveIntQuery(100, '20')
});
export type TListSitePostsQuery = z.infer<typeof ZListSitePostsQuery>;

export const ZUpdateSitePostsSettings = z.object({
  homePath: ZSitePageSlug
});
export type TUpdateSitePostsSettings = z.infer<typeof ZUpdateSitePostsSettings>;

export const ZReplaceSitePostBlockItems = z.object({
  postIds: z.array(z.uuid()).max(24)
});
export type TReplaceSitePostBlockItems = z.infer<typeof ZReplaceSitePostBlockItems>;

/**
 * The path a site's posts live under: the page that hosts the Posts listing, `blog` until the owner picks another.
 * Posts render at `/<home path>/<post slug>`.
 */
export function getSitePostsHomePath(chrome: { posts?: { homePath?: string } } | null | undefined): string {
  return chrome?.posts?.homePath || SITE_POSTS_DEFAULT_HOME_PATH;
}

export function buildSitePostPath(homePath: string, slug: string): string {
  return `/${homePath}/${slug}`;
}

/**
 * The post slug when `path` (no leading or trailing slash) is exactly one segment below `homePath`, otherwise null.
 */
export function matchSitePostPath(homePath: string, path: string): string | null {
  const prefix = `${homePath}/`;

  if (!path.startsWith(prefix)) return null;

  const slug = path.slice(prefix.length);

  return ZSlug.safeParse(slug).success ? slug : null;
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' '
};

/**
 * The visible text of sanitised post HTML, for word counts and excerpts.
 */
export function getSitePostPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Words in post HTML: whitespace-separated tokens left after tags are removed. The listing queries count words in SQL
 * with the same rule, so a card and its post page show the same read time.
 */
export function countSitePostWords(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ').trim();

  return text ? text.split(/\s+/).length : 0;
}

/**
 * Whole minutes to read `wordCount` words, at least 1. Computed whenever a post is shown, never stored.
 */
export function readMinutesFromWordCount(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / SITE_POST_WORDS_PER_MINUTE));
}

export function estimateSitePostReadMinutes(html: string): number {
  return readMinutesFromWordCount(countSitePostWords(html));
}
