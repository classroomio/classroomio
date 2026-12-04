import { untilAborted, withSignal } from '../fetch/abort';
import type { RobotsRules } from '../fetch/robots';
import { isShell } from '../read/representations';
import { parseSitemap } from '../sources/sitemap';
import { FetchError, type FetchResponse, type Fetcher } from '../fetch/types';
import {
  hostCarriesBrand,
  hostOwnership,
  identifiesAsBrand,
  mentionsBrand,
  registrableDomain,
  urlNamesBrand,
  type HostOwnership
} from './brand';
import {
  isNavigationLabel,
  kindFromHost,
  kindFromLinkText,
  kindFromPath,
  readHomepage,
  type PageLink,
  type SourceKind
} from './homepage';
import {
  clientRedirectTarget,
  isBotChallenge,
  isLoginWall,
  isParkedDomain,
  pageTitle,
  visibleText,
  visibleTextLength
} from './page-signals';

export interface DiscoveryFetcher extends Fetcher {
  robots(origin: string, signal?: AbortSignal): Promise<RobotsRules>;
}

export const FOUND_VIA = ['input', 'site-link', 'subdomain-probe', 'robots-allow', 'hub-link'] as const;

export type FoundVia = (typeof FOUND_VIA)[number];

/** Why a source is believed to belong to the organisation. */
export const EVIDENCE = [
  'input',
  'linked-from-site',
  'redirect-from-own-name',
  'names-itself-after-brand',
  'probe-only'
] as const;

export type Evidence = (typeof EVIDENCE)[number];

/** What a reader meets at the source's landing page. */
export const ACCESS = ['open', 'login', 'challenge'] as const;

export type Access = (typeof ACCESS)[number];

export const SKIP_REASONS = [
  'unreachable',
  /** The host refused us: a slow refusal, or a host still remembered as refusing. */
  'blocked',
  'not-found',
  'wildcard-dns',
  'same-as-homepage',
  'off-brand',
  'parked',
  'empty',
  'robots-disallowed',
  'ai-input-disallowed',
  'duplicate',
  'community',
  'hub-page',
  /** A path robots.txt allows that redirects to another host, where reading it would leave the source's scope. */
  'redirected-off-host',
  /** A path robots.txt allows that answers with a login wall reads no section of its own. */
  'login-required'
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export interface DiscoveredSource {
  kind: SourceKind;
  /** Where reading starts and the prefix it stays within. */
  url: string;
  title: string | null;
  foundVia: FoundVia;
  /** The URL that was linked or probed. */
  foundAt: string;
  redirectChain: string[];
  ownership: HostOwnership;
  evidence: Evidence;
  access: Access;
  llmsTxtUrl: string | null;
  sitemapUrls: string[];
}

export interface SkippedCandidate {
  url: string;
  foundVia: FoundVia;
  reason: SkipReason;
  detail?: string;
}

export interface SourceMap {
  inputUrl: string;
  siteUrl: string | null;
  brandDomain: string | null;
  siteTitle: string | null;
  /** The product site first, then the other sources with evidence that they belong to the organisation. */
  sources: DiscoveredSource[];
  /** Sources found only by guessing a subdomain, with nothing tying them to the organisation. Not read unconfirmed. */
  needsConfirmation: DiscoveredSource[];
  skipped: SkippedCandidate[];
  youtubeChannels: string[];
}

export interface DiscoverOptions {
  fetcher: DiscoveryFetcher;
  /** Subdomain labels tried on the brand's domain. */
  probeLabels?: string[];
  /** Label used to detect wildcard DNS; random by default. */
  wildcardLabel?: string;
  /** How long discovery may take in all, in ms; what has been found when it passes is returned. Default 60 s. */
  deadlineMs?: number;
  /** How long one guessed subdomain may take, in ms. Default 15 s. */
  probeTimeoutMs?: number;
}

interface Candidate {
  url: string;
  foundVia: FoundVia;
  kindHint: SourceKind | null;
}

interface Landing {
  response: FetchResponse;
  chain: string[];
}

interface LlmsTxt {
  url: string;
  links: PageLink[];
}

export const DEFAULT_PROBE_LABELS = ['help', 'support', 'docs', 'kb', 'knowledge', 'helpcenter', 'academy', 'learn'];

export const DEFAULT_DISCOVERY_DEADLINE_MS = 60_000;
export const DEFAULT_PROBE_TIMEOUT_MS = 15_000;
const MAX_CLIENT_REDIRECTS = 3;
const MIN_VISIBLE_TEXT = 200;
/** Product-site pages read for links to documentation hosts; nav pages with documentation words are few. */
const MAX_HUB_PAGES = 8;
/** Child pages under its path that make a product-site page a section of its own rather than a page of links. */
const MIN_SECTION_PAGES = 10;
/** Links to the same source tried in turn as its entry point, so one broken link does not lose the source. */
const MAX_ENTRY_POINTS = 3;
/** A hung hub page must not hold the discovery budget: hub reads end after this long. */
const HUB_TIMEOUT_MS = 15_000;
/** Paths a login-protected host's robots.txt explicitly allows, tried as entry points. */
const MAX_ALLOWED_PATHS = 3;
const SITEMAP_PATHS = ['/sitemap.xml', '/sitemap_index.xml', '/sitemap-index.xml'];
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

/** Resolves to `fallback` when `work` is still running after `ms`; the late result is dropped. */
function withinTime<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), Math.max(ms, 0));
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

