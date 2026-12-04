import * as cheerio from 'cheerio';

import type { DiscoveredSource, DiscoveryFetcher } from '../discover/discover';
import { isBotChallenge, isLoginUrl, isLoginWall } from '../discover/page-signals';
import { untilAborted, withSignal } from '../fetch/abort';
import { FetchError, type FetchResponse } from '../fetch/types';
import { inScope, sourceScope, type SourceScope } from '../scope/scope';
import { readSitemapUrls } from '../sources/sitemap';
import { arrangePages, assessCompleteness, type PageContent, type PageFailure, type TreeEntry } from '../sources/types';
import { Inventory, normalizePageUrl, pageOfMarkdownCopy, parseLlmsTxt, type LlmsTxtOutline } from './inventory';
import {
  captionsToMarkdown,
  isOwnHost,
  isPdfUrl,
  MAX_CAPTIONED_VIDEOS,
  MAX_PDF_BYTES,
  MAX_PDF_FILES,
  pdfToMarkdown,
  type CaptionsProvider,
  type PdfTextExtractor
} from './documents';
import {
  alternateFor,
  chooseLocale,
  pageLocale,
  sameLanguage,
  textLanguage,
  urlLanguageAt,
  urlLanguagePosition
} from './locale';
import { pageMedia, type PageMedia } from './media';
import {
  articleVerdict,
  productPageRank,
  productSiteExclusions,
  singlePageKind,
  type SinglePageKind
} from './product-site';
import { isRelevant, RELEVANCE_SAMPLE_SIZE } from './relevance';
import {
  canonicalOf,
  holdsLittleText,
  isShell,
  labelsOf,
  listingHtml,
  mainContent,
  markdownVersion,
  MIN_CONTENT_CHARS,
  pageHeading,
  type MarkdownForm,
  pageLinks,
  plainText,
  structuredDataBody,
  stripAgentPreamble,
  updatedAtOf,
  verifyContent
} from './representations';
import {
  breadcrumbEdges,
  indexPageChildren,
  isListingContent,
  llmsTxtStructure,
  mergeStructure,
  navigationTree,
  pageDataTree,
  urlPathStructure,
  type MergedStructure,
  type StructureResult,
  type StructureSignal
} from './structure';
import type {
  InventoryEntry,
  NavigationPage,
  PageOutcome,
  PageRenderer,
  ReadPage,
  ReadSourceResult,
  Representation,
  SourceOutcome
} from './types';

export interface ReadSourceOptions {
  fetcher: DiscoveryFetcher;
  /** A headless browser for pages that only fill themselves in with scripts. Without one, such pages fail. */
  renderer?: PageRenderer | null;
  /**
   * Called with the URL of each page that only fills itself in with scripts, when the reader would render it: with or
   * without a renderer, and apart from the render failures that stop rendering.
   */
  onShell?: (url: string) => void;
  source: DiscoveredSource;
  brandDomain: string;
  /** Names the organisation's product goes by, for the relevance check on other domains. */
  productNames?: string[];
  preferredLocale: string;
  maxPages: number;
  /** A time (ms since epoch) after which no new page is started; the source is returned as read so far. */
  deadlineAt?: number;
  include?: string[];
  exclude?: string[];
  onPage?: (page: ReadPage, media: PageMedia) => void;
  /**
   * Copies an image into the host's storage and returns the stored URL. Called while the page is read, because some
   * sites sign image URLs that expire. Each image URL is captured once per source.
   */
  captureImage?: (imageUrl: string, pageUrl: string, options?: { signal?: AbortSignal }) => Promise<string | null>;
  signal?: AbortSignal;
  /**
   * The roots of the build's other sources. A product-site read leaves out the paths of those that sit on its own host,
   * because they are read as sources of their own.
   */
  siblingRoots?: string[];
  /** Reads the text of a PDF. Without it, PDFs linked from pages are not read. */
  extractPdf?: PdfTextExtractor;
  /** Returns the captions of a video found on a page, or null. Without it, videos are only embedded, never quoted. */
  captionsFor?: CaptionsProvider;
  /** Waits out a rate-limit pause; defaults to a timer that the signal cuts short. */
  sleep?: (ms: number) => Promise<void>;
  /** The clock `deadlineAt` is read against (ms since epoch); defaults to `Date.now`. */
  now?: () => number;
}

function clockOf(options: ReadSourceOptions): () => number {
  return options.now ?? Date.now;
}

/**
 * How long past `deadlineAt` the page started last may still run. After it, every fetch, render, PDF and captions call
 * of the read is aborted, so a stuck request cannot hold the read open.
 */
export const READ_ABORT_GRACE_MS = 30_000;

const PROBED_REPRESENTATIONS = ['markdown', 'structured-data'] as const;
const REPRESENTATION_PROBE_PAGES = 3;
/**
 * A help centre answers a request for the Markdown of a collection page with the page itself, at two requests a page.
 * After this many pages that only list other pages (or hold next to no text) had no Markdown, the source's other such
 * pages are not asked for it.
 */
const LISTINGS_WITHOUT_MARKDOWN = 3;
const MAX_SITEMAP_URLS = 100_000;
const RENDER_TIMEOUT_MS = 20_000;
/**
 * A render is the slowest way to read a page, so a source that keeps timing out in the browser stops being rendered:
 * the rest of its pages are read from their markup, which is quick, instead of paying the timeout on every page.
 */
const RENDER_TIMEOUTS_BEFORE_SKIP = 3;
/**
 * A throttled page waits out the host's pause and goes back to the end of the queue. A source whose host throttled it
 * this many separate times ends: what was read already is kept, and the pages left unread are reported as rate-limited.
 */
const RATE_LIMIT_PAUSES = 3;
/** Blocked or challenged answers in a row after which a source stops: the site is refusing us, so we leave it alone. */
const BLOCKED_IN_A_ROW = 5;
/** Shell responses kept while their render waits; past this, a deferred shell is fetched again when its turn comes. */
const MAX_KEPT_SHELLS = 25;
/** Added to the rank of a page that needs rendering, so every page that does not is read first. */
const RENDER_LAST_RANK = 1_000_000;
const MAX_PAUSE_MS = 60_000;
const DEFAULT_PAUSE_MS = 5_000;
const FEED_TYPES = /application\/(rss\+xml|atom\+xml|feed\+json)/i;
const PAGE_TYPES = /^(text\/html|application\/xhtml\+xml|text\/(x-)?markdown)$/;

type ProbedRepresentation = (typeof PROBED_REPRESENTATIONS)[number];

/** A read page once its structure, links and media are taken: the raw HTML is not kept, so memory stays flat. */
type StoredPage = Omit<ReadPage, 'html' | 'links' | 'observedJson'>;

const RECENT_RESPONSES = 32;
/** The most response text the recent responses hold together: about 16 MB. A larger answer is never kept. */
export const RECENT_RESPONSES_MAX_CHARS = 8_000_000;

function responseSize(answer: FetchResponse): number {
  return answer.body.length + (answer.bytes?.length ?? 0);
}

/**
 * Remembers the last few responses of one read, so a page fetched while finding pages (the root, an index, a probe)
 * is not downloaded again moments later. Only successful answers are kept, so a challenged page is fetched afresh when
 * it is tried again. Bounded by count and by `RECENT_RESPONSES_MAX_CHARS`, so memory stays flat on large sources.
 */
