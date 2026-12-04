import * as cheerio from 'cheerio';

import { EXCLUDED_PATH_SEGMENTS, pathSegmentGlobs } from '../corpus/exclude';

const READ_ONCE_REFERENCE_SEGMENTS: readonly string[] = ['about', 'contact', 'contact-us', 'pricing'];
const JUDGED_BY_MARKUP_SEGMENTS: readonly string[] = ['blog'];
const FORM_AND_LISTING_SEGMENTS: readonly string[] = [
  'press',
  'login',
  'signin',
  'sign-in',
  'signup',
  'sign-up',
  'cart',
  'checkout',
  'tag',
  'tags',
  'author',
  'authors',
  'wp-json',
  'wp-admin',
  'cdn-cgi'
];
const PRODUCT_SITE_SKIPPED_SEGMENTS: readonly string[] = [
  ...EXCLUDED_PATH_SEGMENTS.filter(
    (segment) => !JUDGED_BY_MARKUP_SEGMENTS.includes(segment) && !READ_ONCE_REFERENCE_SEGMENTS.includes(segment)
  ),
  ...FORM_AND_LISTING_SEGMENTS
];

/**
 * Glob patterns for the URLs a product-site read leaves out: the skipped path segments, and the roots of the build's
 * other sources that sit on the same host, which are read as sources of their own.
 */
export function productSiteExclusions(siblingRoots: readonly string[], siteUrl: string): string[] {
  const patterns = pathSegmentGlobs(PRODUCT_SITE_SKIPPED_SEGMENTS);
  let site: URL;
  try {
    site = new URL(siteUrl);
  } catch {
    return patterns;
  }

  for (const root of siblingRoots) {
    try {
      const parsed = new URL(root);
      const path = parsed.pathname.replace(/\/$/, '');
      if (parsed.host !== site.host || !path) continue;

      for (const origin of new Set([parsed.origin, site.origin])) {
        patterns.push(`${origin}${path}`, `${origin}${path}?*`, `${origin}${path}/*`);
      }
    } catch {
      continue;
    }
  }

  return patterns;
}

const PRODUCT_SECTION =
  /\b(features?|products?|platform|solutions?|use cases?|usecases?|industr(?:y|ies)|how it works|capabilit(?:y|ies)|modules?|services?|fonctionnalit\w*|funktion\w*|leistung\w*|produkt\w*|soluzion\w*|prodott\w*|productos?|soluci\w*|plateforme|plattform\w*)\b/;
const EXPLAINER_SECTION =
  /\b(faqs?|questions?|guides?|resources?|learn|webinars?|ebooks?|e book|white ?papers?|case stud(?:y|ies)|customer stor(?:y|ies)|stories|tutorials?|how to|academy|ressources?|hilfe|ayuda|aiuto|guid\w*|domande|fragen)\b/;
const PRICING_WORD = '(?:pricing|prices?|plans?|tarifs?|preise|precios?|prezzi)';
const PRICING_PAGE = new RegExp(`^(?:our )?${PRICING_WORD}(?: (?:and |& )?${PRICING_WORD})?$`);
const ABOUT_PAGE =
  /^(?:about|about us|company|our company|team|our team|our story|qui sommes nous|uber uns|ueber uns|über uns|nosotros|chi siamo)$/;
const CONTACT_PAGE = /^(?:contact|contact us|contactez nous|kontakt|contacto|contatti)$/;
const ARTICLE_SECTION = /\b(blog|news|insights?|articles?|posts?|magazine|actualit\w*|noticias|notizie|updates?)\b/;

function wordsOf(url: string, linkText: string): string {
  let path = '';
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }

  return `${path} ${linkText}`
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export type SinglePageKind = 'pricing' | 'about' | 'contact';

function decodedSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Pages worth reading only once: a pricing, an about or a contact page. The key names which, so a second one is left
 * unread.
 */
export function singlePageKind(url: string, linkText = ''): SinglePageKind | null {
  let lastSegment = '';
  try {
    lastSegment = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
  } catch {
    lastSegment = '';
  }

  const shortLinkText = linkText.trim().split(/\s+/).length <= 3 ? linkText : '';

  const name = decodedSegment(lastSegment).replace(/\.\w+$/, '');

  return singlePageKindOfName(name) ?? singlePageKindOfName(shortLinkText);
}

function singlePageKindOfName(name: string): SinglePageKind | null {
  const words = name
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (PRICING_PAGE.test(words)) return 'pricing';
  if (ABOUT_PAGE.test(words)) return 'about';
  if (CONTACT_PAGE.test(words)) return 'contact';

  return null;
}

const DEPTH_CAP = 20;