/** Adds https:// when the scheme is missing and normalises the URL, e.g. `acme.cloud` → `https://acme.cloud/`. */
export function normalizeInputUrl(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  return new URL(withScheme).href;
}

async function landOn(fetcher: Fetcher, url: string): Promise<Landing> {
  const chain: string[] = [];
  let response = await fetcher.get(url);

  for (let hop = 0; ; hop += 1) {
    chain.push(...response.redirects);
    const target = hop < MAX_CLIENT_REDIRECTS && response.status < 400 ? clientRedirectTarget(response) : null;
    if (!target || target === response.url) break;

    chain.push(response.url);
    response = await fetcher.get(target);
  }

  return { response, chain: [...chain, response.url] };
}

/**
 * Where a source starts. Hosts that belong to the brand, or carry its name, are read from their root; any other host
 * only within the directory of the page that was linked.
 */
function sourceRoot(url: string, foundVia: FoundVia, siteHost: string, brandDomain: string): string {
  if (foundVia === 'input' || foundVia === 'robots-allow') return url;

  const parsed = new URL(url);
  if (parsed.host === siteHost) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const depth = segments[0] === 'hc' && segments[1] ? 2 : 1;

    return `${parsed.origin}/${segments.slice(0, depth).join('/')}`;
  }

  const brandedHost = hostCarriesBrand(parsed.hostname, brandDomain);
  if (brandedHost) return `${parsed.origin}/`;

  return directoryRoot(url);
}

/** The directory a page sits in: a reading root that stays beside it rather than over the whole host. */
function directoryRoot(url: string): string {
  const parsed = new URL(url);

  return `${parsed.origin}${parsed.pathname.replace(/[^/]*$/, '')}`;
}

/** Video platforms are read as channels (`youtubeChannels`), never as documentation sources. */
const VIDEO_HOST = /(^|\.)(youtube\.com|youtu\.be)$/i;

function candidatesFromLinks(links: PageLink[], siteHost: string, brandDomain: string): Candidate[] {
  const candidates: Candidate[] = [];

  for (const link of links) {
    const host = new URL(link.url).host;
    if (VIDEO_HOST.test(new URL(link.url).hostname)) continue;

    if (host === siteHost) {
      const kind = kindFromPath(link.url);
      if (kind) candidates.push({ url: link.url, foundVia: 'site-link', kindHint: kind });
      continue;
    }

    const kindByHost = kindFromHost(host);
    const kindByText = isNavigationLabel(link.text) ? kindFromLinkText(link.text) : null;
    const kind = kindByHost ?? kindFromPath(link.url) ?? kindByText;
    if (!kind) continue;
    if (hostOwnership(host, brandDomain) === 'foreign' && !kindByHost && !kindByText) continue;

    candidates.push({ url: link.url, foundVia: 'site-link', kindHint: kind });
  }

  return candidates;
}

/** The source a candidate would be read as: its root on a branded host or the product site, else its directory. */
function candidateKey(candidate: Candidate, siteHost: string, brandDomain: string): string {
  return sourceRoot(candidate.url, 'site-link', siteHost, brandDomain);
}

/** A hub or metadata link to a documentation host. Site links outrank guesses at the same key. */
function addCandidate(groups: Map<string, Candidate[]>, candidate: Candidate, siteHost: string, brandDomain: string) {
  const key = candidateKey(candidate, siteHost, brandDomain);
  const group = groups.get(key);
  if (!group) {
    groups.set(key, [candidate]);
    return;
  }

  if (group.some((entry) => entry.url === candidate.url)) return;
  if (group[0].foundVia === 'subdomain-probe' && candidate.foundVia !== 'subdomain-probe') group.unshift(candidate);
  else group.push(candidate);
}

function skipReasonFor(error: unknown): SkipReason {
  if (error instanceof FetchError && error.reason === 'robots-disallowed') return 'robots-disallowed';
  if (error instanceof FetchError && error.reason === 'blocked') return 'blocked';

  return 'unreachable';
}

