const BLOCK_TAG_NAMES =
  'address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul';
const INLINE_TAG_NAMES = 'a|abbr|b|caption|cite|code|del|em|i|img|ins|kbd|mark|q|s|small|span|strong|sub|sup|u';
const OTHER_TAG_NAMES =
  'area|audio|bdi|bdo|canvas|data|defs|desc|dialog|ellipse|fieldset|g|hgroup|label|legend|line|map|marker|mask|menu|metadata|meter|output|path|pattern|picture|polygon|polyline|progress|rect|ruby|rp|rt|samp|search|slot|source|stop|svg|symbol|template|text|time|title|track|tspan|use|var|video|view|wbr|circle|clippath|image|lineargradient|radialgradient';
const HTML_TAG = new RegExp(`<\\/?(${BLOCK_TAG_NAMES}|${INLINE_TAG_NAMES}|${OTHER_TAG_NAMES})(\\s[^>]*)?\\/?>`, 'i');
const BLOCK_TAG = new RegExp(`^<\\/?(${BLOCK_TAG_NAMES})(?:\\s(?:[^>"']|"[^"]*"|'[^']*')*)?\\/?>$`, 'i');
const RAW_TAG_NAMES = new Set(['pre', 'svg']);
const TAG_NAME = /^<(\/?)\s*([A-Za-z][A-Za-z0-9-]*)/;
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

type THtmlToken = { kind: 'tag' | 'text'; value: string };

function readCdataEnd(html: string, start: number): number | null {
  const cdataEnd = html.indexOf(']]>', start + 9);

  return cdataEnd === -1 ? null : cdataEnd + 3;
}

function readTagEnd(html: string, start: number): number | null {
  if (html.startsWith('<!--', start)) {
    const commentEnd = html.indexOf('-->', start + 4);

    return commentEnd === -1 ? null : commentEnd + 3;
  }

  const firstCharacter = html[start + 1];
  const secondCharacter = html[start + 2];
  const isNamedTag =
    (firstCharacter !== undefined && /[A-Za-z]/.test(firstCharacter)) ||
    (firstCharacter === '/' && secondCharacter !== undefined && /[A-Za-z]/.test(secondCharacter)) ||
    firstCharacter === '!' ||
    firstCharacter === '?';

  if (!isNamedTag) return null;

  let quoteCharacter: string | null = null;

  for (let index = start + 1; index < html.length; index += 1) {
    const character = html[index];

    if (quoteCharacter) {
      if (character === quoteCharacter) quoteCharacter = null;
    } else if (character === '"' || character === "'") {
      quoteCharacter = character;
    } else if (character === '>') {
      return index + 1;
    }
  }

  return null;
}

function tokenizeHtml(html: string): THtmlToken[] {
  const tokens: THtmlToken[] = [];
  let textStart = 0;
  let index = 0;
  let svgDepth = 0;
  let cdataTerminatorMissing = false;
  let hasNoLaterGreaterThan = false;
  let commentTerminatorMissing = false;
  const lastGreaterThanIndex = html.lastIndexOf('>');

  while (index < html.length) {
    if (html[index] !== '<') {
      index += 1;
      continue;
    }

    let tagEnd: number | null = null;

    if (html.startsWith('<![CDATA[', index)) {
      if (svgDepth > 0) {
        if (!cdataTerminatorMissing) {
          tagEnd = readCdataEnd(html, index);
          if (tagEnd === null) cdataTerminatorMissing = true;
        }
      } else if (!hasNoLaterGreaterThan) {
        const bogusCommentEnd = html.indexOf('>', index);

        if (bogusCommentEnd === -1) hasNoLaterGreaterThan = true;
        else tagEnd = bogusCommentEnd + 1;
      }
    } else if (index > lastGreaterThanIndex) {
      tagEnd = null;
    } else if (commentTerminatorMissing && html.startsWith('<!--', index)) {
      tagEnd = null;
    } else {
      tagEnd = readTagEnd(html, index);
      if (tagEnd === null && html.startsWith('<!--', index)) commentTerminatorMissing = true;
    }

    if (tagEnd === null) {
      index += 1;
      continue;
    }

    if (index > textStart) tokens.push({ kind: 'text', value: html.slice(textStart, index) });

    const tagValue = html.slice(index, tagEnd);

    tokens.push({ kind: 'tag', value: tagValue });

    const tagName = readTagName(tagValue);

    if (tagName?.name === 'svg') {
      if (tagName.isClosing) svgDepth = Math.max(0, svgDepth - 1);
      else if (!tagName.isSelfClosing) svgDepth += 1;
    }

    index = tagEnd;
    textStart = index;
  }

  if (textStart < html.length) tokens.push({ kind: 'text', value: html.slice(textStart) });

  return tokens;
}

type TTagName = { name: string; isClosing: boolean; isSelfClosing: boolean };

function readTagName(tag: string): TTagName | null {
  const match = TAG_NAME.exec(tag);

  if (!match) return null;

  return { name: match[2].toLowerCase(), isClosing: match[1] === '/', isSelfClosing: tag.endsWith('/>') };
}

function isBlockTag(token: THtmlToken | undefined): boolean {
  if (token?.kind !== 'tag') return false;

  return BLOCK_TAG.test(token.value) || readTagName(token.value)?.name === 'svg';
}

function keepTypedLineBreaks(html: string): string {
  const tokens = tokenizeHtml(html);
  let rawTagName: string | null = null;
  let rawDepth = 0;

  return tokens
    .map((token, tokenIndex) => {
      if (token.kind === 'tag') {
        const tagName = readTagName(token.value);

        if (tagName && RAW_TAG_NAMES.has(tagName.name)) {
          const opensRawElement = tagName.name === 'pre' || !tagName.isSelfClosing;

          if (rawTagName === null) {
            if (!tagName.isClosing && opensRawElement) {
              rawTagName = tagName.name;
              rawDepth = 1;
            }
          } else if (tagName.name === rawTagName) {
            if (tagName.isClosing) {
              rawDepth -= 1;
              if (rawDepth === 0) rawTagName = null;
            } else if (opensRawElement) {
              rawDepth += 1;
            }
          }
        }

        return token.value;
      }

      if (rawTagName !== null) return token.value;

      const previousToken = tokens[tokenIndex - 1];
      const nextToken = tokens[tokenIndex + 1];

      return token.value.replace(LINE_BREAK_RUN, (run: string, offset: number) => {
        const isAtStart = offset === 0;
        const isAtEnd = offset + run.length === token.value.length;
        const isLayout =
          (isAtStart && (!previousToken || isBlockTag(previousToken))) ||
          (isAtEnd && (!nextToken || isBlockTag(nextToken)));

        if (isLayout) return '\n';

        const lineBreakCount = run.split('\n').length - 1;

        return lineBreakCount > 1 ? '<br><br>' : '<br>';
      });
    })
    .join('');
}

/**
 * Lesson or post content as HTML that shows the line breaks the author typed. Plain text becomes paragraphs:
 * a blank line starts a new one and a single line break becomes `<br>`. In content with HTML tags, a line
 * break between text becomes `<br>`, while one next to a block tag such as `<p>` or `<li>` only lays out the
 * HTML and is left alone, as is everything inside a tag, a `<pre>` or an `<svg>` diagram.
 */
export function toHtmlContent(content: string): string {
  const normalized = content.replace(/\r\n?/g, '\n');

  if (!HTML_TAG.test(normalized)) return plainTextToHtml(normalized);

  return keepTypedLineBreaks(normalized);
}
