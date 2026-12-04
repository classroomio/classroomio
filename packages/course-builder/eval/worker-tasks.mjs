import { createHash } from 'node:crypto';

/** One read task's identity: two organisations can list the same source URL. */
export function taskKey(domain, url) {
  return `${domain} ${url}`;
}

/** An error row for every task a worker was given but wrote no row for, saying why with `reason`. */
export function missingTaskRows(tasks, rows, reason) {
  const written = new Set(rows.map((row) => taskKey(row.domain, row.url)));

  return tasks
    .filter(({ domain, source }) => !written.has(taskKey(domain, source.url)))
    .map(({ domain, source }) => ({ domain, url: source.url, error: reason }));
}

/** A file-name-safe name for a source URL: a readable prefix and a short hash of the whole URL, so names never collide. */
export function sourceFileName(sourceUrl) {
  const readable = sourceUrl
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const hash = createHash('sha256').update(sourceUrl).digest('hex').slice(0, 10);

  return `${readable}-${hash}`;
}