/** Settles as `work` does, or rejects with a discovery time-limit timeout once `ms` has passed. */
function beforeDeadline<T>(work: Promise<T>, ms: number, url: string): Promise<T> {
  return untilAborted(work, AbortSignal.timeout(Math.max(0, Math.ceil(ms)))).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new FetchError('timeout', url, 'discovery time limit');
    }

    throw error;
  });
}

/** The fetcher with every request ended when `signal` aborts. */
function signalledFetcher(fetcher: DiscoveryFetcher, signal: AbortSignal): DiscoveryFetcher {
  return {
    get: (url, options) => fetcher.get(url, withSignal(options, signal)),
    robots: (origin) => untilAborted(fetcher.robots(origin, signal), signal)
  };
}

/** The sitemaps robots.txt declares, wherever they are hosted, else the first conventional one on the origin. */
async function firstSitemap(fetcher: Fetcher, origin: string, fromRobots: string[]): Promise<string[]> {
  const declared = fromRobots.filter((url) => {
    try {
      const protocol = new URL(url).protocol;

      return protocol === 'http:' || protocol === 'https:';
    } catch {
      return false;
    }
  });
  if (declared.length) return declared;

  for (const path of SITEMAP_PATHS) {
    try {
      const response = await fetcher.get(`${origin}${path}`, { accept: 'application/xml,text/xml' });
      if (response.status === 200 && parseSitemap(response.body).kind !== 'unknown') {
        return [response.url];
      }
    } catch {
      continue;
    }
  }

  return [];
}

async function findLlmsTxt(fetcher: Fetcher, rootUrl: string): Promise<LlmsTxt | null> {
  const root = new URL(rootUrl);
  const prefix = root.pathname.replace(/\/$/, '');
  const locations = [...new Set([`${root.origin}${prefix}/llms.txt`, `${root.origin}/llms.txt`])];

  for (const location of locations) {
    try {
      const response = await fetcher.get(location, { accept: 'text/plain,text/markdown' });
      const contentType = response.headers['content-type'] ?? '';
      const links = [...response.body.matchAll(MARKDOWN_LINK)]
        .map((match) => ({ text: match[1], url: match[2] }))
        .filter((link) => URL.canParse(link.url));
      if (response.status === 200 && !contentType.includes('html') && links.length) return { url: response.url, links };
    } catch {
      continue;
    }
  }

  return null;
}

/** Allowed paths that are machinery, not reading: admin screens, APIs, scripts, assets and CMS internals. */
const NON_CONTENT_PATH =
  /(^|\/)(admin|ajax|api|assets?|static|wp-[^/]*|cgi-bin|_next|xmlrpc)(\/|$)|\.(php|js|css|json|xml)$/i;

/**
 * Entry points behind a login landing: a host whose portal is closed may still publish public sections that its
 * robots.txt explicitly allows (`Allow: /wiki/`). Only literal paths on the host that landed are tried, sections
 * (paths ending in `/`) first, never machinery, and none when the host refuses AI input. Only hosts already shown to be
 * the organisation's are asked, so a path that stays on that host needs no brand mention of its own.
 */
async function allowedPathCandidates(fetcher: DiscoveryFetcher, sourceUrl: string): Promise<Candidate[]> {
  let origin: string;
  try {
    origin = new URL(sourceUrl).origin;
  } catch {
    return [];
  }

  let robots: RobotsRules;
  try {
    robots = await fetcher.robots(origin);
  } catch {
    return [];
  }
  if (robots.contentSignals['ai-input'] === 'no') return [];

  const contentPaths = robots.allowPaths.filter((path) => path.length > 1 && !NON_CONTENT_PATH.test(path));
  const sectionsFirst = [
    ...contentPaths.filter((path) => path.endsWith('/')),
    ...contentPaths.filter((path) => !path.endsWith('/'))
  ];

  return sectionsFirst
    .slice(0, MAX_ALLOWED_PATHS)
    .map((path) => ({ url: `${origin}${path}`, foundVia: 'robots-allow' as const, kindHint: null }));
}

/** Whether a confirmed, open source already reads this path, so an allowed entry point would repeat it. */
function coveredByOpenSource(candidate: Candidate, sources: DiscoveredSource[]): boolean {
  const target = new URL(candidate.url);

  return sources.some((source) => {
    if (source.access !== 'open' || source.evidence === 'probe-only') return false;

    const root = new URL(source.url);
    const prefix = root.pathname === '/' ? '/' : `${root.pathname.replace(/\/$/, '')}/`;

    return root.origin === target.origin && target.pathname.startsWith(prefix);
  });
}

/**
 * Finds what an organisation publishes that a course could be built from: its product site, plus help, docs and
 * learning sites reached from its own pages or by guessing common subdomains. A source is accepted only with evidence
 * that it belongs to the organisation. Spends no model tokens.
 */
