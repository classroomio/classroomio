import DOMPurify from 'isomorphic-dompurify';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { containsDisallowedHrefs, isAllowedHref } from '@cio/utils/validation/shared';
import {
  SITE_POST_BODY_ALLOWED_ATTRIBUTES,
  SITE_POST_BODY_ALLOWED_TAGS,
  SITE_INLINE_TEXT_ALLOWED_ATTRIBUTES,
  SITE_INLINE_TEXT_ALLOWED_TAGS,
  SITE_RICH_TEXT_ALLOWED_ATTRIBUTES,
  SITE_RICH_TEXT_ALLOWED_TAGS,
  type TSiteBlock,
  type TSitePageDocument
} from '@cio/utils/validation/site';

const NON_TEXT_KEYS = new Set(['url', 'value', 'assetId', 'id', 'anchor', 'html', 'code', 'href']);
const HREF_KEYS = new Set(['url', 'href', 'canonicalUrl']);

/**
 * Sanitises rich text to the site's tag list. Links keep only allowlisted hrefs and open with `rel="noopener noreferrer"`.
 */
export function sanitizeRichHtml(html: string): string {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A') return;

    const href = node.getAttribute('href');

    if (href !== null && !isAllowedHref(href)) node.removeAttribute('href');

    if (node.hasAttribute('target')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');

      return;
    }

    node.removeAttribute('rel');
  });

  try {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [...SITE_RICH_TEXT_ALLOWED_TAGS],
      ALLOWED_ATTR: [...SITE_RICH_TEXT_ALLOWED_ATTRIBUTES]
    });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes');
  }
}

const POST_IMAGE_SRC = /^(https:\/\/|\/(?!\/))/i;

/**
 * Sanitises a post body to the posts tag list. Level-one headings become level two because the post title is the page's
 * only h1. Links keep only allowlisted hrefs, images need an https or root-relative source, and every image loads lazily.
 */
export function sanitizePostBodyHtml(html: string): string {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'IMG') {
      const source = node.getAttribute('src') ?? '';

      if (!POST_IMAGE_SRC.test(source.trim()) || !isAllowedHref(source)) {
        node.remove();

        return;
      }

      node.setAttribute('loading', 'lazy');

      return;
    }

    if (node.tagName !== 'A') return;

    const href = node.getAttribute('href');

    if (href !== null && !isAllowedHref(href)) node.removeAttribute('href');

    if (node.hasAttribute('target')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');

      return;
    }

    node.removeAttribute('rel');
  });

  try {
    return DOMPurify.sanitize(html.replace(/<(\/?)h1(\s|>)/gi, '<$1h2$2'), {
      ALLOWED_TAGS: [...SITE_POST_BODY_ALLOWED_TAGS],
      ALLOWED_ATTR: [...SITE_POST_BODY_ALLOWED_ATTRIBUTES]
    });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes');
  }
}

/**
 * Leaves plain text untouched. A string that contains markup keeps only `strong`, `em` and `br`.
 */
export function sanitizeInlineText(value: string): string {
  if (!value.includes('<')) return value;

  return DOMPurify.sanitize(value, {
    ALLOWED_TAGS: [...SITE_INLINE_TEXT_ALLOWED_TAGS],
    ALLOWED_ATTR: [...SITE_INLINE_TEXT_ALLOWED_ATTRIBUTES]
  });
}

/**
 * Keeps only `<iframe>` tags with https sources, the same rule the landing page Embed section uses.
 */
export function sanitizeEmbedCode(code: string): string {
  return DOMPurify.sanitize(code, {
    ALLOWED_TAGS: ['iframe'],
    ALLOWED_ATTR: [
      'src',
      'width',
      'height',
      'frameborder',
      'marginheight',
      'marginwidth',
      'title',
      'loading',
      'allow',
      'allowfullscreen',
      'sandbox'
    ],
    ALLOWED_URI_REGEXP: /^https:/i
  });
}

/**
 * Applies {@link sanitizeInlineText} to every text value of `value`, skipping ids, urls and other structural strings.
 */
export function sanitizeTextTree<T>(value: T, key?: string): T {
  if (typeof value === 'string') {
    return (key !== undefined && NON_TEXT_KEYS.has(key) ? value : sanitizeInlineText(value)) as T;
  }

  if (Array.isArray(value)) return value.map((item) => sanitizeTextTree(item, key)) as T;

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [entryKey, sanitizeTextTree(entryValue, entryKey)])
    ) as T;
  }

  return value;
}

function sanitizeBlock(block: TSiteBlock): TSiteBlock {
  const props = block.props as Record<string, unknown>;

  if (block.type === 'html') return block;

  if (block.type === 'embed') {
    return { ...block, props: { ...props, code: sanitizeEmbedCode(String(props.code ?? '')) } } as TSiteBlock;
  }

  const textProps = sanitizeTextTree(props);

  if (block.type === 'rich-text') {
    return { ...block, props: { ...textProps, html: sanitizeRichHtml(String(props.html ?? '')) } } as TSiteBlock;
  }

  return { ...block, props: textProps } as TSiteBlock;
}

/**
 * Returns the document with every block's text sanitised for its prop type: rich text, embed code, inline text.
 * The HTML block is stored as written because it only ever renders inside a sandboxed iframe.
 */
export function sanitizeSiteDocument(document: TSitePageDocument): TSitePageDocument {
  return {
    ...document,
    sections: document.sections.map((section) => ({
      ...section,
      columns: section.columns.map((column) => ({ ...column, blocks: column.blocks.map(sanitizeBlock) }))
    }))
  };
}

/**
 * Throws SITE_DOCUMENT_INVALID when an href-like value carries a script scheme.
 */
export function assertSafeHrefs(value: unknown, key?: string): void {
  if (typeof value === 'string') {
    if (key === undefined || !HREF_KEYS.has(key) || !containsDisallowedHrefs(value)) return;

    throw new AppError('A link uses a disallowed scheme', ErrorCodes.SITE_DOCUMENT_INVALID, 422, key);
  }

  if (Array.isArray(value)) {
    value.forEach((item) => assertSafeHrefs(item, key));

    return;
  }

  if (value === null || typeof value !== 'object') return;

  for (const [entryKey, entryValue] of Object.entries(value)) assertSafeHrefs(entryValue, entryKey);
}

/**
 * Every `assetId` found anywhere in `value`.
 */
export function collectAssetIds(value: unknown): string[] {
  const assetIds = new Set<string>();

  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(visit);

      return;
    }

    if (node === null || typeof node !== 'object') return;

    for (const [key, child] of Object.entries(node)) {
      if (key === 'assetId' && typeof child === 'string') {
        assetIds.add(child);

        continue;
      }

      visit(child);
    }
  };

  visit(value);

  return [...assetIds];
}
