import * as cheerio from 'cheerio';

const LOCALE_CODE = /^[a-z]{2}(?:[-_][a-z0-9]{2,4})?$/i;
const LOCALE_DECISION_PAGES = 10;
/** Sampled pages in the organisation's language that keep it as the source's language; fewer known pages need a majority. */
const PREFERRED_LOCALE_PAGES = 3;

export function baseLanguage(locale: string): string {
  return locale.toLowerCase().split(/[-_]/)[0];
}

const UNSHARED_FUNCTION_WORDS: Record<string, ReadonlySet<string>> = {
  en: new Set(['the', 'and', 'of', 'to', 'is', 'that', 'for', 'you', 'with', 'this', 'are', 'your', 'can', 'from']),
  fr: new Set([
    'les',
    'des',
    'et',
    'est',
    'pour',
    'dans',
    'une',
    'du',
    'vous',
    'sur',
    'avec',
    'pas',
    'au',
    'sont',
    'votre'
  ]),
  de: new Set([
    'der',
    'und',
    'ist',
    'nicht',
    'mit',
    'sie',
    'den',
    'ein',
    'eine',
    'zu',
    'auf',
    'für',
    'von',
    'sich',
    'das'
  ]),
  es: new Set(['el', 'los', 'las', 'del', 'y', 'para', 'una', 'con', 'por', 'su', 'puede', 'como', 'más', 'esta']),
  nl: new Set(['het', 'een', 'van', 'dat', 'op', 'voor', 'met', 'niet', 'zijn', 'je', 'wordt', 'kunt', 'deze', 'naar']),
  it: new Set(['il', 'di', 'che', 'è', 'per', 'non', 'della', 'sono', 'gli', 'nel', 'questo', 'puoi', 'anche']),
  pt: new Set(['os', 'da', 'do', 'das', 'dos', 'não', 'em', 'uma', 'você', 'pode', 'também', 'são'])
};
const MIN_FUNCTION_WORDS_TO_NAME_LANGUAGE = 20;
const MIN_LEAD_OVER_RUNNER_UP_LANGUAGE = 2;

/** The language a text is written in, by its function words; null when it is short or mixed. */
export function textLanguage(text: string): string | null {
  const counts = Object.fromEntries(Object.keys(UNSHARED_FUNCTION_WORDS).map((language) => [language, 0]));
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    for (const [language, words] of Object.entries(UNSHARED_FUNCTION_WORDS)) if (words.has(word)) counts[language] += 1;
  }

  const [first, second] = Object.entries(counts).sort((left, right) => right[1] - left[1]);
  if (first[1] < MIN_FUNCTION_WORDS_TO_NAME_LANGUAGE || first[1] < second[1] * MIN_LEAD_OVER_RUNNER_UP_LANGUAGE) {
    return null;
  }

  return first[0];
}

const HTML_OPENING_TAG = /<html\b(?:[^>"']|"[^"]*"|'[^']*')*>/i;

/** The language tag a page's `<html lang>` declares, lowercased with hyphens, when it is a well-formed BCP 47 tag. */
function declaredLanguage(html: string): string | null {
  const openTag = html.match(HTML_OPENING_TAG)?.[0];
  if (!openTag) return null;

  const value = (cheerio.load(openTag)('html').attr('lang') ?? '').trim().replace(/_/g, '-');
  if (!value) return null;

  try {
    const [tag] = Intl.getCanonicalLocales(value);

    return tag.toLowerCase();
  } catch {
    return null;
  }
}

function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ');
}

/**
 * A page's language from `<html lang>`, else from a locale segment at the start of its path, else from its text when
 * the page declares nothing (hosted wikis and help centres often serve every language without saying which).
 */
export function pageLocale(html: string, url: string): string | null {
  const lang = declaredLanguage(html);
  if (lang) return lang;

  const firstSegment = new URL(url).pathname.split('/').filter(Boolean)[0];
  if (firstSegment && isLanguageCode(firstSegment)) return firstSegment.toLowerCase();

  return textLanguage(visibleText(html));
}

/** The `hreflang` alternate of a page in the wanted language, when the page lists one. */
export function alternateFor(html: string, pageUrl: string, wanted: string): string | null {
  for (const match of html.matchAll(/<link[^>]+rel=["']alternate["'][^>]*>/gi)) {
    const tag = match[0];
    const hreflang = tag.match(/hreflang=["']([^"']+)["']/i)?.[1];
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (!hreflang || !href || hreflang === 'x-default') continue;
    if (baseLanguage(hreflang) !== baseLanguage(wanted)) continue;

    try {
      return new URL(href, pageUrl).href;
    } catch {
      continue;
    }
  }

  return null;
}

/**
 * The language to read a source in, from the first pages: the organisation's while it holds a real share of the pages
 * whose language is known (`PREFERRED_LOCALE_PAGES` of them, or most when fewer are known), else the most common one,
 * so a stray page in the organisation's language does not make the reader drop the rest of a site written in another.
 * Undecided (null) until enough pages are seen.
 */
export function chooseLocale(seen: Array<string | null>, preferred: string): string | null {
  const known = seen.filter((locale): locale is string => !!locale);
  if (seen.length < LOCALE_DECISION_PAGES) return null;
  if (!known.length) return null;

  const counts = new Map<string, number>();
  for (const locale of known) counts.set(baseLanguage(locale), (counts.get(baseLanguage(locale)) ?? 0) + 1);
  const wanted = baseLanguage(preferred);
  const share = Math.min(PREFERRED_LOCALE_PAGES, Math.floor(known.length / 2) + 1);
  if ((counts.get(wanted) ?? 0) >= share) return wanted;

  return [...counts.entries()].sort(
    (left, right) => right[1] - left[1] || Number(right[0] === wanted) - Number(left[0] === wanted)
  )[0][0];
}

const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language' });
const SCRIPT_NAMES = new Intl.DisplayNames(['en'], { type: 'script', fallback: 'none' });
const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

function isLanguageCode(segment: string): boolean {
  if (!LOCALE_CODE.test(segment)) return false;

  try {
    const [code, subtag] = segment.split(/[-_]/);
    if (LANGUAGE_NAMES.of(code) === code) return false;
    if (!subtag) return true;

    return subtag.length === 4 ? !!SCRIPT_NAMES.of(subtag) : !!REGION_NAMES.of(subtag.toUpperCase());
  } catch {
    return false;
  }
}

/** The language named by a URL's path segment at `position`, when that segment is a real language code. */
export function urlLanguageAt(url: string, position: number): string | null {
  const segment = new URL(url).pathname.split('/').filter(Boolean)[position];

  return segment && isLanguageCode(segment) ? baseLanguage(segment) : null;
}

/** Where a URL names its language: the first of its first three path segments that is a real language code. */
export function urlLanguagePosition(url: string): number | null {
  const segments = new URL(url).pathname.split('/').filter(Boolean).slice(0, 3);
  const position = segments.findIndex((segment) => isLanguageCode(segment));

  return position === -1 ? null : position;
}

export function sameLanguage(locale: string | null, chosen: string | null): boolean {
  return !locale || !chosen || baseLanguage(locale) === chosen;
}