export async function discoverSources(inputUrl: string, options: DiscoverOptions): Promise<SourceMap> {
  const probeLabels = options.probeLabels ?? DEFAULT_PROBE_LABELS;
  const wildcardLabel = options.wildcardLabel ?? `cio-probe-${Math.random().toString(36).slice(2, 10)}`;
  const startedAt = performance.now();
  const deadlineMs = options.deadlineMs ?? DEFAULT_DISCOVERY_DEADLINE_MS;
  const fetcher = signalledFetcher(options.fetcher, AbortSignal.timeout(deadlineMs));
  const probeTimeoutMs = options.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  const remainingMs = () => deadlineMs - (performance.now() - startedAt);
  const map: SourceMap = {
    inputUrl,
    siteUrl: null,
    brandDomain: null,
    siteTitle: null,
    sources: [],
    needsConfirmation: [],
    skipped: [],
    youtubeChannels: []
  };

  let home: Landing;
  try {
    home = await beforeDeadline(landOn(fetcher, normalizeInputUrl(inputUrl)), remainingMs(), inputUrl);
  } catch (error) {
    map.skipped.push({ url: inputUrl, foundVia: 'input', reason: skipReasonFor(error), detail: String(error) });

    return map;
  }

  const homeUrl = new URL(home.response.url);
  const brandDomain = registrableDomain(homeUrl.hostname);
  const isScopedInput = new URL(home.chain[0]).pathname.replace(/\/$/, '') !== '';
  const homepage = readHomepage(home.response.body, home.response.url);
  map.siteUrl = `${homeUrl.origin}/`;
  map.brandDomain = brandDomain;
  map.siteTitle = pageTitle(home.response.body);
  map.youtubeChannels = homepage.youtubeChannels;

  let siteRobots: RobotsRules;
  try {
    siteRobots = await beforeDeadline(fetcher.robots(homeUrl.origin), remainingMs(), `${homeUrl.origin}/robots.txt`);
  } catch (error) {
    map.skipped.push({ url: map.siteUrl, foundVia: 'input', reason: skipReasonFor(error), detail: String(error) });

    return map;
  }
  if (siteRobots.contentSignals['ai-input'] === 'no') {
    map.skipped.push({ url: map.siteUrl, foundVia: 'input', reason: 'ai-input-disallowed' });

    return map;
  }

  const [llmsTxt, siteSitemaps] = await Promise.all([
    withinTime(findLlmsTxt(fetcher, isScopedInput ? home.response.url : map.siteUrl), remainingMs(), null),
    withinTime(firstSitemap(fetcher, homeUrl.origin, siteRobots.sitemaps), remainingMs(), [] as string[])
  ]);
  const homeAccess = accessOf(home.response);
  if (homeAccess === 'open' && home.response.status >= 400) {
    const notFound = home.response.status === 404 || home.response.status === 410;
    map.skipped.push({
      url: home.response.url,
      foundVia: 'input',
      reason: notFound ? 'not-found' : 'unreachable',
      detail: `${home.response.status}`
    });
  } else {
    map.sources.push({
      kind: 'product-site',
      url: isScopedInput ? home.response.url : map.siteUrl,
      title: map.siteTitle,
      foundVia: 'input',
      foundAt: inputUrl,
      redirectChain: home.chain,
      ownership: 'own',
      evidence: 'input',
      access: homeAccess,
      llmsTxtUrl: llmsTxt?.url ?? null,
      sitemapUrls: siteSitemaps
    });
  }

  const siteHost = homeUrl.host;
  const siteLinks = [...homepage.links, ...(llmsTxt?.links ?? [])];
  const candidates = new Map<string, Candidate[]>();
  for (const candidate of candidatesFromLinks(siteLinks, siteHost, brandDomain)) {
    addCandidate(candidates, candidate, siteHost, brandDomain);
  }
  for (const label of probeLabels) {
    const candidate: Candidate = {
      url: `https://${label}.${brandDomain}/`,
      foundVia: 'subdomain-probe',
      kindHint: null
    };
    const key = candidateKey(candidate, siteHost, brandDomain);
    if (!candidates.has(key)) candidates.set(key, [candidate]);
  }

  const hubGroups = [...candidates.values()];
  const hubCandidates: Candidate[] = [];
  for (let index = 0; hubCandidates.length < MAX_HUB_PAGES; index += 1) {
    let advanced = false;
    for (const group of hubGroups) {
      const candidate = group[index];
      if (!candidate) continue;

      advanced = true;
      if (new URL(candidate.url).host === siteHost && hubCandidates.length < MAX_HUB_PAGES) {
        hubCandidates.push(candidate);
      }
    }
    if (!advanced) break;
  }
  const wildcardFetcher = signalledFetcher(
    fetcher,
    AbortSignal.timeout(Math.max(0, Math.ceil(Math.min(probeTimeoutMs, remainingMs()))))
  );
  const landings = new Map<string, Landing>();
  const landingReads = new Map<string, Promise<Landing>>();
  const hubReads = hubCandidates.map((candidate) =>
    withinTime(
      readHub(fetcher, candidate, siteHost, brandDomain, landings, landingReads),
      Math.min(HUB_TIMEOUT_MS, remainingMs()),
      null
    )
  );
  const wildcardRead =
    probeLabels.length === 0
      ? null
      : withinTime(landOn(wildcardFetcher, `https://${wildcardLabel}.${brandDomain}/`), remainingMs(), null);
  const context: ResolveContext = {
    fetcher,
    brandDomain,
    siteHost,
    homeUrl: home.response.url,
    homeTitle: map.siteTitle,
    wildcardSignature: null,
    wildcardPlain: null,
    landings,
    landingReads
  };
  let probedContext: Promise<ResolveContext> | null = null;
  const probeContext = () => {
    probedContext ??= (wildcardRead ?? Promise.resolve(null)).then((wildcard) => {
      if (!wildcard || wildcard.response.status >= 400) return context;

      return {
        ...context,
        wildcardSignature: signature(wildcard.response, wildcardLabel),
        wildcardPlain: signature(wildcard.response, null)
      };
    });

    return probedContext;
  };

  const metadata = new Map<DiscoveredSource, Promise<DiscoveredSource>>();
  /** Keeps a source that resolved before its group timed out: publishing as each lands loses no entry point. */
  const resolveWithin = async (group: Candidate[]): Promise<Array<DiscoveredSource | SkippedCandidate>> => {
    const isProbe = group[0].foundVia === 'subdomain-probe';
    const limitMs = isProbe ? Math.max(0, Math.min(probeTimeoutMs, remainingMs())) : remainingMs();
    const base = isProbe ? await probeContext() : context;
    const groupContext = isProbe
      ? { ...base, fetcher: signalledFetcher(fetcher, AbortSignal.timeout(Math.max(0, Math.ceil(limitMs)))) }
      : base;
    const landed: DiscoveredSource[] = [];
    const publish = (source: DiscoveredSource) => {
      landed.push(source);
      metadata.set(source, withinTime(withMetadata(source, fetcher), remainingMs(), source));
    };
    const results = await withinTime(resolveGroup(group, groupContext, publish), limitMs, []);
    if (results.length) return results;

    return landed.length ? landed : [timedOut(group[0])];
  };
  /** Sources confirmed while other groups are still resolving expand their links at once, so one hung group cannot
   * hold the second hop back. Hub links join the same queue as each hub read lands. Late links resolve in their own
   * group, and the tail dedupe keeps the confirmed copy when a guess covered the same source. */
  const groups: Array<{ key: string; group: Candidate[]; started: boolean }> = [...candidates].map(([key, group]) => ({
    key,
    group,
    started: false
  }));
  const finished = new Map<
    { key: string; group: Candidate[]; started: boolean },
    Array<DiscoveredSource | SkippedCandidate>
  >();
  const inFlight = new Map<number, Promise<void>>();
  let nextGroupId = 0;
  /** Whether this exact URL was already read, whatever root it landed on: a distinct URL under a read root still resolves. */
  const attempted = (link: Candidate) =>
    groups.some((entry) => finished.has(entry) && entry.group.some((candidate) => candidate.url === link.url));
  const admitLink = (link: Candidate) => {
    if (attempted(link)) return;

    const key = candidateKey(link, siteHost, brandDomain);
    const pending = groups.find((entry) => !entry.started && entry.key === key);
    if (!pending) {
      groups.push({ key, group: [link], started: false });

      return;
    }

    if (pending.group.some((entry) => entry.url === link.url)) return;
    if (pending.group[0].foundVia === 'subdomain-probe' && link.foundVia !== 'subdomain-probe') {
      pending.group.unshift(link);
    } else {
      pending.group.push(link);
    }
  };
  const admitSecondHop = (source: DiscoveredSource) => {
    for (const linked of linkedDocumentation(source, context)) admitLink(linked);
  };
  const pump = () => {
    for (const entry of groups) {
      if (entry.started) continue;

      entry.started = true;
      const id = nextGroupId;
      nextGroupId += 1;
      const run = resolveWithin(entry.group).then((results) => {
        inFlight.delete(id);
        finished.set(entry, results);
        for (const result of results) {
          if (!('reason' in result)) admitSecondHop(result);
        }
        pump();
      });
      inFlight.set(id, run);
    }
  };
  pump();
  const landHub = async (hubRead: Promise<Hub | null>) => {
    const hub = await hubRead;
    if (!hub) return;

    for (const linked of hub.linked) admitLink(linked);
    pump();
  };
  await Promise.all(hubReads.map((hubRead) => landHub(hubRead)));
  while (inFlight.size) await Promise.all([...inFlight.values()]);
  const resolved = groups.flatMap((entry) => finished.get(entry) ?? []);

  const acceptedSources = resolved.filter((result): result is DiscoveredSource => !('reason' in result));
  const loginSources = acceptedSources.filter(
    (source) => source.access === 'login' && source.evidence !== 'probe-only'
  );
  const allowedCandidates = new Map<string, Candidate>();
  const allowedLists = await Promise.all(
    loginSources.map((source) =>
      withinTime(allowedPathCandidates(fetcher, source.url), remainingMs(), [] as Candidate[])
    )
  );
  for (const candidate of allowedLists.flat()) {
    if (allowedCandidates.has(candidate.url) || coveredByOpenSource(candidate, acceptedSources)) continue;

    allowedCandidates.set(candidate.url, candidate);
  }
  const allowedResolved = (
    await Promise.all([...allowedCandidates.values()].map((candidate) => resolveWithin([candidate])))
  ).flat();

  const probeOnlyLast = (result: DiscoveredSource | SkippedCandidate) =>
    'reason' in result || result.evidence !== 'probe-only' ? 0 : 1;
  const seenRoots = new Map<string, DiscoveredSource>();
  const found: DiscoveredSource[] = [];
  const results = [...resolved, ...allowedResolved].sort((a, b) => probeOnlyLast(a) - probeOnlyLast(b));
  for (const result of results) {
    if ('reason' in result) {
      map.skipped.push(result);
      continue;
    }

    const rootKey = result.url.replace(/\/$/, '');
    const existing = seenRoots.get(rootKey);
    if (existing) {
      map.skipped.push({ url: result.foundAt, foundVia: result.foundVia, reason: 'duplicate', detail: existing.url });
      continue;
    }

    seenRoots.set(rootKey, result);
    found.push(result);
  }

  const withSitemaps = await Promise.all(found.map((source) => metadata.get(source) ?? source));
  for (const source of withSitemaps) {
    if (source.evidence === 'probe-only') map.needsConfirmation.push(source);
    else map.sources.push(source);
  }

  return map;
}