export function withRecentResponses(fetcher: DiscoveryFetcher, signal: AbortSignal): DiscoveryFetcher {
  const recent = new Map<string, Promise<FetchResponse>>();
  const sizes = new Map<string, number>();
  let heldChars = 0;

  const forget = (key: string, response?: Promise<FetchResponse>) => {
    if (response && recent.get(key) !== response) return;

    recent.delete(key);
    heldChars -= sizes.get(key) ?? 0;
    sizes.delete(key);
  };
  const forgetOldest = () => forget(recent.keys().next().value!);

  return {
    robots: (origin) => untilAborted(fetcher.robots(origin, signal), signal),
    get(url, options) {
      // The redirect policy closes over the read's fixed scope, so it is the same for every call of one read: only
      // the response mode and the fetch limits tell cached answers apart.
      const key = `${options?.binary ? 'bytes' : 'text'}|${options?.accept ?? ''}|${options?.maxBytes ?? ''} ${url}`;
      const cached = recent.get(key);
      if (cached) return cached;

      const response = fetcher.get(url, withSignal(options, signal));
      recent.set(key, response);
      response.then(
        (answer) => {
          const size = responseSize(answer);
          if (answer.status !== 200 || isBotChallenge(answer) || size > RECENT_RESPONSES_MAX_CHARS) {
            forget(key, response);
            return;
          }

          if (recent.get(key) !== response) return;

          sizes.set(key, size);
          heldChars += size;
          while (heldChars > RECENT_RESPONSES_MAX_CHARS) forgetOldest();
        },
        () => forget(key, response)
      );
      if (recent.size > RECENT_RESPONSES) forgetOldest();

      return response;
    }
  };
}

interface SingleRead {
  locale: string | null;
  urlLanguage: string | null;
}

interface ReaderState {
  options: ReadSourceOptions;
  /** Aborts when the caller's signal does, or `READ_ABORT_GRACE_MS` after the deadline. */
  signal: AbortSignal;
  scope: SourceScope;
  inventory: Inventory;
  llms: LlmsTxtOutline | null;
  /**
   * Pages llms.txt listed by their Markdown copy, with the copy's URL. The page is read, and its Markdown with it; the
   * copy is read as a page only when the page cannot be.
   */
  listedCopies: Map<string, string>;
  pages: Map<string, StoredPage>;
  media: Record<string, PageMedia>;
  structures: StructureResult[];
  failures: PageFailure[];
  probes: Record<ProbedRepresentation, { tried: number; won: number }>;
  /** Where this source's Markdown was found last, tried first on the next page. */
  markdownForm: MarkdownForm | null;
  /** Pages with nothing of their own to teach that were asked for Markdown and had none. */
  listingsWithoutMarkdown: number;
  locale: string | null;
  seenLocales: Array<string | null>;
  feedsRead: boolean;
  indexes: Map<string, { url: string; listedAt: number }>;
  capturedImages: Map<string, Promise<string | null>>;
  /** Image copies still running. Reading never waits for them; the result does. */
  imageWork: Array<Promise<void>>;
  /** Pages that met a bot challenge once. Challenges come and go, so each gets one more try later. */
  retriedChallenges: Set<string>;
  /** Pages whose links, structure or media could not be taken from their markup. */
  partlyParsed: Set<string>;
  /** Per path whose URLs differ only by query: how many redirected to a page already read; -Infinity once one did not. */
  redirectors: Map<string, number>;
  stoppedByTime: boolean;
  /** A sitemap listed more than the reader takes, so the inventory is not everything the site has. */
  sitemapCapped: boolean;
  startedAt: number;
  /** Separate times the host throttled this source; it stops at `RATE_LIMIT_PAUSES`. */
  rateLimitPauses: number;
  /** The fetcher's pause the last throttle belonged to, so one pause met by several pages counts once. */
  lastPauseUntilMs: number | null;
  stoppedByRateLimit: boolean;
  /** Blocked or challenged answers in a row; at `BLOCKED_IN_A_ROW` the source stops. */
  blockedInARow: number;
  stoppedByBlocks: boolean;
  /** Renders that failed or timed out in a row; at `RENDER_TIMEOUTS_BEFORE_SKIP` the source stops being rendered. */
  renderFailures: number;
  /** Milliseconds spent rendering this source, counted from when a browser slot was free. */
  renderSpentMs: number;
  /** Script shells read from their markup because the render budget was spent or renders kept failing. */
  unrendered: { budget: number; failures: number };
  /** The path position where this source's URLs name their language, once its own pages prove it. */
  urlLanguagePosition: number | null;
  /** Pages whose URL and content agree on their language, by `<path position>:<language>`. */
  urlLanguageVotes: Map<string, number>;
  /** The product site is read in a priority order, with its own exclusions, and its news articles are left out. */
  productSite: boolean;
  /** PDFs queued from links, so a source never reads more than `MAX_PDF_FILES`. */
  pdfsQueued: Set<string>;
  pdfsRead: number;
  /** The pricing, about and contact pages read, by kind: each kind is read once per language. */
  singlesRead: Map<SinglePageKind, SingleRead[]>;
  /** Same-kind pages left out as duplicates, by kind: read again when the locale choice removes their kind's reader. */
  singlesSkipped: Map<SinglePageKind, string[]>;
  /** Product-site pages that need rendering, read after the pages that do not. */
  deferredShells: Set<string>;
  /** The responses of deferred shells, so a shell is not fetched again when its render comes. */
  keptShells: Map<string, FetchResponse>;
  /** Videos whose captions were asked for. */
  videosAsked: Set<string>;
}

function isProbeWorthwhile(state: ReaderState, representation: ProbedRepresentation): boolean {
  const probe = state.probes[representation];

  return probe.won > 0 || probe.tried < REPRESENTATION_PROBE_PAGES;
}

async function seedInventory(state: ReaderState): Promise<void> {
  const { inventory, scope, options } = state;
  const { fetcher, source } = options;
  const add = (url: string, origin: Parameters<Inventory['add']>[1]) => {
    if (inScope(url, scope)) inventory.add(url, origin);
  };

  add(source.url, 'root');
  const landing = source.redirectChain[source.redirectChain.length - 1];
  if (landing) add(landing, 'root');

  for (const sitemapUrl of source.sitemapUrls) {
    const sitemap = await readSitemapUrls(sitemapUrl, { fetcher, maxUrls: MAX_SITEMAP_URLS });
    for (const url of sitemap.urls) add(url, 'sitemap');
    for (const failure of sitemap.failures)
      state.failures.push({ url: failure.url, reason: `sitemap-${failure.reason}` });
    if (sitemap.capped) {
      state.sitemapCapped = true;
      state.failures.push({ url: sitemapUrl, reason: 'sitemap-capped' });
    }
  }

  if (source.llmsTxtUrl) {
    try {
      const response = await fetcher.get(source.llmsTxtUrl, { accept: 'text/plain,text/markdown' });
      if (response.status === 200) {
        state.llms = parseLlmsTxt(stripAgentPreamble(response.body));
        for (const link of state.llms.links) {
          try {
            const page = pageOfMarkdownCopy(link.url);
            if (page) state.listedCopies.set(normalizePageUrl(page), link.url);
            add(page ?? link.url, 'llms-txt');
          } catch {
            state.failures.push({ url: link.url, reason: 'llms-txt-unreadable' });
          }
        }
      }
    } catch {
      state.failures.push({ url: source.llmsTxtUrl, reason: 'llms-txt-unreadable' });
    }
  }

  const origin = new URL(scope.root).origin;
  let robotsStop: 'blocked' | 'rate-limited' | null = null;
  const robots = await fetcher.robots(origin).catch((error: unknown) => {
    if (error instanceof FetchError && (error.reason === 'blocked' || error.reason === 'rate-limited')) {
      robotsStop = error.reason;

      return null;
    }

    throw error;
  });
  if (!robots) {
    stopAsUnavailable(state, `${origin}/robots.txt`, robotsStop ?? 'blocked');

    return;
  }

  for (const path of robots.allowPaths) add(new URL(path, scope.root).href, 'robots-allow');
}

