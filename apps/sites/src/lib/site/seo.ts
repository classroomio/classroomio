import {
  buildSitePostPath,
  getSitePostPlainText,
  type TPublicSiteCourse,
  type TPublicSitePagePayload,
  type TPublicSitePostPayload,
  type TSiteBlock,
  type TSiteBlockData,
  type TSiteChrome
} from '@cio/utils/validation/site';

import { listDocumentBlocks } from './document';

export interface PageMeta {
  title: string;
  description: string | undefined;
  canonical: string;
  noindex: boolean;
  ogImage: string | undefined;
  ogType?: 'website' | 'article';
  publishedTime?: string;
  modifiedTime?: string;
  ogImageAlt?: string;
  ogImageSize?: { width: number; height: number };
}

interface PostSeoInput {
  payload: TPublicSitePostPayload;
  orgName: string;
  origin: string;
}

type TOrganizationSeoInput = { payload: { chrome: TSiteChrome }; orgName: string; origin: string };

const POST_DESCRIPTION_MAX_LENGTH = 160;

interface SeoInput {
  payload: TPublicSitePagePayload & { page: NonNullable<TPublicSitePagePayload['page']> };
  orgName: string;
  origin: string;
  pathname: string;
  course?: TPublicSiteCourse | null;
}

const COURSE_OG_IMAGE_SIZE = { width: 1200, height: 630 };

export function absoluteUrl(origin: string, value: string | undefined): string | undefined {
  if (!value) return undefined;

  if (/^https?:\/\//i.test(value)) return value;

  return value.startsWith('/') ? origin + value : undefined;
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pagePath(slug: string): string {
  return slug ? '/' + slug : '/';
}

export function siteName({ payload, orgName }: Pick<TOrganizationSeoInput, 'payload' | 'orgName'>): string {
  return payload.chrome.profile.name?.trim() || orgName;
}

/**
 * Title, description, canonical URL, robots and share image of a page. The page's own SEO fields win; the site profile
 * fills what they leave empty. A page that is not found, learners-only or marked noindex is never indexable.
 */
export function buildPageMeta(input: SeoInput): PageMeta {
  const { payload, origin, pathname, course } = input;
  const { page } = payload;
  const name = siteName(input);
  const isHome = page.kind === 'HOME';

  if (course) {
    const courseImage = absoluteUrl(origin, course.bannerImage ?? undefined);

    return {
      title: course.title,
      description: course.description || undefined,
      canonical: origin + '/course/' + encodeURIComponent(course.slug),
      noindex: false,
      ogImage: courseImage,
      ...(courseImage ? { ogImageAlt: course.title, ogImageSize: COURSE_OG_IMAGE_SIZE } : {})
    };
  }

  const fallbackTitle = isHome ? name : `${page.title} | ${name}`;

  return {
    title: page.seo.title?.trim() || fallbackTitle,
    description: page.seo.description?.trim() || (isHome ? payload.chrome.profile.description : undefined),
    canonical: page.seo.canonicalUrl || origin + (payload.isNotFound ? pathname : pagePath(page.slug)),
    noindex: Boolean(page.seo.noindex) || page.access === 'learners' || payload.isNotFound,
    ogImage: absoluteUrl(origin, page.seo.ogImage?.url ?? payload.chrome.profile.logo)
  };
}

function organizationNode(input: TOrganizationSeoInput) {
  const { payload, origin } = input;
  const profile = payload.chrome.profile;
  const address = profile.address;

  return {
    '@type': 'EducationalOrganization',
    '@id': origin + '/#organization',
    name: siteName(input),
    url: origin + '/',
    ...(profile.description ? { description: profile.description } : {}),
    ...(profile.logo ? { logo: absoluteUrl(origin, profile.logo) } : {}),
    ...(profile.email ? { email: profile.email } : {}),
    ...(profile.phone ? { telephone: profile.phone } : {}),
    ...(address && Object.values(address).some(Boolean)
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(address.street ? { streetAddress: address.street } : {}),
            ...(address.locality ? { addressLocality: address.locality } : {}),
            ...(address.region ? { addressRegion: address.region } : {}),
            ...(address.postalCode ? { postalCode: address.postalCode } : {}),
            ...(address.country ? { addressCountry: address.country } : {})
          }
        }
      : {}),
    ...(profile.sameAs.length > 0 ? { sameAs: profile.sameAs } : {})
  };
}

function breadcrumbNode(input: SeoInput) {
  const { payload, origin } = input;
  const { page } = payload;
  const segments = page.slug.split('/').filter(Boolean);
  const items = [{ name: siteName(input), url: origin + '/' }];

  segments.forEach((segment, index) => {
    const isLast = index === segments.length - 1;
    const isKnownPage = payload.nav.find((entry) => entry.slug === segments.slice(0, index + 1).join('/'));
    const label = isLast ? page.title : (isKnownPage?.title ?? segment.replace(/-/g, ' '));

    items.push({ name: label, url: origin + '/' + segments.slice(0, index + 1).join('/') });
  });

  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  };
}

function courseBreadcrumbNode(input: SeoInput, course: TPublicSiteCourse) {
  const { origin } = input;
  const items = [
    { name: siteName(input), url: origin + '/' },
    { name: 'Courses', url: origin + '/courses' },
    { name: course.title, url: origin + '/course/' + encodeURIComponent(course.slug) }
  ];

  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  };
}

function courseNode(input: SeoInput, course: TPublicSiteCourse) {
  const image = absoluteUrl(input.origin, course.bannerImage ?? undefined);

  return {
    '@type': 'Course',
    name: course.title,
    description: course.description,
    provider: { '@type': 'Organization', name: input.orgName },
    url: input.origin + '/course/' + encodeURIComponent(course.slug),
    ...(image ? { image } : {})
  };
}