/** Tries a source's entry points in turn within the attempt limit: every entry whose landing reads as a different
 * source is kept as it resolves, so a later entry point that stalls loses neither the source nor its links. */
async function resolveGroup(
  group: Candidate[],
  context: ResolveContext,
  publish: (source: DiscoveredSource) => void
): Promise<Array<DiscoveredSource | SkippedCandidate>> {
  const sources: DiscoveredSource[] = [];
  const skips: SkippedCandidate[] = [];
  for (const candidate of group.slice(0, MAX_ENTRY_POINTS)) {
    const result = await resolveCandidate(candidate, context);
    if ('reason' in result) {
      skips.push(result);
      continue;
    }

    if (sources.some((source) => source.url === result.url)) continue;

    sources.push(result);
    publish(result);
  }

  return [...sources, ...(sources.length ? [] : skips.slice(0, 1))];
}

function timedOut(candidate: Candidate): SkippedCandidate {
  return { url: candidate.url, foundVia: candidate.foundVia, reason: 'unreachable', detail: 'discovery time limit' };
}

interface ResolveContext {
  fetcher: DiscoveryFetcher;
  brandDomain: string;
  siteHost: string;
  homeUrl: string;
  homeTitle: string | null;
  wildcardSignature: string | null;
  /** The wildcard answer without masking, so identical catch-all pages match before masking can split them. */
  wildcardPlain: string | null;
  /** Pages already fetched while reading hubs, so a hub is not downloaded twice. */
  landings: Map<string, Landing>;
  /** Landing reads still running, shared between hub and candidate resolution of the same URL. */
  landingReads: Map<string, Promise<Landing>>;
}