/** Ends a read the host refused or throttled before any page was asked for: every waiting page is recorded as such. */
function stopAsUnavailable(state: ReaderState, url: string, reason: 'blocked' | 'rate-limited'): void {
  if (reason === 'blocked') {
    state.stoppedByBlocks = true;
    state.failures.push({ url, reason: 'blocked' });
    for (const entry of state.inventory.all()) {
      if (entry.status === 'pending') state.inventory.mark(entry.url, 'blocked', 'the host refused robots.txt');
    }

    return;
  }

  state.stoppedByRateLimit = true;
  state.failures.push({ url, reason: 'rate-limited' });
  for (const entry of state.inventory.all()) {
    if (entry.status === 'pending')
      state.inventory.mark(entry.url, 'rate-limited', 'the host rate-limited robots.txt');
  }
}

function feedEntryUrls(body: string): string[] {
  const trimmed = body.trim();
  if (trimmed.startsWith('{')) {
    try {
      const feed = JSON.parse(trimmed) as { items?: Array<{ url?: string }> };

      return (feed.items ?? []).map((item) => item.url).filter((url): url is string => !!url);
    } catch {
      return [];
    }
  }

  const $ = cheerio.load(trimmed, { xml: true });
  const rss = $('item > link')
    .toArray()
    .map((link) => $(link).text().trim());
  const atom = $('entry > link')
    .toArray()
    .map((link) => $(link).attr('href') ?? '');

  return [...rss, ...atom].filter(Boolean);
}

async function readFeeds(state: ReaderState, html: string, pageUrl: string): Promise<void> {
  state.feedsRead = true;
  const $ = cheerio.load(html);
  const feeds = $('link[rel="alternate"]')
    .toArray()
    .filter((link) => FEED_TYPES.test($(link).attr('type') ?? ''))
    .map((link) => $(link).attr('href'))
    .filter((href): href is string => !!href);

  for (const href of feeds) {
    try {
      const response = await state.options.fetcher.get(new URL(href, pageUrl).href, {
        accept: 'application/rss+xml,application/atom+xml,application/feed+json'
      });
      if (response.status !== 200) continue;

      for (const url of feedEntryUrls(response.body)) {
        if (inScope(url, state.scope)) state.inventory.add(url, 'feed');
      }
    } catch {
      continue;
    }
  }
}

function rateLimitedOutcome(response: FetchResponse): PageOutcome {
  if (response.hostPause) {
    return {
      status: 'rate-limited',
      detail: `${response.status}`,
      retryAfterMs: response.hostPause.remainingMs,
      pauseUntilMs: response.hostPause.untilMs
    };
  }

  const retryAfter = Number(response.headers['retry-after']);

  return {
    status: 'rate-limited',
    detail: `${response.status}`,
    ...(Number.isFinite(retryAfter) && retryAfter >= 0 ? { retryAfterMs: retryAfter * 1000 } : {})
  };
}

function outcomeForResponse(response: FetchResponse): PageOutcome | null {
  if (isBotChallenge(response) || response.slowRefusal) return { status: 'blocked' };
  if (response.status === 401 || response.status === 403) return { status: 'restricted', detail: `${response.status}` };
  if (response.status === 429 || response.status === 503) return rateLimitedOutcome(response);
  if (response.status === 404 || response.status === 410) return { status: 'not-found' };
  if (response.status !== 200) return { status: 'failed', detail: `${response.status}` };
  if (isLoginWall(response)) return { status: 'restricted', detail: 'login' };

  return null;
}

/**
 * The content type of an answer that is a file for programs, not a page: a sitemap, llms.txt, an API specification.
 * Null for HTML, for Markdown by its type or its `.md` name, and for an answer that names no type.
 */
function fileTypeOf(response: FetchResponse): string | null {
  const type = (response.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!type || PAGE_TYPES.test(type) || pageOfMarkdownCopy(response.url)) return null;

  return type;
}

/** A quarter of the source's read time may go to rendering, and no single render spends past it; without a deadline
 * there is no budget. */
function renderBudgetMs(state: ReaderState): number {
  const { deadlineAt } = state.options;

  return deadlineAt === undefined ? Infinity : Math.max(0, (deadlineAt - state.startedAt) * 0.25);
}

