/**
 * The evaluation's HTTP cache (eval-data/http-cache, git-ignored): responses our reader already fetched, so a rerun
 * reads them from disk instead of fetching them again. A cached page is only served while robots.txt still allows both
 * the requested URL and the URL the response came from. A live run also stores what each origin's robots.txt lists for
 * discovery (sitemaps, allowed paths, content signals), and an offline run replays it with every URL allowed.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

import { ALLOW_ALL_ROBOTS, isBotChallenge } from '../dist/index.js';

export const CACHE_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'eval-data', 'http-cache');
const CACHEABLE_STATUSES = new Set([200, 404, 410]);

export function cachePathOf(url, accept, dir = CACHE_DIR) {
  return join(
    dir,
    `${createHash('sha1')
      .update(`${accept ?? ''} ${url}`)
      .digest('hex')}.json.gz`
  );
}

function robotsPathOf(origin, dir) {
  return join(dir, `${createHash('sha1').update(`robots ${origin}`).digest('hex')}.robots.json`);
}

function writeAtomically(path, data) {
  writeFileSync(`${path}.${process.pid}.tmp`, data);
  renameSync(`${path}.${process.pid}.tmp`, path);
}

function replayedRobots(path) {
  if (!existsSync(path)) return ALLOW_ALL_ROBOTS;

  const snapshot = JSON.parse(readFileSync(path, 'utf8'));

  return { ...ALLOW_ALL_ROBOTS, ...snapshot, isAllowed: () => true, crawlDelayMs: 0 };
}

/**
 * Wraps a fetcher with the cache in `dir` (default eval-data/http-cache). `offline` serves only cached responses and
 * the stored robots.txt discovery inputs; `fresh` fetches everything again.
 */
export function withDiskCache(inner, { offline = false, fresh = false, dir = CACHE_DIR } = {}) {
  mkdirSync(dir, { recursive: true });
  const stats = { hits: 0, misses: 0 };
  const cached = async (path) => {
    await new Promise((resolve) => setImmediate(resolve));
    const response = JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));

    return response.bytes ? { ...response, bytes: Buffer.from(response.bytes.data) } : response;
  };
  const allowedLive = async (url) => (await inner.robots(new URL(url).origin)).isAllowed(url);

  return {
    stats,
    async robots(origin) {
      const path = robotsPathOf(origin, dir);
      if (offline) return replayedRobots(path);

      const rules = await inner.robots(origin);
      const { sitemaps, allowPaths, contentSignals } = rules;
      writeAtomically(path, JSON.stringify({ sitemaps, allowPaths, contentSignals }));

      return rules;
    },
    async get(url, options) {
      const path = cachePathOf(url, options?.accept, dir);
      if (offline) {
        if (!existsSync(path)) throw new Error(`offline: not in the cache: ${url}`);

        const hit = await cached(path);
        stats.hits += 1;

        return hit;
      }
      if (!fresh && existsSync(path) && (await allowedLive(url))) {
        const hit = await cached(path).catch(() => null);
        const servedUrl = hit?.url ?? url;
        if (hit && (servedUrl === url || (await allowedLive(servedUrl)))) {
          stats.hits += 1;

          return hit;
        }
      }

      stats.misses += 1;
      const response = await inner.get(url, options);
      if (CACHEABLE_STATUSES.has(response.status) && !response.truncated && !isBotChallenge(response)) {
        writeAtomically(path, gzipSync(JSON.stringify(response)));
      }

      return response;
    }
  };
}