interface Hub {
  candidate: Candidate;
  landing: Landing;
  /** Links on the hub to documentation on other hosts. */
  linked: Candidate[];
}

/**
 * The landing at a URL: read already, still being read for a hub or another entry point, or read now and kept. A read
 * that fails leaves the cache, so a later attempt can still ask.
 */
function landingAt(
  fetcher: Fetcher,
  target: string,
  landings: Map<string, Landing>,
  reads: Map<string, Promise<Landing>>
): Promise<Landing> {
  const cached = landings.get(target);
  if (cached) return Promise.resolve(cached);

  const pending = reads.get(target);
  if (pending) return pending;

  const read = landOn(fetcher, target);
  reads.set(target, read);
  read.then(
    (landing) => {
      reads.delete(target);
      landings.set(target, landing);
    },
    () => {
      if (reads.get(target) === read) reads.delete(target);
    }
  );

  return read;
}

/**
 * A product-site page whose path names documentation (`/support`, `/developers`) is usually a page of links to where the
 * documentation lives. Its links to other hosts become candidates; the page itself is judged later as a section.
 */
async function readHub(
  fetcher: Fetcher,
  candidate: Candidate,
  siteHost: string,
  brandDomain: string,
  landings: Map<string, Landing>,
  reads: Map<string, Promise<Landing>>
): Promise<Hub | null> {
  try {
    const landing = await landingAt(fetcher, candidate.url, landings, reads);
    if (landing.response.status >= 400) return null;

    const links = readHomepage(landing.response.body, landing.response.url).links;
    const external = new URL(landing.response.url).host !== siteHost;
    const linked = candidatesFromLinks(links, siteHost, brandDomain)
      .filter((entry) => new URL(entry.url).host !== siteHost)
      .map((entry) => (external ? { ...entry, foundVia: 'hub-link' as const } : entry));

    return { candidate, landing, linked };
  } catch {
    return null;
  }
}

