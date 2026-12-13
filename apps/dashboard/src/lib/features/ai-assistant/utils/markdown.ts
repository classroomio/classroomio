import { marked } from 'marked';
import DOMPurify from 'isomorphic-dompurify';
import { createSanitizeHtmlConfig, stripSvgDataUrls } from '@cio/utils/functions';

marked.setOptions({
  breaks: true,
  gfm: true
});

/**
 * Convert markdown text to sanitized HTML for rendering in the chat.
 * Agent responses come as markdown — this makes them render properly.
 */
export function renderMarkdown(text: string): string {
  if (!text) return '';

  return marked.parse(text, { async: false }) as string;
}

/**
 * Sanitizes rendered chat HTML for `{@html}`. Keeps the mention route attribute that
 * the bubble click handler reads and drops everything else the sanitizer disallows.
 */
export function sanitizeChatHtml(html: string): string {
  const config = createSanitizeHtmlConfig();
  const sanitized = DOMPurify.sanitize(html, { ...config, ADD_ATTR: [...config.ADD_ATTR, 'data-mention-route'] });

  return stripSvgDataUrls(sanitized);
}
