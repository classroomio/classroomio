import { isAllowedHref } from '@cio/utils/validation/shared';
import type { TSiteBreakpoint } from '@cio/utils/validation/site';
import type { SiteFieldDescriptor } from '@cio/ui/custom/site-builder';
import { createNodeId } from '../../utils/document-commands';

export type InspectorTab = 'content' | 'style' | 'advanced';

export const SECTION_LAYOUT_PRESETS: Record<number, string[]> = {
  1: ['1fr'],
  2: ['1fr 1fr', '1fr 2fr', '2fr 1fr', '1fr 3fr', '3fr 1fr'],
  3: ['1fr 1fr 1fr', '2fr 1fr 1fr', '1fr 2fr 1fr', '1fr 1fr 2fr'],
  4: ['1fr 1fr 1fr 1fr', '2fr 1fr 1fr 1fr', '1fr 1fr 1fr 2fr']
};

const DEFAULT_ICON_NAME = 'check';
const RICH_TEXT_TAGS = ['p', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'br'];
const RICH_TAG_ALIASES: Record<string, string> = { b: 'strong', i: 'em', div: 'p' };
const RICH_TAG_REGEX = /<(\/?)([a-z][a-z0-9]*)((?:\s[^<>]*)?)\/?>/gi;
const RICH_HREF_REGEX = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

/**
 * Reads a dotted path such as `query.source` or `items.2.title` from nested objects and arrays.
 */
export function getByPath(source: unknown, path: string): unknown {
  let current = source;

  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;

    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

/**
 * Whether a field shows, given the object that holds its siblings (the block props, or a repeater item).
 */
export function isFieldVisible(field: SiteFieldDescriptor, scope: unknown): boolean {
  if (!field.showWhen) return true;

  return getByPath(scope, field.showWhen.key) === field.showWhen.equals;
}

export function getFieldsByGroup(fields: SiteFieldDescriptor[], group: InspectorTab): SiteFieldDescriptor[] {
  return fields.filter((field) => (field.group ?? 'content') === group);
}

function getInitialFieldValue(field: SiteFieldDescriptor): unknown {
  switch (field.control) {
    case 'text':
    case 'textarea':
    case 'rich-text':
      return '';
    case 'toggle':
      return false;
    case 'number':
      return field.min ?? 0;
    case 'select':
    case 'segmented':
      return field.options?.[0]?.value;
    case 'icon':
      return DEFAULT_ICON_NAME;
    case 'multi-select':
    case 'string-list':
    case 'buttons':
    case 'repeater':
      return [];
    default:
      return undefined;
  }
}

/**
 * A new repeater row: a fresh node id plus the starting value of each field that has one.
 */
export function createDefaultItem(fields: SiteFieldDescriptor[]): Record<string, unknown> {
  const item: Record<string, unknown> = { id: createNodeId() };

  for (const field of fields) {
    const initial = getInitialFieldValue(field);

    if (initial !== undefined) item[field.key] = initial;
  }

  return item;
}

/**
 * The value shown for a breakpoint: tablet falls back to desktop and mobile to tablet, the way the renderer cascades.
 */
export function resolveResponsiveValue<TValue>(
  value: Partial<Record<TSiteBreakpoint, TValue>> | undefined,
  breakpoint: TSiteBreakpoint
): TValue | undefined {
  if (!value) return undefined;

  if (breakpoint === 'desktop') return value.desktop;

  if (breakpoint === 'tablet') return value.tablet ?? value.desktop;

  return value.mobile ?? value.tablet ?? value.desktop;
}

export function hasBreakpointOverride(
  value: Partial<Record<TSiteBreakpoint, unknown>> | undefined,
  breakpoint: TSiteBreakpoint
): boolean {
  if (breakpoint === 'desktop') return false;

  return value?.[breakpoint] !== undefined;
}

export function toEqualTracks(columnCount: number): string {
  return Array.from({ length: columnCount }, () => '1fr').join(' ');
}

export function formatLayoutRatio(layout: string): string {
  return layout
    .split(' ')
    .map((track) => track.replace('fr', ''))
    .join(':');
}

function decodeRichEntities(value: string): string {
  return value.replace(/&nbsp;/g, ' ');
}

/**
 * Reduces the HTML a contenteditable produces to the tags the API stores: p, strong, em, a, ul, ol, li and br.
 * Browser-made b, i and div become strong, em and p, other tags are unwrapped and unsafe links lose their tag.
 */
export function sanitizeRichTextHtml(html: string): string {
  const output: string[] = [];
  const open: (string | null)[] = [];
  let cursor = 0;

  const closeOpenTagsFrom = (position: number) => {
    while (open.length > position) {
      const closed = open.pop();

      if (closed) output.push(`</${closed}>`);
    }
  };

  for (const match of html.matchAll(RICH_TAG_REGEX)) {
    const index = match.index ?? 0;

    if (index > cursor) output.push(decodeRichEntities(html.slice(cursor, index)));

    cursor = index + match[0].length;

    const rawTag = match[2].toLowerCase();
    const tag = RICH_TAG_ALIASES[rawTag] ?? rawTag;
    const isClosing = match[1] === '/';

    if (!RICH_TEXT_TAGS.includes(tag)) continue;

    if (tag === 'br') {
      if (!isClosing) output.push('<br>');

      continue;
    }

    if (isClosing) {
      const position = open.lastIndexOf(tag);

      if (position !== -1) closeOpenTagsFrom(position);

      continue;
    }

    if (tag !== 'a') {
      open.push(tag);
      output.push(`<${tag}>`);

      continue;
    }

    const hrefMatch = RICH_HREF_REGEX.exec(match[3] ?? '');
    const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? '').trim();

    if (!isAllowedHref(href)) {
      open.push(null);

      continue;
    }

    open.push('a');
    output.push(`<a href="${href.replace(/"/g, '&quot;')}" rel="noopener noreferrer">`);
  }

  if (cursor < html.length) output.push(decodeRichEntities(html.slice(cursor)));

  closeOpenTagsFrom(0);

  const result = output.join('');
  const hasText = result.replace(/<[^>]*>/g, '').trim().length > 0;

  if (!hasText) return '';

  return /^<(p|ul|ol)[\s>]/.test(result) ? result : `<p>${result}</p>`;
}
