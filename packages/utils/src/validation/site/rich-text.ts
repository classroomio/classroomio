export const SITE_RICH_TEXT_MAX_LENGTH = 20_000;

export const SITE_RICH_TEXT_ALLOWED_TAGS = ['p', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'br'] as const;
export const SITE_RICH_TEXT_ALLOWED_ATTRIBUTES = ['href', 'target', 'rel'] as const;

export const SITE_POST_BODY_ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'mark',
  'sub',
  'sup',
  'a',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'pre',
  'code',
  'hr',
  'img',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td'
] as const;
export const SITE_POST_BODY_ALLOWED_ATTRIBUTES = [
  'href',
  'target',
  'rel',
  'src',
  'alt',
  'title',
  'width',
  'height',
  'loading',
  'colspan',
  'rowspan'
] as const;

export const SITE_INLINE_TEXT_ALLOWED_TAGS = ['strong', 'em', 'br'] as const;
export const SITE_INLINE_TEXT_ALLOWED_ATTRIBUTES = [] as const;
