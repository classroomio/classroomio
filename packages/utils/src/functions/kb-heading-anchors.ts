const HEADING_PATTERN = /<h([1-6])(\s[^>]*)?>([\s\S]*?)<\/h\1>/gi;
const MAX_ANCHOR_LENGTH = 80;
const FALLBACK_ANCHOR = 'section';

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

/** A heading a page can be linked to: its stable id, the readable anchor used in URLs, its text and level. */
export type TKbHeadingAnchor = {
  id: string | null;
  anchor: string;
  title: string;
  level: number;
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] !== '#') return NAMED_ENTITIES[code.toLowerCase()] ?? entity;

    const isHex = code[1] === 'x' || code[1] === 'X';
    const value = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);

    return Number.isFinite(value) ? String.fromCodePoint(value) : entity;
  });
}

/** The text of a heading's inner HTML, as `textContent` reads it in the browser. */
export function kbHeadingText(innerHtml: string): string {
  return decodeEntities(innerHtml.replace(/<[^>]*>/g, '')).trim();
}

/** The readable URL anchor for a heading's text, such as `install-the-cli` for "Install the CLI". */
export function slugifyKbHeadingAnchor(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_ANCHOR_LENGTH)
    .replace(/-+$/g, '');

  return slug || FALLBACK_ANCHOR;
}

/**
 * Gives each heading of a page its readable anchor, in reading order. Repeated titles get `-2`, `-3` and so on,
 * so every surface that reads the same headings in the same order agrees on the anchors.
 */
export function assignKbHeadingAnchors<Heading extends { title: string }>(
  headings: Heading[]
): Array<Heading & { anchor: string }> {
  const used = new Set<string>();

  return headings.map((heading) => {
    const base = slugifyKbHeadingAnchor(heading.title);
    let anchor = base;
    let suffix = 2;

    while (used.has(anchor)) {
      anchor = `${base}-${suffix}`;
      suffix += 1;
    }

    used.add(anchor);

    return { ...heading, anchor };
  });
}

function readAttribute(attrs: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(attrs);
  const value = match?.[2]?.trim();

  return value || null;
}

function removeAttribute(attrs: string, name: string): string {
  return attrs.replace(new RegExp(`\\s+${name}\\s*=\\s*(["']).*?\\1`, 'gi'), '');
}

/** The stable id of a heading: its `data-toc-id`, or the `id` that content saved before `data-toc-id` carried. */
function readHeadingId(attrs: string): string | null {
  return readAttribute(attrs, 'data-toc-id') ?? readAttribute(attrs, 'id');
}

type ParsedHeading = { id: string | null; title: string; level: number };

function parseHeadings(html: string): ParsedHeading[] {
  const headings: ParsedHeading[] = [];

  for (const match of html.matchAll(HEADING_PATTERN)) {
    const title = kbHeadingText(match[3] ?? '');
    if (!title) continue;

    headings.push({ id: readHeadingId(match[2] ?? ''), title, level: Number(match[1]) });
  }

  return headings;
}

/** The headings of a page's HTML fragments, in reading order, with their stable ids and readable anchors. */
export function listKbHeadingAnchors(htmlParts: string[]): TKbHeadingAnchor[] {
  return assignKbHeadingAnchors(htmlParts.flatMap(parseHeadings));
}

/**
 * Sets each heading's `id` to its readable anchor and keeps its stable id in `data-toc-id`, so a page can be opened
 * at `#install-the-cli` while links that stored the stable id still find the heading after it is renamed.
 */
export function applyKbHeadingAnchors(htmlParts: string[]): { htmlParts: string[]; headings: TKbHeadingAnchor[] } {
  const headings = listKbHeadingAnchors(htmlParts);
  let index = 0;

  const rewritten = htmlParts.map((html) =>
    html.replace(HEADING_PATTERN, (full, level: string, rawAttrs: string | undefined, inner: string) => {
      if (!kbHeadingText(inner)) return full;

      const heading = headings[index];
      index += 1;

      const attrs = removeAttribute(removeAttribute(rawAttrs ?? '', 'id'), 'data-toc-id');
      const idAttribute = heading.id ? ` data-toc-id="${heading.id}"` : '';

      return `<h${level}${attrs} id="${heading.anchor}"${idAttribute}>${inner}</h${level}>`;
    })
  );

  return { htmlParts: rewritten, headings };
}

/**
 * Gives every heading that has text a stable id in `id` and `data-toc-id`, as the editor does, so headings written
 * through the API, imports or templates can be linked to before anyone opens them in the editor. A heading saved with
 * only an `id` keeps it, and a repeated id is replaced.
 */
export function ensureKbHeadingIds(html: string, createId: () => string = () => crypto.randomUUID()): string {
  const used = new Set<string>();

  return html.replace(HEADING_PATTERN, (full, level: string, rawAttrs: string | undefined, inner: string) => {
    if (!kbHeadingText(inner)) return full;

    const attrs = rawAttrs ?? '';
    const existingId = readHeadingId(attrs);
    const tocId = readAttribute(attrs, 'data-toc-id');
    const elementId = readAttribute(attrs, 'id');

    if (existingId && !used.has(existingId) && tocId === existingId && elementId === existingId) {
      used.add(existingId);

      return full;
    }

    const id = existingId && !used.has(existingId) ? existingId : createId();
    used.add(id);

    const cleaned = removeAttribute(removeAttribute(attrs, 'id'), 'data-toc-id');

    return `<h${level}${cleaned} id="${id}" data-toc-id="${id}">${inner}</h${level}>`;
  });
}

/** Gives every heading a fresh stable id, for a copy of text that sits beside the original on the same page. */
export function renewKbHeadingIds(html: string, createId: () => string = () => crypto.randomUUID()): string {
  const withoutIds = html.replace(
    HEADING_PATTERN,
    (_full, level: string, rawAttrs: string | undefined, inner: string) => {
      const attrs = removeAttribute(removeAttribute(rawAttrs ?? '', 'id'), 'data-toc-id');

      return `<h${level}${attrs}>${inner}</h${level}>`;
    }
  );

  return ensureKbHeadingIds(withoutIds, createId);
}

/**
 * Finds the heading a link or URL fragment points at: by stable id first, so a renamed heading is still found, then
 * by readable anchor. When copied text left two headings with the same id, the one whose anchor also matches wins.
 * Returns null when the heading no longer exists.
 */
export function findKbHeadingAnchor<Heading extends { id: string | null; anchor: string }>(
  headings: Heading[],
  target: { id?: string | null; anchor?: string | null }
): Heading | null {
  const anchor = target.anchor?.trim();
  const byId = target.id ? headings.filter((heading) => heading.id === target.id) : [];
  const byIdAndAnchor = byId.find((heading) => heading.anchor === anchor);
  if (byIdAndAnchor ?? byId[0]) return byIdAndAnchor ?? byId[0];

  if (!anchor) return null;

  return headings.find((heading) => heading.anchor === anchor || heading.id === anchor) ?? null;
}

/** The fragment of a URL or href without its `#`, decoded, or null when there is none. */
export function readKbHeadingFragment(href: string): string | null {
  const hashIndex = href.indexOf('#');
  if (hashIndex === -1) return null;

  const raw = href.slice(hashIndex + 1);
  if (!raw) return null;

  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