function faqNode(blocks: TSiteBlock[]) {
  const questions = blocks
    .filter((block) => block.type === 'faq')
    .flatMap((block) => (block.props as { items?: Array<{ question: string; answer: string }> }).items ?? [])
    .filter((item) => item.question && item.answer);

  if (questions.length === 0) return null;

  return {
    '@type': 'FAQPage',
    mainEntity: questions.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: stripHtml(item.answer) }
    }))
  };
}

function courseListNodes(blocks: TSiteBlock[], data: Record<string, TSiteBlockData>, input: SeoInput) {
  const provider = { '@type': 'EducationalOrganization', name: siteName(input) };
  const seenSlugs = new Set<string>();
  const courses = blocks
    .filter((block) => block.type === 'course-grid' || block.type === 'featured-course')
    .flatMap((block) => {
      const blockData = data[block.id];

      return blockData?.kind === 'courses' ? blockData.courses : [];
    })
    .filter((course) => !seenSlugs.has(course.slug) && seenSlugs.add(course.slug));

  if (courses.length === 0) return [];

  return [
    {
      '@type': 'ItemList',
      itemListElement: courses.map((course, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Course',
          name: course.title,
          description: course.description,
          url: input.origin + '/course/' + course.slug,
          provider
        }
      }))
    }
  ];
}

/**
 * The structured data of a page as one JSON-LD graph: the organization and website on every page, a breadcrumb trail
 * below the home page, FAQPage for FAQ blocks and a Course list for course grids. Empty when the page is not indexable.
 */
export function buildJsonLd(input: SeoInput): Record<string, unknown> | null {
  const { payload, origin } = input;

  if (buildPageMeta(input).noindex) return null;

  const blocks = listDocumentBlocks(payload.page.document);
  const { course } = input;
  const nodes = [
    organizationNode(input),
    { '@type': 'WebSite', '@id': origin + '/#website', url: origin + '/', name: siteName(input) },
    ...(course ? [courseBreadcrumbNode(input, course), courseNode(input, course)] : []),
    ...(payload.page.kind === 'HOME' || course ? [] : [breadcrumbNode(input)]),
    faqNode(blocks),
    ...courseListNodes(blocks, payload.data, input)
  ].filter(Boolean);

  return { '@context': 'https://schema.org', '@graph': nodes };
}

/**
 * Serialises JSON-LD for a script element. Escaping `<` keeps author text from closing the script tag.
 */
export function serializeJsonLd(value: Record<string, unknown>): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function postDescription(payload: TPublicSitePostPayload): string | undefined {
  const { post } = payload;
  const fromSeo = post.seo.description?.trim();

  if (fromSeo) return fromSeo;

  if (post.excerpt?.trim()) return post.excerpt.trim();

  const text = getSitePostPlainText(post.body);

  return text ? text.slice(0, POST_DESCRIPTION_MAX_LENGTH) : undefined;
}

/**
 * Title, description, canonical URL, robots and share image of a post. The post's own SEO fields win, then its excerpt
 * and cover; the canonical URL is the post's address under the posts home.
 */
export function buildPostMeta(input: PostSeoInput): PageMeta {
  const { payload, origin } = input;
  const { post } = payload;

  return {
    title: post.seo.title?.trim() || `${post.title} | ${siteName(input)}`,
    description: postDescription(payload),
    canonical: post.seo.canonicalUrl || origin + buildSitePostPath(payload.postsPath, post.slug),
    noindex: Boolean(post.seo.noindex),
    ogImage: absoluteUrl(origin, post.seo.ogImage?.url ?? post.cover?.url ?? payload.chrome.profile.logo),
    ogType: 'article',
    publishedTime: post.publishedAt ?? undefined,
    modifiedTime: post.updatedAt
  };
}

/**
 * The JSON-LD graph of a post: organization, website, a Home > Posts > Post breadcrumb and an Article. Empty when the
 * post is marked noindex.
 */
export function buildPostJsonLd(input: PostSeoInput): Record<string, unknown> | null {
  const { payload, origin } = input;
  const { post } = payload;
  const meta = buildPostMeta(input);

  if (meta.noindex) return null;

  const homeEntry = payload.nav.find((entry) => entry.slug === payload.postsPath);
  const homeLabel = homeEntry?.title ?? payload.postsPath.split('/').pop()?.replace(/-/g, ' ') ?? payload.postsPath;
  const crumbs = [
    { name: siteName(input), url: origin + '/' },
    { name: homeLabel, url: origin + '/' + payload.postsPath },
    { name: post.title, url: meta.canonical }
  ];
  const image = meta.ogImage;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(input),
      { '@type': 'WebSite', '@id': origin + '/#website', url: origin + '/', name: siteName(input) },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          item: crumb.url
        }))
      },
      {
        '@type': 'Article',
        headline: post.title,
        ...(meta.description ? { description: meta.description } : {}),
        ...(image ? { image: [image] } : {}),
        ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
        dateModified: post.updatedAt,
        author: post.authorName
          ? { '@type': 'Person', name: post.authorName }
          : { '@type': 'Organization', '@id': origin + '/#organization' },
        publisher: { '@type': 'Organization', '@id': origin + '/#organization' },
        mainEntityOfPage: meta.canonical,
        ...(post.tags.length > 0 ? { keywords: post.tags.map((tag) => tag.name).join(', ') } : {})
      }
    ]
  };
}
