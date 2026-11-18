export const SITE_RICH_TEXT_MAX_LENGTH = 20_000;

export const SITE_RICH_TEXT_ALLOWED_TAGS = ['p', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'br'] as const;
export const SITE_RICH_TEXT_ALLOWED_ATTRIBUTES = ['href', 'target', 'rel'] as const;

export const SITE_INLINE_TEXT_ALLOWED_TAGS = ['strong', 'em', 'br'] as const;
export const SITE_INLINE_TEXT_ALLOWED_ATTRIBUTES = [] as const;
