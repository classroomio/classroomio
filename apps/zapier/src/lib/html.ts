const BLOCK_TAG_NAMES =
  'address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul';
const INLINE_TAG_NAMES = 'a|abbr|b|caption|cite|code|del|em|i|img|ins|kbd|mark|q|s|small|span|strong|sub|sup|u';
const HTML_TAG = new RegExp(`<\\/?(${BLOCK_TAG_NAMES}|${INLINE_TAG_NAMES})(\\s[^>]*)?\\/?>`, 'i');
const ENDS_WITH_BLOCK_TAG = new RegExp(`<\\/?(${BLOCK_TAG_NAMES})(\\s[^>]*)?\\/?>$`, 'i');
const STARTS_WITH_BLOCK_TAG = new RegExp(`^<\\/?(${BLOCK_TAG_NAMES})(\\s[^>]*)?\\/?>`, 'i');
const PRE_ELEMENT = /(<pre(?:\s[^>]*)?>[\s\S]*?<\/pre>)/i;
const LINE_BREAK_RUN = /[ \t]*\n(?:[ \t]*\n)*[ \t]*/g;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function plainTextToHtml(text: string): string {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);

  return paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`).join('');
}

function keepTypedLineBreaks(html: string): string {
  return html.replace(LINE_BREAK_RUN, (run: string, offset: number) => {
    const before = html.slice(0, offset);
    const after = html.slice(offset + run.length);
    const isLayout =
      before.length === 0 ||
      after.length === 0 ||
      ENDS_WITH_BLOCK_TAG.test(before) ||
      STARTS_WITH_BLOCK_TAG.test(after);

    if (isLayout) return '\n';

    const lineBreakCount = run.split('\n').length - 1;

    return lineBreakCount > 1 ? '<br><br>' : '<br>';
  });
}

/**
 * Lesson or post content as HTML that shows the line breaks the author typed. Plain text becomes paragraphs:
 * a blank line starts a new one and a single line break becomes `<br>`. In content with HTML tags, a line
 * break between text becomes `<br>`, while one next to a block tag such as `<p>` or `<li>` only lays out the
 * HTML and is left alone, as is everything inside `<pre>`.
 */
export function toHtmlContent(content: string): string {
  const normalized = content.replace(/\r\n?/g, '\n');

  if (!HTML_TAG.test(normalized)) return plainTextToHtml(normalized);

  return normalized
    .split(PRE_ELEMENT)
    .map((part) => (PRE_ELEMENT.test(part) ? part : keepTypedLineBreaks(part)))
    .join('');
}
