const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

export function isSafeHref(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href.trim());
}

/**
 * Picks a file name for a downloaded file, adding an extension from its content type when the name has none.
 */
export function fileNameFor(name: string, contentType: string): string {
  const cleaned = name.split(/[?#]/)[0]?.split('/').pop()?.trim() || 'file';
  if (/\.[a-z0-9]{2,5}$/i.test(cleaned)) return cleaned;

  const extension = contentType.split('/')[1]?.split(/[;+]/)[0]?.trim();

  return extension ? `${cleaned}.${extension}` : `${cleaned}.bin`;
}
