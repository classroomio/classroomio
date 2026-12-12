import { isAllowedHref } from '@cio/utils/validation/shared';
import { SITE_RICH_TEXT_ALLOWED_TAGS } from '@cio/utils/validation/site';

export type RichNode =
  | { type: 'text'; value: string }
  | { type: 'br' }
  | { type: 'tag'; tag: string; href?: string; children: RichNode[] };

const TAG_REGEX = /<(\/?)([a-z][a-z0-9]*)((?:\s[^<>]*)?)\/?>/gi;
const HREF_REGEX = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' '
};

function decode(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (entity) => ENTITIES[entity] ?? entity);
}

/**
 * Parses the limited rich text the API stores (paragraphs, emphasis, lists, links) into a tree.
 * Unknown tags are dropped and link targets must pass the href allowlist, so the result renders without {@html}.
 */
export function parseRichText(html: string): RichNode[] {
  const allowed: readonly string[] = SITE_RICH_TEXT_ALLOWED_TAGS;
  const root: RichNode[] = [];
  const stack: { tag: string; href?: string; children: RichNode[] }[] = [];
  const target = () => (stack.length > 0 ? stack[stack.length - 1].children : root);
  let cursor = 0;

  const closeTop = () => {
    const open = stack.pop();
    if (open) target().push({ type: 'tag', ...open });
  };

  for (const match of html.matchAll(TAG_REGEX)) {
    const index = match.index ?? 0;
    if (index > cursor) target().push({ type: 'text', value: decode(html.slice(cursor, index)) });
    cursor = index + match[0].length;

    const tag = match[2].toLowerCase();
    if (!allowed.includes(tag)) continue;

    if (tag === 'br') {
      target().push({ type: 'br' });
      continue;
    }

    if (match[1] === '/') {
      if (stack.some((open) => open.tag === tag)) {
        while (stack.length > 0 && stack[stack.length - 1].tag !== tag) closeTop();
        closeTop();
      }
      continue;
    }

    const hrefMatch = tag === 'a' ? HREF_REGEX.exec(match[3] ?? '') : null;
    const rawHref = hrefMatch ? decode(hrefMatch[1] ?? hrefMatch[2] ?? '') : undefined;
    const href = rawHref && isAllowedHref(rawHref) ? rawHref.trim() : undefined;
    stack.push({ tag, href, children: [] });
  }

  if (cursor < html.length) target().push({ type: 'text', value: decode(html.slice(cursor)) });

  while (stack.length > 0) closeTop();

  return root;
}