/**
 * Documentation a source's landing page links to on another host of the organisation: a help centre's link to its API
 * reference or academy. Only hosts on the brand's domain, or on the linking source's own domain, so a help centre's links
 * to its vendor or to other companies are not taken.
 */
function linkedDocumentation(source: DiscoveredSource, context: ResolveContext): Candidate[] {
  const landing = context.landings.get(source.foundAt);
  if (!landing || source.access !== 'open' || source.evidence === 'probe-only') return [];

  const sourceHost = new URL(landing.response.url).hostname;
  const sourceDomain = registrableDomain(sourceHost);
  const links = readHomepage(landing.response.body, landing.response.url).links;

  return candidatesFromLinks(links, context.siteHost, context.brandDomain).filter((candidate) => {
    const hostname = new URL(candidate.url).hostname;
    const related =
      hostOwnership(hostname, context.brandDomain) === 'own' || registrableDomain(hostname) === sourceDomain;

    return hostname !== sourceHost && new URL(candidate.url).host !== context.siteHost && related;
  });
}

/** The host a page names as its canonical address, wherever it is. */
function canonicalHost(html: string, pageUrl: string): string | null {
  const href =
    html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1] ??
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i)?.[1];
  if (!href) return null;

  try {
    return new URL(href, pageUrl).host;
  } catch {
    return null;
  }
}

/** Distinct pages on the product site the page links to under its own root path. */
function childPageCount(response: FetchResponse, root: string): number {
  const rootPath = new URL(root).pathname.replace(/\/$/, '');
  const children = new Set<string>();
  for (const link of readHomepage(response.body, response.url).links) {
    const parsed = new URL(link.url);
    if (parsed.origin !== new URL(root).origin) continue;

    const path = parsed.pathname.replace(/\/$/, '');
    if (path.startsWith(`${rootPath}/`)) children.add(path);
  }

  return children.size;
}

/**
 * What a guessed host answered, with the guessed label masked so a catch-all page that echoes the host it was asked for
 * still matches. Two answers match only when their path, title and visible text are the same.
 */
function signature(response: FetchResponse, probedLabel: string | null): string {
  const masked = (text: string) =>
    probedLabel ? text.toLowerCase().split(probedLabel.toLowerCase()).join('*') : text.toLowerCase();
  const title = masked(pageTitle(response.body) ?? '');
  const text = masked(visibleText(response.body));

  return `${new URL(response.url).pathname}|${title}|${text}`;
}

function accessOf(response: FetchResponse): Access {
  if (isBotChallenge(response)) return 'challenge';
  if (isLoginWall(response)) return 'login';

  return 'open';
}

function evidenceFor(candidate: Candidate, landing: Landing, access: Access, brandDomain: string): Evidence {
  if (candidate.foundVia === 'site-link' || candidate.foundVia === 'robots-allow') return 'linked-from-site';

  const namesItself = access === 'open' && identifiesAsBrand(landing.response.body, brandDomain);
  if (candidate.foundVia !== 'subdomain-probe') return namesItself ? 'names-itself-after-brand' : 'probe-only';

  const probedHost = new URL(candidate.url).host;
  const leftProbedHost = landing.chain.some((url) => new URL(url).host !== probedHost);
  if (leftProbedHost) return 'redirect-from-own-name';
  if (namesItself) return 'names-itself-after-brand';

  return 'probe-only';
}