/** Why the source no longer renders shells, or null while it still does. */
function renderStop(state: ReaderState): keyof ReaderState['unrendered'] | null {
  if (state.renderFailures >= RENDER_TIMEOUTS_BEFORE_SKIP) return 'failures';
  if (state.renderSpentMs >= renderBudgetMs(state)) return 'budget';

  return null;
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

async function renderShell(state: ReaderState, response: FetchResponse) {
  const { renderer, onShell } = state.options;
  if ((!renderer && !onShell) || !isShell(response)) return null;

  onShell?.(response.url);
  if (!renderer) return null;

  const stop = renderStop(state);
  if (stop) {
    state.unrendered[stop] += 1;

    return null;
  }

  let rendered: Awaited<ReturnType<PageRenderer['render']>>;
  let startedAt: number | null = null;
  try {
    rendered = await renderer.render(response.url, {
      timeoutMs: Math.min(RENDER_TIMEOUT_MS, Math.max(0, renderBudgetMs(state) - state.renderSpentMs)),
      signal: state.signal,
      onStart: () => {
        startedAt = clockOf(state.options)();
      }
    });
    state.renderFailures = 0;
  } catch {
    state.renderFailures += 1;

    return null;
  } finally {
    if (startedAt !== null) state.renderSpentMs += clockOf(state.options)() - startedAt;
  }
  const siteHost = new URL(response.url).host;
  const observedJson = rendered.observedJson
    .filter((entry) => {
      try {
        return new URL(entry.url).host === siteHost;
      } catch {
        return false;
      }
    })
    .map((entry) => entry.body);
  const renderedResponse: FetchResponse = {
    ...response,
    url: rendered.finalUrl,
    status: rendered.status,
    body: rendered.html
  };

  return { response: renderedResponse, observedJson };
}

interface ChosenContent {
  content: PageContent;
  representation: Representation;
}

/** Whether a URL may answer for a page's Markdown: a page of the source, or the `.md` copy of one. */
function admitsMarkdownUrl(state: ReaderState, url: string): boolean {
  if (inScope(normalizePageUrl(url), state.scope)) return true;

  const page = pageOfMarkdownCopy(url);

  return page !== null && inScope(normalizePageUrl(page), state.scope);
}

/** The Markdown the site offers for the page, when it can be trusted as the page. */
async function markdownContent(
  state: ReaderState,
  response: FetchResponse,
  title: string
): Promise<ChosenContent | null> {
  state.probes.markdown.tried += 1;
  const markdown = await markdownVersion(state.options.fetcher, response.url, response.body, state.markdownForm, {
    accepts: (content) => verifyContent(response, content, title),
    admits: (url) => admitsMarkdownUrl(state, url)
  });
  if (!markdown) return null;

  state.probes.markdown.won += 1;
  state.markdownForm = markdown.form;

  return { content: markdown.content, representation: 'markdown' };
}

/** The page's content from its own markup: the data it embeds, else its main area. Null when neither can be trusted. */
function contentFromMarkup(
  state: ReaderState,
  response: FetchResponse,
  title: string,
  observedJson: unknown[],
  rendered: boolean
): ChosenContent | null {
  const html = response.body;

  if (isProbeWorthwhile(state, 'structured-data') || observedJson.length) {
    state.probes['structured-data'].tried += 1;
    const content = structuredDataBody(html, title, observedJson);
    if (content && verifyContent(response, content, title)) {
      state.probes['structured-data'].won += 1;

      return { content, representation: 'structured-data' };
    }
  }

  const content = mainContent(html, response.url);
  if (content && verifyContent(response, content, title)) {
    return { content, representation: rendered ? 'rendered' : 'html-main' };
  }

  return null;
}

/** Whether the page's own markup has nothing to teach: its content only lists other pages, or it holds next to no text. */
function hasNothingOfItsOwn(
  state: ReaderState,
  response: FetchResponse,
  fromMarkup: ChosenContent | null,
  rendered: boolean
): boolean {
  if (fromMarkup) return isListingContent(fromMarkup.content, response.url, (url) => inScope(url, state.scope));

  return (rendered || !isShell(response)) && holdsLittleText(response.body, response.url);
}

/**
 * The page's best verified content: the Markdown the site offers, else its own markup. Once `LISTINGS_WITHOUT_MARKDOWN`
 * pages with nothing of their own had no Markdown, such pages are read from their markup without asking for it.
 */
async function chooseContent(
  state: ReaderState,
  response: FetchResponse,
  title: string,
  observedJson: unknown[],
  rendered: boolean
): Promise<ChosenContent | null> {
  const fromMarkup = () => contentFromMarkup(state, response, title, observedJson, rendered);
  if (!isProbeWorthwhile(state, 'markdown')) return fromMarkup();

  if (state.listingsWithoutMarkdown < LISTINGS_WITHOUT_MARKDOWN) {
    const markdown = await markdownContent(state, response, title);
    if (markdown) return markdown;

    const own = fromMarkup();
    if (hasNothingOfItsOwn(state, response, own, rendered)) state.listingsWithoutMarkdown += 1;

    return own;
  }

  const own = fromMarkup();
  if (hasNothingOfItsOwn(state, response, own, rendered)) return own;

  return (await markdownContent(state, response, title)) ?? own;
}

/**
 * URLs of one shape (same path, differing only in their query string, or in a last segment that is only a number) that
 * each redirect to a page already read are a redirector: a click tracker, or short links like `/articles/123` for
 * `/articles/123-title`. After this many such answers, the rest of that shape are skipped: they lead only to known pages.
 * One URL of the shape that is a page of its own turns the rule off for that shape.
 */
const REDIRECTOR_PROOF = 5;

function redirectorOf(url: string): string | null {
  const parsed = new URL(url);
  const segments = parsed.pathname.split('/');
  const last = segments[segments.length - 1];
  if (/^\d+$/.test(last))
    return `${parsed.origin}${segments.slice(0, -1).join('/')}/{number}${parsed.search ? '?' : ''}`;

  return parsed.search ? `${parsed.origin}${parsed.pathname}?` : null;
}

/** Reads one page; an unexpected error fails that page only, never the whole source. */
async function readPageSafely(state: ReaderState, url: string): Promise<ReadPage | PageOutcome> {
  try {
    return await readPage(state, url);
  } catch (error) {
    state.options.signal?.throwIfAborted();

    return { status: 'failed', detail: `error: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function readPdfSafely(state: ReaderState, url: string): Promise<ReadPage | PageOutcome> {
  try {
    return await readPdf(state, url);
  } catch (error) {
    state.options.signal?.throwIfAborted();

    return { status: 'failed', detail: `error: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Runs one step on a page already read. If the page's markup breaks it, the page is kept and the step is noted. */
function withinPage<T>(state: ReaderState, url: string, step: () => T): T | null {
  try {
    return step();
  } catch {
    state.partlyParsed.add(url);

    return null;
  }
}

function outcomeForFetchError(error: unknown): PageOutcome {
  if (error instanceof FetchError && error.reason === 'robots-disallowed') return { status: 'robots-excluded' };
  if (error instanceof FetchError && error.reason === 'blocked') return { status: 'blocked', detail: 'refused' };
  if (error instanceof FetchError && error.reason === 'rate-limited') {
    return {
      status: 'rate-limited',
      detail: error.detail,
      retryAfterMs: error.pause?.remainingMs,
      pauseUntilMs: error.pause?.untilMs
    };
  }
  if (error instanceof FetchError && error.reason === 'too-many-redirects' && isLoginUrl(error.detail ?? '')) {
    return { status: 'restricted', detail: 'login' };
  }

  return { status: 'failed', detail: error instanceof Error ? error.message : String(error) };
}

/** Reads one PDF into a titled Markdown document, or says why it can't be read. */
async function readPdf(state: ReaderState, url: string): Promise<ReadPage | PageOutcome> {
  const extractPdf = state.options.extractPdf!;
  let response: FetchResponse;
  try {
    response = await state.options.fetcher.get(url, {
      accept: 'application/pdf',
      maxBytes: MAX_PDF_BYTES,
      binary: true
    });
  } catch (error) {
    return outcomeForFetchError(error);
  }

  const early = outcomeForResponse(response);
  if (early) return early;
  if (response.truncated) return { status: 'failed', detail: 'pdf-too-large' };

  const bytes = response.bytes;
  if (!bytes || bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return { status: 'failed', detail: 'not-a-pdf' };

  let text: string;
  try {
    text = await untilAborted(extractPdf(bytes, { signal: state.signal }), state.signal);
  } catch {
    return { status: 'failed', detail: 'pdf-unreadable' };
  }

  const document = pdfToMarkdown(text, response.url);
  if (!document) return { status: 'empty' };

  return {
    url: response.url,
    canonicalUrl: normalizePageUrl(response.url),
    title: document.title,
    content: { format: 'markdown', text: document.markdown },
    representation: 'document',
    html: '',
    locale: textLanguage(document.markdown),
    updatedAt: updatedAtOf('', response.headers),
    labels: [],
    links: [],
    observedJson: []
  };
}

/** Adds the captions of the videos on a page as pages of their own, when the host can fetch them. Returns how many. */
async function readCaptions(state: ReaderState, media: PageMedia): Promise<number> {
  const provider = state.options.captionsFor;
  if (!provider) return 0;

  let added = 0;
  for (const video of media.videos) {
    if (state.videosAsked.size >= MAX_CAPTIONED_VIDEOS || state.pages.size >= state.options.maxPages) break;
    if (state.videosAsked.has(video.embedUrl) || !/youtu\.?be/i.test(video.embedUrl)) continue;

    state.videosAsked.add(video.embedUrl);
    let captions: Awaited<ReturnType<CaptionsProvider>> | null;
    try {
      captions = await untilAborted(
        provider({ url: video.embedUrl, title: video.title }, { signal: state.signal }),
        state.signal
      );
    } catch {
      state.signal.throwIfAborted();

      continue;
    }
    if (!captions) continue;

    const canonicalUrl = normalizePageUrl(captions.url);
    if (state.pages.has(canonicalUrl)) continue;

    const title = captions.title ?? video.title ?? canonicalUrl;
    const markdown = captionsToMarkdown(captions.text);
    if (!markdown) continue;

    state.pages.set(canonicalUrl, {
      url: captions.url,
      canonicalUrl,
      title,
      content: { format: 'markdown', text: `# ${title}\n\n${markdown}` },
      representation: 'captions',
      locale: captions.language ?? textLanguage(markdown),
      updatedAt: null,
      labels: []
    });
    state.media[canonicalUrl] = { images: [], videos: [], oembedUrl: null };
    added += 1;
  }

  return added;
}

/** A Markdown file rather than a page: served as Markdown, or a `.md` copy served as plain text. */
function isMarkdownFile(response: FetchResponse): boolean {
  const type = (response.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();

  return /^text\/(x-)?markdown$/.test(type) || (type === 'text/plain' && !!pageOfMarkdownCopy(response.url));
}

/** A Markdown file as a page, titled by its first heading. */
function markdownFilePage(response: FetchResponse, canonicalUrl: string): ReadPage | PageOutcome {
  const markdown = stripAgentPreamble(response.body.trim());
  if (markdown.length < MIN_CONTENT_CHARS) return { status: 'empty' };

  return {
    url: response.url,
    canonicalUrl,
    title: markdown.match(/^#\s+(.+)$/m)?.[1].trim() ?? response.url,
    content: { format: 'markdown', text: markdown },
    representation: 'markdown',
    html: '',
    locale: textLanguage(markdown),
    updatedAt: updatedAtOf('', response.headers),
    labels: [],
    links: [],
    observedJson: []
  };
}

/** A product-site shell waits until the pages that need no render are read, while the source still renders at all. */
function shouldDefer(state: ReaderState, key: string, response: FetchResponse): boolean {
  return (
    state.productSite &&
    !!state.options.renderer &&
    !renderStop(state) &&
    !state.deferredShells.has(key) &&
    state.inventory.pendingCount() > 0 &&
    isShell(response)
  );
}

/** Reads one page into its best verified version, or says why it can't be read. */
async function readPage(state: ReaderState, url: string): Promise<ReadPage | PageOutcome> {
  const shellKey = normalizePageUrl(url);
  let response: FetchResponse;
  const kept = state.keptShells.get(shellKey);
  if (kept) {
    state.keptShells.delete(shellKey);
    response = kept;
  } else {
    try {
      response = await state.options.fetcher.get(url, {
        followRedirect: (target) => inScope(normalizePageUrl(target), state.scope)
      });
    } catch (error) {
      return outcomeForFetchError(error);
    }
  }

  const location = response.status >= 300 && response.status < 400 ? response.headers.location : undefined;
  if (location) {
    const target = new URL(location, response.url).href;

    return isLoginUrl(target)
      ? { status: 'restricted', detail: 'login' }
      : { status: 'out-of-scope', detail: normalizePageUrl(target) };
  }

  const early = outcomeForResponse(response);
  if (early) return early;

  const fileType = fileTypeOf(response);
  if (fileType) return { status: 'out-of-scope', detail: `not a page: ${fileType}` };

  const finalUrl = normalizePageUrl(response.url);
  if (!inScope(finalUrl, state.scope)) return { status: 'out-of-scope', detail: finalUrl };
  if (finalUrl !== shellKey && state.pages.has(finalUrl)) {
    return { status: 'duplicate', detail: finalUrl, redirected: true };
  }
  if (isMarkdownFile(response)) return markdownFilePage(response, finalUrl);

  if (shouldDefer(state, shellKey, response)) {
    state.deferredShells.add(shellKey);
    if (state.keptShells.size < MAX_KEPT_SHELLS) state.keptShells.set(shellKey, response);

    return { status: 'failed', detail: 'render-deferred', deferred: true };
  }

  const rendered = await renderShell(state, response).catch(() => null);
  const page = rendered?.response ?? response;
  const renderedOutcome = rendered ? outcomeForResponse(page) : null;
  if (renderedOutcome) return renderedOutcome;
  const renderedUrl = normalizePageUrl(page.url);
  if (rendered && !inScope(renderedUrl, state.scope)) return { status: 'out-of-scope', detail: renderedUrl };
  if (renderedUrl !== finalUrl && state.pages.has(renderedUrl)) {
    return { status: 'duplicate', detail: renderedUrl, redirected: true };
  }

  const html = page.body;
  const canonical = normalizePageUrl(canonicalOf(html, page.url));
  if (canonical !== renderedUrl && inScope(canonical, state.scope)) {
    state.inventory.add(canonical, 'link');

    return { status: 'duplicate', detail: canonical };
  }

  const locale = pageLocale(html, page.url);
  if (!sameLanguage(locale, state.locale)) {
    const alternate = alternateFor(html, page.url, state.locale!);
    if (alternate && inScope(alternate, state.scope)) state.inventory.add(alternate, 'link');

    return { status: 'other-locale', detail: locale ?? undefined };
  }

  const title = pageHeading(html, page.url) ?? page.url;
  const chosen = await chooseContent(state, page, title, rendered?.observedJson ?? [], !!rendered);
  if (!chosen) {
    const navigation = { url: page.url, canonicalUrl: renderedUrl, title, html };
    const unrenderedShell = !rendered && isShell(response);
    if (!unrenderedShell && holdsLittleText(html, page.url)) return { status: 'empty', navigation };

    return { status: 'failed', detail: 'no-verified-content', navigation };
  }

  return {
    url: page.url,
    canonicalUrl: renderedUrl,
    title,
    content: chosen.content,
    representation: chosen.representation,
    html,
    locale,
    updatedAt: updatedAtOf(html, page.headers),
    labels: labelsOf(html, title),
    links: pageLinks(html, page.url),
    observedJson: rendered?.observedJson ?? []
  };
}

function jsonBlobs(html: string): unknown[] {
  const $ = cheerio.load(html);
  const blobs: unknown[] = [];
  $('script[type="application/ld+json"], script[type="application/json"]').each((_, element) => {
    try {
      blobs.push(JSON.parse($(element).text()));
    } catch {
      return;
    }
  });

  return blobs;
}

function pageStructure(
  state: ReaderState,
  page: NavigationPage,
  observedJson: unknown[],
  withoutContent = false
): StructureResult[] {
  const isInScope = (url: string) => inScope(url, state.scope);
  const isKnown = (url: string) => isInScope(url) && state.inventory.has(url);
  const indexEdges = indexPageChildren(listingHtml(page.html), page.canonicalUrl, isInScope, withoutContent);
  const indexGroups =
    indexEdges.length && !state.pages.has(page.canonicalUrl)
      ? [{ id: page.canonicalUrl, title: page.title, url: page.url }]
      : [];

  return [
    pageDataTree([...jsonBlobs(page.html), ...observedJson], page.url, isKnown),
    navigationTree(page.html, page.url, isInScope),
    { edges: indexEdges, groups: indexGroups },
    breadcrumbEdges(page.html, page.canonicalUrl)
  ];
}

/** Queues the page's in-scope links. Sign-in links are never pages: one per page of the site, all leading to a form. */
function followLinks(state: ReaderState, html: string, pageUrl: string): void {
  for (const link of pageLinks(html, pageUrl)) {
    if (isPdfUrl(link.url)) {
      queuePdf(state, link.url, link.text);

      continue;
    }

    if (inScope(link.url, state.scope) && !isLoginUrl(link.url)) state.inventory.add(link.url, 'link', link.text);
  }
}

/** Queues a PDF the site or its brand domain links to, up to `MAX_PDF_FILES` a source, when PDFs can be read at all. */
function queuePdf(state: ReaderState, url: string, text: string): void {
  const { extractPdf, source, brandDomain } = state.options;
  if (!extractPdf || state.pdfsQueued.size >= MAX_PDF_FILES) return;
  if (!isOwnHost(url, new URL(source.url).host, brandDomain)) return;
  if (state.scope.exclude.some((pattern) => pattern.test(url))) return;

  const entry = state.inventory.add(url, 'link', text);
  state.pdfsQueued.add(entry.key);
}

/**
 * A page with nothing to teach (no content of its own, or content that only lists other pages) that lists other pages
 * becomes a group of them. Returns false when it lists none.
 */
function recordNavigationPage(state: ReaderState, entryUrl: string, page: NavigationPage): boolean {
  followLinks(state, page.html, page.url);
  const structures = pageStructure(state, page, [], true);
  const isIndex = structures[2].edges.length > 0;
  state.structures.push(...structures);
  if (!isIndex) return false;

  state.indexes.set(page.canonicalUrl, {
    url: page.canonicalUrl,
    listedAt: state.inventory.get(entryUrl)?.listedAt ?? 0
  });
  state.inventory.mark(entryUrl, 'index');

  return true;
}

function captureImages(state: ReaderState, media: PageMedia, pageUrl: string): void {
  const capture = state.options.captureImage;
  if (!capture) return;

  for (const image of media.images) {
    let pending = state.capturedImages.get(image.url);
    if (!pending) {
      pending = capture(image.url, pageUrl, { signal: state.signal }).catch(() => null);
      state.capturedImages.set(image.url, pending);
    }

    const stored = pending.then((storedUrl) => {
      if (state.signal.aborted) return;
      image.storedUrl = storedUrl;
      if (!storedUrl) state.failures.push({ url: image.url, reason: 'image-capture-failed' });
    });
    state.imageWork.push(stored);
  }
}

/** Read pages in the chosen language that name it in their URL, at the same path position, before URLs are trusted. */
const URL_LANGUAGE_PROOF = 5;

/**
 * Whether a queued URL names another language than the source's, so it need not be fetched to find out. Only once the
 * source's own pages name their language at that path position, and only for real language codes.
 */
function urlLanguageOf(url: string): string | null {
  const position = urlLanguagePosition(url);

  return position === null ? null : urlLanguageAt(url, position);
}

/**
 * Whether a page of this kind was already read in the language that counts: in the source's language once it is
 * decided, and until then under a URL that names the same language (or, like this one, none).
 */
function singleAlreadyRead(state: ReaderState, kind: SinglePageKind, url: string): boolean {
  const read = state.singlesRead.get(kind) ?? [];
  if (state.locale) return read.some((page) => sameLanguage(page.locale, state.locale));

  const urlLanguage = urlLanguageOf(url);

  return read.some((page) => page.urlLanguage === urlLanguage);
}

function inAnotherLanguage(state: ReaderState, url: string): boolean {
  if (!state.locale || state.urlLanguagePosition === null) return false;

  const language = urlLanguageAt(url, state.urlLanguagePosition);

  return language !== null && language !== state.locale;
}

function learnUrlLanguage(state: ReaderState, page: StoredPage): void {
  if (state.urlLanguagePosition !== null) return;

  const position = urlLanguagePosition(page.url);
  const language = position === null ? null : urlLanguageAt(page.url, position);
  if (position !== null && language && sameLanguage(page.locale, language)) {
    const key = `${position}:${language}`;
    state.urlLanguageVotes.set(key, (state.urlLanguageVotes.get(key) ?? 0) + 1);
  }
  if (!state.locale) return;

  for (const [key, votes] of state.urlLanguageVotes) {
    const [votedPosition, votedLanguage] = key.split(':');
    if (votedLanguage === state.locale && votes >= URL_LANGUAGE_PROOF)
      state.urlLanguagePosition = Number(votedPosition);
  }
}

function decideLocale(state: ReaderState, page: ReadPage): void {
  if (state.locale) return;

  state.seenLocales.push(page.locale);
  state.locale = chooseLocale(state.seenLocales, state.options.preferredLocale);
  if (!state.locale) return;

  for (const [id, readPage] of state.pages) {
    if (sameLanguage(readPage.locale, state.locale)) continue;

    state.pages.delete(id);
    delete state.media[id];
    state.inventory.mark(id, 'other-locale', readPage.locale ?? undefined);
  }
  for (const [kind, keys] of state.singlesSkipped) {
    const readers = state.singlesRead.get(kind) ?? [];
    if (readers.some((reader) => sameLanguage(state.locale, reader.locale))) continue;

    for (const key of keys) state.inventory.retry(key);
  }
  state.singlesSkipped.clear();
}

interface ParentChoice {
  parentId: string | null;
  /** The parent came from the URL path because the chosen one was not read. */
  fromFallback: boolean;
}

function resolveParent(
  id: string,
  merged: MergedStructure,
  present: Set<string>,
  fallback: MergedStructure
): ParentChoice {
  const parentId = merged.edges.get(id)?.parentId ?? null;
  if (!parentId || present.has(parentId)) return { parentId, fromFallback: false };

  const pathParent = fallback.edges.get(id)?.parentId ?? null;
  const usable = pathParent && present.has(pathParent) ? pathParent : null;

  return { parentId: usable, fromFallback: usable !== null };
}

/**
 * The parent of every node, with each cycle broken: a URL-path fallback in the cycle loses its parent first, else the
 * node where the walk closed the cycle.
 */
function acyclicParents(choices: Map<string, ParentChoice>): Map<string, string | null> {
  const parents = new Map([...choices].map(([id, choice]) => [id, choice.parentId]));
  for (const start of parents.keys()) {
    const path: string[] = [];
    const onPath = new Set<string>();
    let current: string | null = start;
    while (current && !onPath.has(current)) {
      onPath.add(current);
      path.push(current);
      current = parents.get(current) ?? null;
    }
    if (!current) continue;

    const cycle = path.slice(path.indexOf(current));
    const cut = cycle.find((id) => choices.get(id)?.fromFallback) ?? cycle[cycle.length - 1];
    parents.set(cut, null);
  }

  return parents;
}

function buildEntries(state: ReaderState): {
  entries: TreeEntry[];
  disagreements: number;
  placedBy: Partial<Record<StructureSignal | 'none', number>>;
} {
  const isInScope = (url: string) => inScope(url, state.scope);
  const listed = [
    ...[...state.pages.values()].map((page) => ({
      url: page.canonicalUrl,
      listedAt: state.inventory.get(page.canonicalUrl)?.listedAt ?? Number.MAX_SAFE_INTEGER
    })),
    ...state.indexes.values()
  ];
  const fallback = mergeStructure([urlPathStructure(listed)]);
  const merged = mergeStructure([
    ...state.structures,
    state.llms ? llmsTxtStructure(state.llms, isInScope) : { edges: [], groups: [] },
    urlPathStructure(listed)
  ]);

  const present = new Set(state.pages.keys());
  let addedGroup = true;
  while (addedGroup) {
    addedGroup = false;
    for (const edge of merged.edges.values()) {
      const parent = edge.parentId;
      if (!parent || present.has(parent) || !merged.groups.has(parent) || !present.has(edge.childId)) continue;

      present.add(parent);
      addedGroup = true;
    }
  }

  const choices = new Map([...present].map((id) => [id, resolveParent(id, merged, present, fallback)]));
  const parents = acyclicParents(choices);
  const entries: TreeEntry[] = [];
  const placedBy: Partial<Record<StructureSignal | 'none', number>> = {};
  for (const id of present) {
    const page = state.pages.get(id);
    const edge = merged.edges.get(id);
    const parentId = parents.get(id) ?? null;
    const position = edge && edge.parentId === parentId ? edge.position : (fallback.edges.get(id)?.position ?? null);
    const signal = edge && edge.parentId === parentId ? edge.signal : parentId ? 'url-path' : 'none';
    if (page) placedBy[signal] = (placedBy[signal] ?? 0) + 1;

    if (page) {
      entries.push({
        id,
        url: page.url,
        title: page.title,
        kind: 'page',
        summary: null,
        labels: page.labels,
        parentId,
        position,
        updatedAt: page.updatedAt,
        locale: page.locale,
        content: page.content
      });
      continue;
    }

    const group = merged.groups.get(id)!;
    entries.push({
      id,
      url: group.url ?? state.scope.root,
      title: group.title,
      kind: 'group',
      summary: null,
      labels: [],
      parentId,
      position,
      updatedAt: null,
      locale: null,
      content: null
    });
  }

  return { entries, disagreements: merged.disagreements.length, placedBy };
}

/** Aborts with the caller's signal, and `READ_ABORT_GRACE_MS` after the deadline. */
function readSignal(options: ReadSourceOptions): AbortSignal {
  const signals: AbortSignal[] = options.signal ? [options.signal] : [];
  if (options.deadlineAt !== undefined) {
    const untilDeadlineMs = Math.max(0, options.deadlineAt - clockOf(options)());
    signals.push(AbortSignal.timeout(untilDeadlineMs + READ_ABORT_GRACE_MS));
  }

  return AbortSignal.any(signals);
}

/**
 * Whether discovery already showed the source is the organisation's: it is on the organisation's own domain, the
 * organisation's own name redirects to it, or robots.txt opens it on such a host. Only other sources are checked for
 * pages that mention the organisation.
 */
function ownershipProven(source: DiscoveredSource): boolean {
  return (
    source.ownership !== 'foreign' || source.evidence === 'redirect-from-own-name' || source.foundVia === 'robots-allow'
  );
}

/**
 * Counts one blocked or challenged answer. A page met by a challenge for the first time is tried again later, unless
 * the site has refused this many in a row: then the source stops, and pages that already met a challenge are recorded
 * as blocked. Returns whether the page goes back to the queue.
 */
function recordBlocked(state: ReaderState, entry: InventoryEntry): 'retry' | 'stop' | 'record' {
  state.blockedInARow += 1;
  if (state.blockedInARow >= BLOCKED_IN_A_ROW) {
    state.stoppedByBlocks = true;
    for (const key of state.retriedChallenges) {
      if (state.inventory.get(key)?.status === 'pending') state.inventory.mark(key, 'blocked', 'refused before');
    }

    return 'stop';
  }
  if (state.retriedChallenges.has(entry.key)) return 'record';

  state.retriedChallenges.add(entry.key);

  return 'retry';
}

/** Counts a throttle once per fetcher pause, however many pages meet it. */
function countThrottle(state: ReaderState, outcome: PageOutcome): void {
  const pauseUntilMs = outcome.pauseUntilMs ?? null;
  if (pauseUntilMs !== null && pauseUntilMs === state.lastPauseUntilMs) return;

  state.rateLimitPauses += 1;
  state.lastPauseUntilMs = pauseUntilMs;
}

function sourceOutcome(state: ReaderState, complete: boolean, offBrand: boolean): SourceOutcome {
  if (offBrand) return 'off-brand';
  if (state.pages.size > 0) return complete ? 'read' : 'partial';

  const blocked = state.inventory.countBy('blocked') + state.inventory.countBy('rate-limited');
  const restricted = state.inventory.countBy('restricted');
  if (blocked > 0 && blocked >= restricted) return 'blocked';
  if (restricted > 0) return 'needs-login';

  return 'empty';
}

/**
 * Reads every public page of one discovered source into the site's own tree, in the site's order, then checks
 * completeness against everything the site said exists. Never works around logins or anti-bot pages; records them.
 */
export async function readSource(options: ReadSourceOptions): Promise<ReadSourceResult> {
  const now = clockOf(options);
  const startedAt = now();
  const signal = readSignal(options);
  const deferredShells = new Set<string>();
  const rankPage = (entry: InventoryEntry) =>
    productPageRank(entry.url, entry.linkText, entry.origins.has('root')) +
    (deferredShells.has(entry.key) ? RENDER_LAST_RANK : 0);
  const productSite = options.source.kind === 'product-site';
  const state: ReaderState = {
    options: { ...options, fetcher: withRecentResponses(options.fetcher, signal) },
    signal,
    scope: sourceScope(options.source.url, {
      include: options.include,
      exclude:
        options.source.kind === 'product-site'
          ? [...(options.exclude ?? []), ...productSiteExclusions(options.siblingRoots ?? [], options.source.url)]
          : options.exclude
    }),
    inventory: new Inventory(productSite ? rankPage : undefined),
    llms: null,
    listedCopies: new Map(),
    pages: new Map(),
    media: {},
    structures: [],
    failures: [],
    probes: { markdown: { tried: 0, won: 0 }, 'structured-data': { tried: 0, won: 0 } },
    markdownForm: null,
    listingsWithoutMarkdown: 0,
    locale: null,
    seenLocales: [],
    feedsRead: false,
    indexes: new Map(),
    capturedImages: new Map(),
    imageWork: [],
    retriedChallenges: new Set(),
    partlyParsed: new Set(),
    redirectors: new Map(),
    stoppedByTime: false,
    sitemapCapped: false,
    startedAt,
    rateLimitPauses: 0,
    lastPauseUntilMs: null,
    stoppedByRateLimit: false,
    blockedInARow: 0,
    stoppedByBlocks: false,
    renderFailures: 0,
    renderSpentMs: 0,
    unrendered: { budget: 0, failures: 0 },
    urlLanguagePosition: null,
    urlLanguageVotes: new Map(),
    productSite,
    pdfsQueued: new Set(),
    pdfsRead: 0,
    singlesRead: new Map(),
    singlesSkipped: new Map(),
    videosAsked: new Set(),
    deferredShells,
    keptShells: new Map()
  };
  const nextPage = () => state.inventory.nextPending();
  let offBrand = false;
  let relevanceChecked = ownershipProven(options.source);

  await seedInventory(state);

  for (let entry = nextPage(); entry; entry = nextPage()) {
    options.signal?.throwIfAborted();
    if (state.pages.size >= options.maxPages) break;
    if (options.deadlineAt !== undefined && now() >= options.deadlineAt) {
      state.stoppedByTime = true;
      break;
    }

    if (inAnotherLanguage(state, entry.url)) {
      state.inventory.mark(entry.url, 'other-locale', 'from its URL');
      continue;
    }

    const redirector = redirectorOf(entry.url);
    if (redirector && (state.redirectors.get(redirector) ?? 0) >= REDIRECTOR_PROOF) {
      state.inventory.mark(entry.url, 'duplicate', 'redirects to pages already read');
      continue;
    }

    const isPdf = isPdfUrl(entry.url);
    if (isPdf && (!options.extractPdf || state.pdfsRead >= MAX_PDF_FILES)) {
      state.inventory.mark(entry.url, 'out-of-scope', 'pdf');
      continue;
    }

    const single = state.productSite && !isPdf ? singlePageKind(entry.url) : null;
    if (single && singleAlreadyRead(state, single, entry.url)) {
      state.inventory.mark(entry.url, 'out-of-scope', `one ${single} page is enough`);
      state.singlesSkipped.set(single, [...(state.singlesSkipped.get(single) ?? []), entry.key]);

      continue;
    }

    const outcome = isPdf ? await readPdfSafely(state, entry.url) : await readPageSafely(state, entry.url);
    if (redirector) {
      const leadsToKnownPage = !('content' in outcome) && outcome.status === 'duplicate' && !!outcome.redirected;
      state.redirectors.set(redirector, leadsToKnownPage ? (state.redirectors.get(redirector) ?? 0) + 1 : -Infinity);
    }
    if ('content' in outcome || outcome.status !== 'blocked') state.blockedInARow = 0;
    if (!('content' in outcome)) {
      if (outcome.deferred) {
        state.inventory.retry(entry.url);
        continue;
      }

      const navigation = outcome.navigation;
      if (navigation && withinPage(state, entry.url, () => recordNavigationPage(state, entry.url, navigation)))
        continue;

      const blocked = outcome.status === 'blocked' ? recordBlocked(state, entry) : null;
      if (blocked === 'retry') {
        state.inventory.retry(entry.url);
        continue;
      }
      state.inventory.mark(entry.url, outcome.status, outcome.detail);
      const listedCopy = state.listedCopies.get(entry.key);
      if (listedCopy && (outcome.status === 'not-found' || outcome.status === 'failed')) {
        state.inventory.add(listedCopy, 'llms-txt');
      }
      if (outcome.status === 'failed' || outcome.status === 'blocked') {
        state.failures.push({
          url: entry.url,
          reason: outcome.detail ? `${outcome.status}: ${outcome.detail}` : outcome.status
        });
      }
      if (blocked === 'stop') break;
      if (outcome.status === 'rate-limited') {
        countThrottle(state, outcome);
        const pauseMs = Math.min(outcome.retryAfterMs ?? DEFAULT_PAUSE_MS, MAX_PAUSE_MS);
        const resumesAt = now() + pauseMs;
        const canWait = options.deadlineAt === undefined || resumesAt < options.deadlineAt;
        if (state.rateLimitPauses > RATE_LIMIT_PAUSES || !canWait) {
          state.stoppedByRateLimit = true;
          break;
        }

        const sleep = options.sleep ?? ((ms: number) => pause(ms, signal));
        await untilAborted(sleep(pauseMs), signal).catch(() => undefined);
        state.inventory.retry(entry.url);
      }
      continue;
    }

    const verdict = state.productSite
      ? withinPage(state, entry.url, () => articleVerdict(outcome.html, outcome.title, outcome.url))
      : null;
    if (verdict === 'news') {
      state.inventory.mark(entry.url, 'out-of-scope', 'news');

      continue;
    }

    if (
      isListingContent(outcome.content, outcome.url, (url) => inScope(url, state.scope)) &&
      withinPage(state, entry.url, () => recordNavigationPage(state, entry.url, outcome))
    ) {
      continue;
    }

    const { html: _html, links: _links, observedJson: _observedJson, ...stored } = outcome;
    state.pages.set(outcome.canonicalUrl, stored);
    const reservedKind = single ? singlePageKind(entry.url) : null;
    if (reservedKind) {
      const reserved = { locale: outcome.locale, urlLanguage: urlLanguageOf(entry.url) };
      state.singlesRead.set(reservedKind, [...(state.singlesRead.get(reservedKind) ?? []), reserved]);
    }
    state.inventory.mark(
      entry.url,
      outcome.canonicalUrl === normalizePageUrl(entry.url) ? 'read' : 'duplicate',
      outcome.canonicalUrl === normalizePageUrl(entry.url) ? undefined : `redirects to ${outcome.canonicalUrl}`
    );
    if (outcome.canonicalUrl !== normalizePageUrl(entry.url)) state.inventory.mark(outcome.canonicalUrl, 'read');

    const media = withinPage(state, outcome.url, () => pageMedia(outcome.content, outcome.html, outcome.url)) ?? {
      images: [],
      videos: [],
      oembedUrl: null
    };
    captureImages(state, media, outcome.url);
    state.media[outcome.canonicalUrl] = media;
    options.onPage?.(outcome, media);
    if (isPdf) state.pdfsRead += 1;
    await readCaptions(state, media);

    if (!state.feedsRead && outcome.html) await readFeeds(state, outcome.html, outcome.url).catch(() => undefined);
    withinPage(state, outcome.url, () => {
      followLinks(state, outcome.html, outcome.url);
      state.structures.push(...pageStructure(state, outcome, outcome.observedJson));
    });
    decideLocale(state, outcome);
    learnUrlLanguage(state, stored);

    if (!relevanceChecked && state.pages.size >= RELEVANCE_SAMPLE_SIZE) {
      relevanceChecked = true;
      const samples = [...state.pages.values()].map((page) => plainText(page.content));
      if (!isRelevant(samples, options.brandDomain, options.productNames ?? [])) {
        offBrand = true;
        break;
      }
    }
  }

  await untilAborted(Promise.all(state.imageWork), signal).catch(() => undefined);
  options.signal?.throwIfAborted();

  if (!relevanceChecked && state.pages.size > 0) {
    const samples = [...state.pages.values()].map((page) => plainText(page.content));
    offBrand = !isRelevant(samples, options.brandDomain, options.productNames ?? []);
  }

  const { entries, disagreements, placedBy } = offBrand
    ? { entries: [], disagreements: 0, placedBy: {} }
    : buildEntries(state);
  const { pages, readCount } = arrangePages(entries, state.failures);
  const captionPages = [...state.pages.values()].filter((page) => page.representation === 'captions').length;
  /** What the result actually holds: pages a later locale choice removed no longer count. */
  const representations: Partial<Record<Representation, number>> = {};
  for (const page of state.pages.values()) {
    representations[page.representation] = (representations[page.representation] ?? 0) + 1;
  }
  const assessed = assessCompleteness(readCount, state.inventory.publicCount() + captionPages, 'link-closure');
  const completeness =
    state.sitemapCapped && assessed.status === 'complete' ? { ...assessed, status: 'partial' as const } : assessed;
  const notes: string[] = [];
  if (disagreements) notes.push(`${disagreements} pages had conflicting parents`);
  if (state.partlyParsed.size) notes.push(`${state.partlyParsed.size} pages could not be fully parsed`);
  if (state.stoppedByTime) notes.push('stopped at the time limit');
  if (state.sitemapCapped) notes.push('the sitemap lists more pages than were taken');
  if (state.unrendered.budget)
    notes.push(`${state.unrendered.budget} pages were read without rendering: render time spent`);
  if (state.unrendered.failures) {
    notes.push(`${state.unrendered.failures} pages were read without rendering: renders kept failing`);
  }
  if (state.stoppedByBlocks) notes.push('stopped when the site blocked us');
  if (state.stoppedByRateLimit) notes.push('stopped when the site rate-limited us');
  else if (state.pages.size >= options.maxPages && state.inventory.countBy('pending')) {
    notes.push(`stopped at the ${options.maxPages}-page limit`);
  }

  return {
    outcome: sourceOutcome(state, completeness.status === 'complete', offBrand),
    tree: {
      sourceUrl: state.scope.root,
      key: options.source.url,
      title: options.source.title ?? state.scope.root,
      pages,
      failures: state.failures,
      completeness,
      sitemapCheck: null,
      notes,
      readAt: new Date().toISOString()
    },
    inventory: state.inventory.all(),
    media: offBrand ? {} : state.media,
    representations,
    placedBy
  };
}
