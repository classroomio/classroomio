import type { ChangelogEntry } from '$lib/utils/types';
import { parseChangelogFeed } from './changelog-feed';

const UPDATES_FEED_URL = 'https://feedback.classroomio.com/updates/feed.xml';
const FETCH_LIMIT = 30;
const FEED_FETCH_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 1000 * 60 * 60 * 3;
const KV_KEY = 'userjot:changelog:v6';

type ChangelogCacheEntry = {
  entries: ChangelogEntry[];
  fetchedAt: number;
};

export type ChangelogKvNamespace = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
};

const memoryCache: ChangelogCacheEntry = { entries: [], fetchedAt: 0 };
let inFlightFetch: Promise<ChangelogEntry[]> | null = null;

function isFresh(entry: ChangelogCacheEntry, now: number) {
  return entry.fetchedAt > 0 && now - entry.fetchedAt < CACHE_TTL_MS;
}

async function fetchFromFeed(): Promise<ChangelogEntry[]> {
  const response = await fetch(UPDATES_FEED_URL, { signal: AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`UserJot updates feed returned ${response.status}`);
  }

  return parseChangelogFeed(await response.text()).slice(0, FETCH_LIMIT);
}

async function readKv(kv: ChangelogKvNamespace | null | undefined): Promise<ChangelogCacheEntry | null> {
  if (!kv) {
    return null;
  }

  try {
    const raw = await kv.get(KV_KEY);

    return raw ? (JSON.parse(raw) as ChangelogCacheEntry) : null;
  } catch (error) {
    console.error('getChangelog error: failed to read KV', error);
    return null;
  }
}

async function writeKv(kv: ChangelogKvNamespace | null | undefined, entry: ChangelogCacheEntry) {
  if (!kv) {
    return;
  }

  try {
    await kv.put(KV_KEY, JSON.stringify(entry));
  } catch (error) {
    console.error('getChangelog error: failed to write KV', error);
  }
}

async function resolveChangelog(
  kv: ChangelogKvNamespace | null | undefined,
  now: number
): Promise<ChangelogEntry[]> {
  const kvEntry = await readKv(kv);

  if (kvEntry && isFresh(kvEntry, now)) {
    memoryCache.entries = kvEntry.entries;
    memoryCache.fetchedAt = kvEntry.fetchedAt;
    return kvEntry.entries;
  }

  try {
    const entries = await fetchFromFeed();

    memoryCache.entries = entries;
    memoryCache.fetchedAt = now;
    await writeKv(kv, { entries, fetchedAt: now });

    return entries;
  } catch (error) {
    console.error('getChangelog error:', error);

    if (memoryCache.fetchedAt > 0) {
      return memoryCache.entries;
    }

    return kvEntry?.entries ?? [];
  }
}

/**
 * Returns the published changelog entries, newest first, ready for the website and the dashboard sidebar.
 * Never throws: it returns stale cached entries when a refresh fails, and an empty list when nothing is cached.
 *
 * Source: the public UserJot updates RSS feed (`feedback.classroomio.com/updates/feed.xml`). It needs no API key
 * and carries the real entry URL, the full body and the tags, so nothing has to be matched by date. See
 * `parseChangelogFeed` for how each entry is built. Entries are `{ id, title, summary, url, videoId, coverUrl,
 * publishedAt, tags }`; a video is shown only when the entry text contains a YouTube link.
 *
 * Caching: isolate memory (L1) and Cloudflare KV (L2, key `KV_KEY`) both hold the result for 3 hours, and
 * simultaneous callers share one in-flight refresh. The key carries a version suffix, so change it whenever the
 * shape of an entry or its source changes. A new entry therefore shows up within about 3 hours. Deleting the KV
 * key helps only Workers whose in-memory copy has already expired, so it is not an instant refresh.
 *
 * Who calls it: `routes/api/changelog/+server.ts` (`?limit=1..30`) for the home page section, the blog page and
 * the dashboard, plus the changelog feed, markdown, `llms.txt` and sitemap routes. The dashboard never calls this
 * endpoint from the browser: its server route `/api/whats-new` fetches `/api/changelog?limit=5` (localhost:5174 in
 * dev, classroomio.com in production) and returns the entries to the sidebar card, which the browser may reuse for
 * 5 minutes. The sidebar card shows the newest entry the user has not opened (opened ids are kept in localStorage)
 * and its modal embeds `youtube-nocookie.com/embed/<videoId>` when `videoId` is set, or the cover image when not.
 * If the website is unreachable the dashboard route returns an empty list and the card hides itself.
 *
 * @param kv Cloudflare KV namespace for the shared cache; omit it to cache in memory only.
 */
export async function getChangelog(kv?: ChangelogKvNamespace | null): Promise<ChangelogEntry[]> {
  const now = Date.now();

  if (isFresh(memoryCache, now)) {
    return memoryCache.entries;
  }

  inFlightFetch ??= resolveChangelog(kv, now).finally(() => {
    inFlightFetch = null;
  });

  return inFlightFetch;
}
