import { createHash } from 'node:crypto';

import { DOCUMENTATION_SUFFICIENT_WORDS } from '../gate/capacity';
import { baseLanguage, sameLanguage } from '../read/locale';
import type { SourcePage } from '../sources/types';
import { blocksFromContent } from './blocks';
import { exclusionFor, isReferenceOnly } from './exclude';
import { productSiteExclusionFor } from './product-site';
import {
  EXCLUSION_REASONS,
  type Corpus,
  type BlockDraft,
  type CorpusBlock,
  type CorpusPage,
  type ExclusionReason,
  type Rung
} from './types';

/** Pages below this many words teach nothing: navigation stubs, "coming soon" placeholders, image-only pages. */
export const MIN_PAGE_WORDS = 40;
/** A page that embeds a video or a bare media link teaches through it: below this many words of its own it is a caption. */
export const MIN_MEDIA_PAGE_WORDS = 80;
/**
 * The most text one page adds to the corpus: about 25,000 tokens, twice the longest page of the sites measured. A page
 * is sent whole to the requests that summarise it and write from it, so its size is the size of those requests.
 */
export const MAX_PAGE_CHARS = 100_000;

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

const BARE_URLS = /^(?:\s*https?:\/\/\S+)+\s*$/i;
const MEDIA_FILE = /\.(?:mp4|m4v|mov|webm|ogv|m3u8|mp3|m4a|wav|ogg)$/i;
const MEDIA_PATH_SEGMENTS = new Set(['embed', 'embeds', 'watch', 'video', 'videos', 'player', 'webinar', 'webinars']);
const MEDIA_HOST = /(?:^|\.)(?:youtube\.com|youtu\.be|vimeo\.com|loom\.com|wistia\.(?:com|net)|vidyard\.com)$/i;
const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

