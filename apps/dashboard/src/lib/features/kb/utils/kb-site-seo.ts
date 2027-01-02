import { kbHeadingText } from '@cio/utils/functions/kb-heading-anchors';

const DESCRIPTION_MAX_LENGTH = 160;
const HEADLINE_MAX_LENGTH = 110;
const MIN_FAQ_ENTRIES = 2;
const PARAGRAPH_PATTERN = /<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi;
const HEADING_PATTERN = /<h([1-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi;
const FAQ_HEADING_PATTERN = /^(faqs?|frequently asked questions)\s*:?$/i;
const SCHEMA_CONTEXT = 'https://schema.org';

export const KB_SITE_NOINDEX = 'noindex,nofollow';
export const KB_SITE_NOINDEX_FOLLOW = 'noindex,follow';

/** Query parameters that hold a search or a question, so a URL carrying one is a results view, not a page. */
const KB_SITE_QUERY_STATE_PARAMS = ['q', 'query', 'search', 'ask'] as const;

export type KbSiteSpaceVisibility = 'team' | 'members' | 'anyone';

export type KbSiteSeoOrg = {
  name: string;
  url: string;
  logoUrl: string | null;
};

export type KbSiteSeoBreadcrumb = { title: string; url: string };

export type KbJsonLd = Record<string, unknown>;

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Cuts text to the length search results show, at a word boundary, with an ellipsis when anything was cut. */
export function truncateKbDescription(text: string, maxLength = DESCRIPTION_MAX_LENGTH): string {
  const collapsed = collapseWhitespace(text);
  if (collapsed.length <= maxLength) return collapsed;

  const cut = collapsed.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const wordBoundary = lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut;

  return `${wordBoundary.replace(/[\s,.;:!?-]+$/, '')}…`;
}

function htmlText(html: string): string {
  return collapseWhitespace(kbHeadingText(html.replace(/<br\s*\/?>/gi, ' ')));
}

/**
 * The page description search engines show: the first paragraph that has text, so headings and callout labels
 * never lead it. Falls back to the page's plain text when no block has a paragraph.
 */
export function describeKbPage(contents: Array<string | null>, plainText: string): string {
  for (const content of contents) {
    if (!content) continue;

    for (const match of content.matchAll(PARAGRAPH_PATTERN)) {
      const text = htmlText(match[1]);
      if (text) return truncateKbDescription(text);
    }
  }

  return truncateKbDescription(plainText);
}

/**
 * The robots rule for a help-site URL, or undefined for the default "index,follow". An academy that turned
 * indexing off and pages outside public ("Anyone") spaces are never indexed; search and ask result URLs are not
 * indexed but their links are followed.
 */
export function resolveKbSiteRobots(params: {
  searchIndexing: boolean;
  spaceVisibility: KbSiteSpaceVisibility | null;
  searchParams: URLSearchParams;
}): string | undefined {
  if (!params.searchIndexing) return KB_SITE_NOINDEX;
  if (params.spaceVisibility !== 'anyone') return KB_SITE_NOINDEX;

  const hasQueryState = KB_SITE_QUERY_STATE_PARAMS.some((param) => params.searchParams.has(param));

  return hasQueryState ? KB_SITE_NOINDEX_FOLLOW : undefined;
}

/** A database timestamp such as `2026-12-20 10:00:00.12+00` as an ISO 8601 string, or null when unreadable. */
export function toIsoTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;

  const direct = new Date(value);
  if (!Number.isNaN(direct.getTime())) return direct.toISOString();

  const normalized = value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const parsed = new Date(normalized);

  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function organizationJsonLd(org: KbSiteSeoOrg): KbJsonLd {
  const logo = org.logoUrl ? { logo: { '@type': 'ImageObject', url: org.logoUrl } } : {};

  return { '@type': 'Organization', name: org.name, url: org.url, ...logo };
}

function breadcrumbListJsonLd(breadcrumbs: KbSiteSeoBreadcrumb[]): KbJsonLd {
  const itemListElement = breadcrumbs.map((breadcrumb, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: breadcrumb.title,
    item: breadcrumb.url
  }));

  return { '@context': SCHEMA_CONTEXT, '@type': 'BreadcrumbList', itemListElement };
}

type KbHeadingSpan = { level: number; text: string; start: number; end: number };

function listHeadingSpans(html: string): KbHeadingSpan[] {
  return Array.from(html.matchAll(HEADING_PATTERN), (match) => ({
    level: Number(match[1]),
    text: htmlText(match[2]),
    start: match.index,
    end: match.index + match[0].length
  }));
}

/**
 * Questions and answers from a section headed "FAQ" or "Frequently asked questions": each sub-heading that ends
 * in a question mark is a question, and the text up to the next heading is its answer. Returns nothing unless at
 * least two questions have an answer, so an ordinary page never claims to be an FAQ.
 */
export function extractKbFaq(contents: Array<string | null>): Array<{ question: string; answer: string }> {
  const html = contents.filter(Boolean).join('\n');
  const headings = listHeadingSpans(html);
  const faqIndex = headings.findIndex((heading) => FAQ_HEADING_PATTERN.test(heading.text));
  if (faqIndex === -1) return [];

  const faqLevel = headings[faqIndex].level;
  const entries: Array<{ question: string; answer: string }> = [];

  for (let index = faqIndex + 1; index < headings.length; index++) {
    const heading = headings[index];
    if (heading.level <= faqLevel) break;
    if (!heading.text.endsWith('?')) continue;

    const answerEnd = headings[index + 1]?.start ?? html.length;
    const answer = htmlText(html.slice(heading.end, answerEnd));
    if (answer) entries.push({ question: heading.text, answer });
  }

  return entries.length >= MIN_FAQ_ENTRIES ? entries : [];
}

/** Article, BreadcrumbList and, when the page has an FAQ section, FAQPage structured data for a help article. */
export function buildKbArticleJsonLd(params: {
  url: string;
  title: string;
  description: string;
  imageUrl: string | null;
  updatedAt: string | null;
  org: KbSiteSeoOrg;
  breadcrumbs: KbSiteSeoBreadcrumb[];
  contents: Array<string | null>;
}): KbJsonLd[] {
  const organization = organizationJsonLd(params.org);
  const dateModified = toIsoTimestamp(params.updatedAt);
  const article: KbJsonLd = {
    '@context': SCHEMA_CONTEXT,
    '@type': 'Article',
    headline: params.title.slice(0, HEADLINE_MAX_LENGTH),
    description: params.description,
    mainEntityOfPage: { '@type': 'WebPage', '@id': params.url },
    url: params.url,
    author: organization,
    publisher: organization,
    ...(params.imageUrl ? { image: [params.imageUrl] } : {}),
    ...(dateModified ? { dateModified } : {})
  };
  const items = [article, breadcrumbListJsonLd(params.breadcrumbs)];

  const faq = extractKbFaq(params.contents);
  if (faq.length > 0) {
    const mainEntity = faq.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer }
    }));
    items.push({ '@context': SCHEMA_CONTEXT, '@type': 'FAQPage', mainEntity });
  }

  return items;
}

/** WebSite structured data for the help home. The help search has no results URL yet, so there is no SearchAction. */
export function buildKbHomeJsonLd(params: { url: string; name: string; org: KbSiteSeoOrg }): KbJsonLd[] {
  return [
    {
      '@context': SCHEMA_CONTEXT,
      '@type': 'WebSite',
      name: params.name,
      url: params.url,
      publisher: organizationJsonLd(params.org)
    }
  ];
}

/** CollectionPage and BreadcrumbList structured data for a space's page on the help site. */
export function buildKbSpaceJsonLd(params: {
  url: string;
  name: string;
  org: KbSiteSeoOrg;
  breadcrumbs: KbSiteSeoBreadcrumb[];
}): KbJsonLd[] {
  const collection: KbJsonLd = {
    '@context': SCHEMA_CONTEXT,
    '@type': 'CollectionPage',
    name: params.name,
    url: params.url,
    publisher: organizationJsonLd(params.org)
  };

  return [collection, breadcrumbListJsonLd(params.breadcrumbs)];
}

/** JSON for a `<script type="application/ld+json">` body, with markup characters escaped so content cannot close the tag. */
export function serializeKbJsonLd(item: KbJsonLd): string {
  return JSON.stringify(item)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