/**
 * Where a product-site page comes first in the read order (lower is earlier): the home page, then the pricing, about
 * and contact pages (one of each is read), then what the product is and does, then explanations and questions, then
 * everything else, then articles. It comes from the page's own path and the text of the link that led to it.
 */
export function productPageRank(url: string, linkText = '', isRoot = false): number {
  if (isRoot) return -1;

  const words = wordsOf(url, linkText);
  let depth = 0;
  try {
    depth = Math.min(new URL(url).pathname.split('/').filter(Boolean).length, DEPTH_CAP);
  } catch {
    depth = DEPTH_CAP;
  }

  let rank = 30;
  if (singlePageKind(url, linkText)) rank = 5;
  else if (PRODUCT_SECTION.test(words)) rank = 10;
  else if (EXPLAINER_SECTION.test(words)) rank = 20;
  else if (ARTICLE_SECTION.test(words)) rank = 40;

  return rank * 100 + depth;
}

export type ArticleVerdict = 'explainer' | 'news' | 'other' | 'not-article';

const ARTICLE_TYPES = new Set(['article', 'blogposting', 'newsarticle', 'techarticle', 'scholarlyarticle', 'report']);
const NEWS_TYPES = new Set([
  'newsarticle',
  'reportagenewsarticle',
  'analysisnewsarticle',
  'backgroundnewsarticle',
  'reviewnewsarticle',
  'liveblogposting'
]);
const EXPLAINER_TYPES = new Set(['howto', 'faqpage', 'qapage']);
const EXPLAINER_TITLE =
  /\b(how to|how-to|guide|what is|what are|what's|checklist|tutorial|step[- ]by[- ]step|tips|best practices|explained|introduction to|getting started|comment faire|cómo|anleitung|ratgeber|leitfaden|guía|guida|come fare)\b/i;
const NEWS_TITLE =
  /\b(announc\w+|introducing|launch(?:es|ed|ing)?|joins?|raises?|acquir\w+|press release|webinar recap|awarded|partners? with|partnership|newsletter|annonce\w*|ankündig\w*|comunicato)\b/i;
const DATED_TITLE =
  /^\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4})/i;
const DATED_PATH = /\/(?:19|20)\d{2}\/\d{1,2}(?:\/|$)/;

function schemaTypes($: cheerio.CheerioAPI): Set<string> {
  const types = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);

      return;
    }
    if (!value || typeof value !== 'object') return;

    const record = value as Record<string, unknown>;
    const type = record['@type'];
    for (const name of Array.isArray(type) ? type : [type]) {
      if (typeof name !== 'string') continue;

      types.add(name.toLowerCase().split(/[#/]/).pop() ?? '');
    }
    visit(record['@graph']);
  };

  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      visit(JSON.parse($(element).text()));
    } catch {
      return;
    }
  });

  return types;
}

function hasNumberedSteps($: cheerio.CheerioAPI): boolean {
  const listed = $('ol')
    .toArray()
    .some((list) => $(list).children('li').length >= 3);
  const stepHeadings = $('h2, h3, h4')
    .toArray()
    .filter((heading) => /^\s*step\s*\d+/i.test($(heading).text())).length;

  return listed || stepHeadings >= 2;
}

/**
 * Whether a page is an article that explains something, an article that reports news, or neither. The page's own
 * markup decides first (`HowTo`, `FAQPage`, numbered steps; `NewsArticle`), then its title and dated URL. A page that
 * is not an article at all, wherever its URL sits, is never called news.
 */
export function articleVerdict(html: string, title: string, url: string): ArticleVerdict {
  const $ = cheerio.load(html);
  const types = schemaTypes($);
  let path = '';
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }

  const declaresArticle = [...types].some((type) => ARTICLE_TYPES.has(type) || NEWS_TYPES.has(type));
  const ogType = $('meta[property="og:type"]').attr('content') ?? '';
  const ogArticle = ogType.trim().toLowerCase() === 'article';
  const inArticleSection = ARTICLE_SECTION.test(wordsOf(url, '')) || DATED_PATH.test(path);
  if (!declaresArticle && !ogArticle && !inArticleSection && ![...types].some((type) => EXPLAINER_TYPES.has(type))) {
    return 'not-article';
  }

  if ([...types].some((type) => EXPLAINER_TYPES.has(type))) return 'explainer';
  if ([...types].some((type) => NEWS_TYPES.has(type))) return 'news';
  if (hasNumberedSteps($)) return 'explainer';
  if (EXPLAINER_TITLE.test(title)) return 'explainer';
  if (NEWS_TITLE.test(title) || DATED_TITLE.test(title) || DATED_PATH.test(path)) return 'news';

  return 'other';
}