function comparable(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function isMediaLink(value: string): boolean {
  try {
    const url = new URL(value);
    const segments = url.pathname.toLowerCase().split('/');

    return (
      MEDIA_FILE.test(url.pathname) ||
      MEDIA_HOST.test(url.hostname) ||
      segments.some((segment) => MEDIA_PATH_SEGMENTS.has(segment))
    );
  } catch {
    return false;
  }
}

function embedsMedia(blocks: CorpusBlock[]): boolean {
  return blocks.some(
    (block) =>
      block.kind === 'video' || (BARE_URLS.test(block.text) && block.text.trim().split(/\s+/).some(isMediaLink))
  );
}

/** Words in a run of text: one per space-separated token, or one per word segment in scripts written without spaces. */
export function countWords(text: string): number {
  let words = 0;
  for (const token of text.match(/\S+/g) ?? []) {
    if (!UNSPACED_SCRIPT.test(token)) {
      words += 1;
      continue;
    }

    for (const segment of wordSegmenter.segment(token)) {
      if (segment.isWordLike) words += 1;
    }
  }

  return words;
}

/** The words the page itself says: not its title repeated as a heading, media, or a link written out as bare text. */
function ownWordCount(blocks: CorpusBlock[], title: string): number {
  const titleKey = comparable(title);

  return blocks
    .filter(
      (block) =>
        block.kind !== 'image' &&
        block.kind !== 'video' &&
        !(block.kind === 'heading' && comparable(block.text) === titleKey) &&
        !BARE_URLS.test(block.text)
    )
    .reduce((total, block) => total + countWords(block.text), 0);
}

/** The blocks of a page up to `MAX_PAGE_CHARS`: the first block that would pass the limit ends the page. */
function withinPageLimit<Block extends { text: string }>(blocks: Block[]): Block[] {
  let chars = 0;
  const end = blocks.findIndex((block) => {
    chars += block.text.length;

    return chars > MAX_PAGE_CHARS;
  });

  return end < 0 ? blocks : blocks.slice(0, end);
}

function withIds(pageHash8: string, drafts: ReturnType<typeof blocksFromContent>): CorpusBlock[] {
  return drafts.map((draft, index) => ({
    ...draft,
    id: `${pageHash8}-${index}-${hash(draft.text).slice(0, 8)}`
  }));
}

/** "New" written as a version marker, not as an ordinary word: "(New)", "[New]", "New:", "– New", "NEW". */
const NEW_MARKERS = [/\(new\)|\[new\]/gi, /^\s*new\s*[:\-–—]\s*/i, /\s[-–—]\s*new\s*$/i, /\bNEW\b/g];

function withoutNewMarker(title: string): string {
  return NEW_MARKERS.reduce((text, marker) => text.replace(marker, ' '), title);
}

/**
 * The title with a "new" marker, a version number and a year removed, so a page and its replacement compare equal.
 * "Create a new job" keeps its "new": only a marker means a replacement.
 */
export function titleKey(title: string): string {
  return withoutNewMarker(title)
    .toLowerCase()
    .replace(/\bv\d+(?:\.\d+)*\b/g, ' ')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

interface CorpusCandidate {
  page: CorpusPage;
  source: string;
  duplicateKey: string;
  updatedAt: string | null;
  labels: string[];
}

function plainTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function markedNew(candidate: CorpusCandidate): boolean {
  const title = candidate.page.title;

  return withoutNewMarker(title) !== title || candidate.labels.some((label) => /^\s*new\s*$/i.test(label));
}

const TITLE_VERSION = /\bv(\d+(?:\.\d+)*)\b/i;
const TITLE_YEAR = /\b(20\d{2})\b/;

/** The version or year a title names, as numbers to compare: "Manage tasks (v6)" → [6], "2026 Releases" → [2026]. */
function titleVersion(title: string): number[] {
  const match = title.match(TITLE_VERSION) ?? title.match(TITLE_YEAR);

  return match ? match[1].split('.').map(Number) : [];
}

function compareVersions(left: number[], right: number[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return difference;
  }

  return 0;
}

/**
 * Newest first: the higher version or year its title names (a title without one counts as the oldest), then the later
 * update, then a "new" marker, then reading order. A site that keeps its old version's pages may update them later.
 */
function newerFirst(left: CorpusCandidate, right: CorpusCandidate): number {
  const versionOrder = compareVersions(titleVersion(right.page.title), titleVersion(left.page.title));
  if (versionOrder) return versionOrder;

  const leftDate = left.updatedAt ?? '';
  const rightDate = right.updatedAt ?? '';
  if (leftDate !== rightDate) return rightDate.localeCompare(leftDate);
  if (markedNew(left) !== markedNew(right)) return markedNew(left) ? -1 : 1;

  return left.page.order - right.page.order;
}

/** A page's say in the corpus language: its language, its teachable words, and its rung. */
export interface LanguageMaterial {
  locale: string | null;
  words: number;
  rung: Rung;
}

/** Documentation words count this many times product-page words when the corpus language is chosen. */
const DOCUMENTATION_LANGUAGE_WEIGHT = 3;

interface LanguageWords {
  documentation: number;
  other: number;
}

function weightedWords(words: LanguageWords): number {
  return words.documentation * DOCUMENTATION_LANGUAGE_WEIGHT + words.other;
}

/**
 * The language a corpus is built in, from its teachable words. The preferred language is kept while it holds a real
 * share: `DOCUMENTATION_SUFFICIENT_WORDS` words, or most of the documentation's words. Otherwise the language with the
 * most words, documentation weighted above product pages, so a site that only exists in another language is taught in
 * that language instead of being dropped.
 */
export function corpusLocale(material: LanguageMaterial[], preferredLocale: string): string {
  const preferred = baseLanguage(preferredLocale);
  const byLanguage = new Map<string, LanguageWords>();
  for (const entry of material) {
    if (!entry.locale || entry.words <= 0) continue;

    const language = baseLanguage(entry.locale);
    const words = byLanguage.get(language) ?? { documentation: 0, other: 0 };
    if (entry.rung === 1) words.documentation += entry.words;
    else words.other += entry.words;
    byLanguage.set(language, words);
  }
  if (!byLanguage.size) return preferredLocale;

  const preferredWords = byLanguage.get(preferred) ?? { documentation: 0, other: 0 };
  const documentationWords = [...byLanguage.values()].reduce((total, words) => total + words.documentation, 0);
  const holdsShare =
    preferredWords.documentation + preferredWords.other >= DOCUMENTATION_SUFFICIENT_WORDS ||
    preferredWords.documentation * 2 > documentationWords;
  if (holdsShare) return preferredLocale;

  const [top] = [...byLanguage].sort((left, right) => weightedWords(right[1]) - weightedWords(left[1]));

  return weightedWords(top[1]) > weightedWords(preferredWords) ? top[0] : preferredLocale;
}

const SHARED_LABEL_MIN_PAGES = 2;

/** The source a page was read from: by `sourceOf`, else by its host. */
function sourceKeyOf(page: SourcePage, sourceOf: ReadonlyMap<string, string>): string {
  const key = sourceOf.get(page.id);
  if (key) return key;

  try {
    return new URL(page.url).host;
  } catch {
    return '';
  }
}

/**
 * Labels shown on most pages of one source: site navigation or a site-wide banner, which says nothing about any one
 * page. Keyed by source, then label.
 */
function labelsOnMostPages(pages: SourcePage[], sourceOf: ReadonlyMap<string, string>): Map<string, Set<string>> {
  const bySource = new Map<string, SourcePage[]>();
  for (const page of pages) {
    if (page.kind !== 'page' || !page.content) continue;

    const key = sourceKeyOf(page, sourceOf);
    const group = bySource.get(key);
    if (group) group.push(page);
    else bySource.set(key, [page]);
  }

  const shared = new Map<string, Set<string>>();
  for (const [key, group] of bySource) {
    if (group.length < SHARED_LABEL_MIN_PAGES) continue;

    const counts = new Map<string, number>();
    for (const page of group) {
      for (const label of new Set(page.labels)) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const labels = new Set([...counts].filter(([, count]) => count * 2 > group.length).map(([label]) => label));
    shared.set(key, labels);
  }

  return shared;
}

export interface CorpusContext {
  /** The rung of each page by id; documentation when absent. */
  rungs?: ReadonlyMap<string, Rung>;
  /** The source each page was read from, by page id; the page's host when absent. */
  sourceOf?: ReadonlyMap<string, string>;
  /** The corpus language when it is already decided; chosen from the pages when absent. */
  locale?: string;
}

interface PageDraft {
  page: SourcePage;
  corpusPage: CorpusPage;
  source: string;
  /** Equal for two pages that teach the same thing: the same text, pictures and step numbers. */
  duplicateKey: string;
  labels: string[];
  minimumWords: number;
}

function duplicateKeyOf(drafts: BlockDraft[]): string {
  const taught = drafts.map((draft) => [
    draft.kind,
    draft.text.replace(/\s+/g, ' ').trim(),
    draft.imageUrl ?? null,
    draft.stepNumber ?? null
  ]);

  return hash(JSON.stringify(taught));
}

function draftPage(page: SourcePage, rung: Rung, source: string, sharedLabels: ReadonlySet<string>): PageDraft {
  const labels = page.labels.filter((label) => !sharedLabels.has(label));
  const drafts = withinPageLimit(blocksFromContent(page.content!, page.url));
  const contentHash = hash(drafts.map((draft) => draft.text.replace(/\s+/g, ' ').trim()).join('\n')).slice(0, 16);
  const blocks = withIds(contentHash.slice(0, 8), drafts);
  const productSite = rung === 2;
  const structural =
    exclusionFor({ ...page, labels }, { productSite }) ?? (productSite ? productSiteExclusionFor(page) : null);
  const corpusPage: CorpusPage = {
    pageId: page.id,
    url: page.url,
    title: page.title,
    path: page.path,
    order: page.order,
    contentHash,
    blocks,
    wordCount: ownWordCount(blocks, page.title),
    excluded: structural,
    referenceOnly: isReferenceOnly(structural),
    rung
  };

  const duplicateKey = duplicateKeyOf(drafts);
  const minimumWords = embedsMedia(blocks) ? MIN_MEDIA_PAGE_WORDS : MIN_PAGE_WORDS;

  return { page, corpusPage, source, duplicateKey, labels, minimumWords };
}

function teachableMaterial(draft: PageDraft): LanguageMaterial | null {
  const corpusPage = draft.corpusPage;
  if (corpusPage.excluded || corpusPage.referenceOnly || corpusPage.wordCount < draft.minimumWords) return null;

  return { locale: draft.page.locale, words: corpusPage.wordCount, rung: corpusPage.rung ?? 1 };
}

function pageDrafts(pages: SourcePage[], context: CorpusContext): PageDraft[] {
  const rungs = context.rungs ?? new Map<string, Rung>();
  const sourceOf = context.sourceOf ?? new Map<string, string>();
  const sharedLabels = labelsOnMostPages(pages, sourceOf);

  return pages
    .filter((page) => page.kind === 'page' && !!page.content)
    .map((page) => {
      const source = sourceKeyOf(page, sourceOf);

      return draftPage(page, rungs.get(page.id) ?? 1, source, sharedLabels.get(source) ?? new Set());
    });
}

/**
 * Turns the pages of every source into the corpus: ordered blocks with stable ids, exclusions recorded per page, and
 * one page kept where several carry the same text. The product site's pages (rung 2) also follow the product-site
 * exclusions.
 */
export function buildCorpus(pages: SourcePage[], preferredLocale: string, context: CorpusContext = {}): Corpus {
  const drafts = pageDrafts(pages, context);
  const voted = new Set<string>();
  const material = drafts.flatMap((draft) => {
    const entry = teachableMaterial(draft);
    if (!entry || voted.has(draft.duplicateKey)) return [];

    voted.add(draft.duplicateKey);
    return [entry];
  });
  const locale = context.locale ?? corpusLocale(material, preferredLocale);
  const language = baseLanguage(locale);
  const excluded = Object.fromEntries(EXCLUSION_REASONS.map((reason) => [reason, 0])) as Record<
    ExclusionReason,
    number
  >;
  const candidates: CorpusCandidate[] = drafts.map((draft) => {
    const corpusPage = draft.corpusPage;
    if (!corpusPage.excluded && !sameLanguage(draft.page.locale, language)) corpusPage.excluded = 'other-locale';
    if (!corpusPage.excluded && !corpusPage.referenceOnly && corpusPage.wordCount < draft.minimumWords) {
      corpusPage.excluded = 'too-short';
    }

    return {
      page: corpusPage,
      source: draft.source,
      duplicateKey: draft.duplicateKey,
      updatedAt: draft.page.updatedAt,
      labels: draft.labels
    };
  });

  const live = candidates.filter((candidate) => !candidate.page.excluded);
  resolveReplaced(live);
  resolveDuplicates(live);

  for (const candidate of candidates) {
    if (candidate.page.excluded) excluded[candidate.page.excluded] += 1;
  }

  return {
    locale,
    pages: candidates.map((candidate) => candidate.page).sort((left, right) => left.order - right.order),
    excluded
  };
}

/**
 * Where a page and its "new" version both survive in one source, keeps the newer one and excludes the other as
 * obsolete. Pages of different sources never replace each other.
 */
function resolveReplaced(candidates: CorpusCandidate[]): void {
  const groups = new Map<string, CorpusCandidate[]>();

  for (const candidate of candidates) {
    const title = titleKey(candidate.page.title);
    if (!title) continue;

    const key = JSON.stringify([candidate.source, title]);
    const group = groups.get(key) ?? [];
    group.push(candidate);
    groups.set(key, group);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    if (new Set(group.map((candidate) => plainTitle(candidate.page.title))).size === 1) continue;

    const [, ...replaced] = [...group].sort(newerFirst);
    for (const candidate of replaced) {
      candidate.page.excluded = 'obsolete';
    }
  }
}

/** Keeps the page seen first in reading order where two pages carry the same cleaned text, pictures and steps. */
function resolveDuplicates(candidates: CorpusCandidate[]): void {
  const seen = new Map<string, CorpusCandidate>();

  for (const candidate of [...candidates].sort((left, right) => left.page.order - right.page.order)) {
    if (candidate.page.excluded) continue;

    const original = seen.get(candidate.duplicateKey);
    if (original) {
      candidate.page.excluded = 'duplicate';
      continue;
    }

    seen.set(candidate.duplicateKey, candidate);
  }
}

/** The pages a course may teach from: everything not excluded and not kept only as a naming reference. */
export function teachablePages(corpus: Corpus): CorpusPage[] {
  return corpus.pages.filter((page) => !page.excluded && !page.referenceOnly);
}
