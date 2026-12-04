import type { PageLink } from '../discover/homepage';
import type { InventoryEntry, InventoryOrigin, InventoryStatus } from './types';

const TRACKING_PARAMETER = /^(utm_|fbclid$|gclid$|_gl$|mc_cid$|mc_eid$|hsa_)/i;
const NOT_PUBLIC: ReadonlySet<InventoryStatus> = new Set([
  'restricted',
  'out-of-scope',
  'other-locale',
  'duplicate',
  'robots-excluded',
  'not-found',
  'index',
  'empty'
]);

/** One spelling per page: no fragment, no tracking parameters, no trailing slash except on the root. */
export function normalizePageUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  for (const name of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMETER.test(name)) parsed.searchParams.delete(name);
  }
  if (parsed.pathname !== '/' && parsed.pathname.endsWith('/')) parsed.pathname = parsed.pathname.slice(0, -1);

  return parsed.href;
}

/** Pages waiting to be read, by rank (lowest first), and first in, first out within a rank. */
class RankedQueue {
  private readonly buckets = new Map<number, { nodes: Array<{ key: string; token: number }>; head: number }>();
  private readonly ranks: number[] = [];

  push(rank: number, key: string, token: number): void {
    let bucket = this.buckets.get(rank);
    if (!bucket) {
      bucket = { nodes: [], head: 0 };
      this.buckets.set(rank, bucket);
      const at = this.ranks.findIndex((existing) => existing > rank);
      this.ranks.splice(at < 0 ? this.ranks.length : at, 0, rank);
    }
    bucket.nodes.push({ key, token });
  }

  /** Takes keys in order until `accept` takes one; rejected keys are dropped. */
  take(accept: (rank: number, key: string, token: number) => boolean): string | undefined {
    while (this.ranks.length) {
      const rank = this.ranks[0];
      const bucket = this.buckets.get(rank)!;
      while (bucket.head < bucket.nodes.length) {
        const node = bucket.nodes[bucket.head];
        bucket.head += 1;
        if (accept(rank, node.key, node.token)) return node.key;
      }

      this.buckets.delete(rank);
      this.ranks.shift();
    }

    return undefined;
  }
}

/**
 * Every page a source is known to have, with how each was learned and what became of it. With `rank`, waiting pages
 * are read lowest rank first; a page's rank is taken when it is queued, and again when its link text or origin changes.
 */
export class Inventory {
  private readonly entries = new Map<string, InventoryEntry>();
  private readonly queue = new RankedQueue();
  /** Rank each waiting page was queued at; a page leaves it when it is taken or settled. */
  private readonly queuedAt = new Map<string, { rank: number; token: number }>();
  /** Unique stamp of each enqueue, so a retry's new queue node wins over the stale one it replaces. */
  private queueToken = 0;

  constructor(private readonly rank: (entry: InventoryEntry) => number = () => 0) {}

  add(url: string, origin: InventoryOrigin, linkText?: string): InventoryEntry {
    const key = normalizePageUrl(url);
    const existing = this.entries.get(key);
    if (existing) {
      existing.origins.add(origin);
      if (linkText && !existing.linkText) existing.linkText = linkText;
      if (this.queuedAt.has(key)) this.enqueue(existing);

      return existing;
    }

    const entry: InventoryEntry = {
      key,
      url,
      origins: new Set([origin]),
      status: 'pending',
      listedAt: this.entries.size,
      ...(linkText ? { linkText } : {})
    };
    this.entries.set(key, entry);
    this.enqueue(entry);

    return entry;
  }

  mark(url: string, status: InventoryStatus, detail?: string): void {
    const entry = this.entries.get(normalizePageUrl(url)) ?? this.add(url, 'link');
    entry.status = status;
    if (detail) entry.detail = detail;
    if (status !== 'pending') this.queuedAt.delete(entry.key);
  }

  /** Queues a page again, after every page of its rank already waiting. */
  retry(url: string): void {
    const entry = this.entries.get(normalizePageUrl(url));
    if (!entry) return;

    entry.status = 'pending';
    this.queuedAt.delete(entry.key);
    this.enqueue(entry);
  }

  /** How many pages are waiting to be read. */
  pendingCount(): number {
    return this.queuedAt.size;
  }

  get(url: string): InventoryEntry | undefined {
    return this.entries.get(normalizePageUrl(url));
  }

  has(url: string): boolean {
    return this.entries.has(normalizePageUrl(url));
  }

  /** The next page to read: the waiting page with the lowest rank, the oldest among equals. */
  nextPending(): InventoryEntry | undefined {
    const key = this.queue.take((rank, candidate, token) => {
      const queued = this.queuedAt.get(candidate);
      const live =
        queued?.rank === rank && queued.token === token && this.entries.get(candidate)?.status === 'pending';
      if (live) this.queuedAt.delete(candidate);

      return live;
    });

    return key === undefined ? undefined : this.entries.get(key);
  }

  private enqueue(entry: InventoryEntry): void {
    const rank = this.rank(entry);
    if (this.queuedAt.get(entry.key)?.rank === rank) return;

    const token = (this.queueToken += 1);
    this.queuedAt.set(entry.key, { rank, token });
    this.queue.push(rank, entry.key, token);
  }

  all(): InventoryEntry[] {
    return [...this.entries.values()];
  }

  /**
   * Pages a complete reader should have read: everything not restricted, missing, excluded, a duplicate, an index or
   * empty.
   */
  publicCount(): number {
    return this.all().filter((entry) => !NOT_PUBLIC.has(entry.status)).length;
  }

  countBy(status: InventoryStatus): number {
    return this.all().filter((entry) => entry.status === status).length;
  }
}

/**
 * The page a Markdown copy stands for. llms.txt lists a page by its copy, `<page>.md`; null for any other URL.
 */
export function pageOfMarkdownCopy(url: string): string | null {
  const parsed = new URL(url);
  if (!/[^/]\.md$/i.test(parsed.pathname)) return null;

  parsed.pathname = parsed.pathname.slice(0, -'.md'.length);

  return parsed.href;
}

export interface LlmsTxtOutline {
  title: string | null;
  sections: Array<{ heading: string; links: Array<PageLink & { note: string }> }>;
  links: PageLink[];
}

/** The headings and links of an llms.txt file, in order. */
export function parseLlmsTxt(text: string): LlmsTxtOutline {
  const sections: LlmsTxtOutline['sections'] = [];
  let title: string | null = null;
  let current: LlmsTxtOutline['sections'][number] = { heading: '', links: [] };

  for (const line of text.split('\n')) {
    const topHeading = line.match(/^#\s+(.+)/);
    if (topHeading && title === null) {
      title = topHeading[1].trim();
      continue;
    }

    const heading = line.match(/^#{2,6}\s+(.+)/);
    if (heading) {
      if (current.links.length || current.heading) sections.push(current);
      current = { heading: heading[1].trim(), links: [] };
      continue;
    }

    const link = line.match(/^\s*[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?::\s*(.*))?/);
    if (link) current.links.push({ text: link[1], url: link[2], note: link[3] ?? '' });
  }
  if (current.links.length || current.heading) sections.push(current);

  return { title, sections, links: sections.flatMap((section) => section.links) };
}