async function resolveCandidate(
  candidate: Candidate,
  context: ResolveContext
): Promise<DiscoveredSource | SkippedCandidate> {
  const skip = (reason: SkipReason, detail?: string): SkippedCandidate => ({
    url: candidate.url,
    foundVia: candidate.foundVia,
    reason,
    ...(detail ? { detail } : {})
  });

  let landing: Landing;
  try {
    landing = await landingAt(context.fetcher, candidate.url, context.landings, context.landingReads);
  } catch (error) {
    return skip(skipReasonFor(error), error instanceof FetchError ? error.message : String(error));
  }

  const { response } = landing;
  const finalUrl = new URL(response.url);
  const ownership = hostOwnership(finalUrl.hostname, context.brandDomain);
  const access = accessOf(response);

  if (response.status === 404 || response.status === 410) return skip('not-found');
  const probedLabel = new URL(candidate.url).hostname.split('.')[0];
  if (candidate.foundVia === 'subdomain-probe' && context.wildcardPlain === signature(response, null)) {
    return skip('wildcard-dns');
  }
  if (
    candidate.foundVia === 'subdomain-probe' &&
    context.wildcardSignature === signature(response, probedLabel) &&
    visibleText(response.body).toLowerCase().includes(probedLabel.toLowerCase())
  ) {
    return skip('wildcard-dns');
  }
  const isAllowedPath = candidate.foundVia === 'robots-allow';
  if (isAllowedPath && finalUrl.host !== new URL(candidate.url).host) return skip('redirected-off-host', response.url);
  if (isAllowedPath && access !== 'open') return skip('login-required', response.url);
  if (response.url === context.homeUrl) return skip('same-as-homepage');
  const copiesSite =
    (context.homeTitle !== null && pageTitle(response.body) === context.homeTitle) ||
    canonicalHost(response.body, response.url) === context.siteHost;
  if (ownership === 'foreign' && copiesSite) return skip('same-as-homepage', response.url);
  if (access === 'open') {
    if (response.status >= 400) return skip('unreachable', `${response.status}`);
    if (isParkedDomain(response)) return skip('parked', response.url);
    if (visibleTextLength(response.body) < MIN_VISIBLE_TEXT && !isShell(response)) return skip('empty', response.url);
  }
  const tiedToBrand =
    mentionsBrand(response.body, context.brandDomain) || urlNamesBrand(response.url, context.brandDomain);
  if (ownership === 'foreign' && !isAllowedPath && !tiedToBrand) return skip('off-brand', response.url);

  const kind =
    candidate.kindHint ??
    kindFromHost(finalUrl.hostname) ??
    kindFromPath(response.url) ??
    kindFromHost(new URL(candidate.url).hostname);
  if (kind === 'community') return skip('community', response.url);

  let robots: RobotsRules;
  try {
    robots = await context.fetcher.robots(finalUrl.origin);
  } catch (error) {
    return skip(skipReasonFor(error), error instanceof FetchError ? error.message : String(error));
  }
  if (robots.contentSignals['ai-input'] === 'no') return skip('ai-input-disallowed', response.url);

  const allowBase = new URL(candidate.url);
  const allowKept =
    !isAllowedPath || finalUrl.host !== allowBase.host || finalUrl.pathname.startsWith(allowBase.pathname);
  const url = allowKept
    ? sourceRoot(
        candidate.foundVia === 'robots-allow' ? candidate.url : response.url,
        candidate.foundVia,
        context.siteHost,
        context.brandDomain
      )
    : directoryRoot(response.url);
  const onProductSite = finalUrl.host === context.siteHost && candidate.foundVia === 'site-link';
  if (onProductSite && childPageCount(response, url) < MIN_SECTION_PAGES) return skip('hub-page', response.url);

  return {
    kind: kind ?? 'help-center',
    url,
    title: pageTitle(response.body),
    foundVia: candidate.foundVia,
    foundAt: candidate.url,
    redirectChain: landing.chain,
    ownership,
    evidence: evidenceFor(candidate, landing, access, context.brandDomain),
    access,
    llmsTxtUrl: null,
    sitemapUrls: []
  };
}

/** The source with its llms.txt and sitemaps filled in; a lookup that fails leaves its field empty. */
async function withMetadata(source: DiscoveredSource, fetcher: DiscoveryFetcher): Promise<DiscoveredSource> {
  const origin = new URL(source.url).origin;
  const [sitemapUrls, llmsTxt] = await Promise.all([
    fetcher.robots(origin).then(
      (robots) => firstSitemap(fetcher, origin, robots.sitemaps),
      () => [] as string[]
    ),
    findLlmsTxt(fetcher, source.url)
  ]);

  return { ...source, llmsTxtUrl: llmsTxt?.url ?? null, sitemapUrls };
}
