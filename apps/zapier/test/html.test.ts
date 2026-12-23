import { describe, expect, it } from 'vitest';

import { toHtmlContent } from '../src/lib/html';

describe('toHtmlContent', () => {
  it('turns plain text into paragraphs and line breaks, escaping it', () => {
    expect(toHtmlContent('Welcome & hello\r\nRead <this> first\n\n\nThen watch the video\n')).toBe(
      '<p>Welcome &amp; hello<br>Read &lt;this&gt; first</p><p>Then watch the video</p>'
    );
  });

  it('keeps typed line breaks in text that has inline tags', () => {
    expect(
      toHtmlContent('<b>Week 1</b>\nRead the <a href="https://example.com">guide</a>\n\nThen <i>practice</i>')
    ).toBe('<b>Week 1</b><br>Read the <a href="https://example.com">guide</a><br><br>Then <i>practice</i>');
  });

  it('keeps typed line breaks next to block tags without adding breaks around them', () => {
    expect(
      toHtmlContent('<h2>Week 1</h2>\nRead the guide\nThen practice\n<ul>\n  <li>One</li>\n  <li>Two</li>\n</ul>')
    ).toBe('<h2>Week 1</h2>\nRead the guide<br>Then practice\n<ul>\n<li>One</li>\n<li>Two</li>\n</ul>');
  });

  it('recognises less common tags as HTML', () => {
    expect(toHtmlContent('<mark>Due Friday</mark>\nBring notes')).toBe('<mark>Due Friday</mark><br>Bring notes');
  });

  it('preserves newlines inside a multi-line tag and its attribute values', () => {
    expect(toHtmlContent('<a\n  href="https://example.com"\n  title="read >\nmore">Guide</a>\nNext line')).toBe(
      '<a\n  href="https://example.com"\n  title="read >\nmore">Guide</a><br>Next line'
    );
  });

  it('preserves an SVG diagram on its own instead of escaping it as text', () => {
    const svg = '<svg><circle cx="10" cy="10" r="5" /></svg>';

    expect(toHtmlContent(svg)).toBe(svg);
  });

  it('leaves the line breaks laid out inside an SVG diagram unchanged', () => {
    const content = 'Before\n<svg viewBox="0 0 20 20">\n<circle cx="10" cy="10" r="5" />\n</svg>\nAfter';

    expect(toHtmlContent(content)).toBe(content);
  });

  it('preserves the complete outer SVG when SVG elements are nested', () => {
    expect(toHtmlContent('<svg><svg></svg><text>line one\nline two</text></svg>After\nmore')).toBe(
      '<svg><svg></svg><text>line one\nline two</text></svg>After<br>more'
    );
  });

  it('does not start an SVG diagram inside a quoted attribute value', () => {
    expect(toHtmlContent('<a title="first\nvalue<svg>">Guide</a>\nNext\n<svg></svg>')).toBe(
      '<a title="first\nvalue<svg>">Guide</a><br>Next\n<svg></svg>'
    );
  });

  it('still converts line breaks after a self-closing SVG', () => {
    expect(toHtmlContent('<svg/>Week 1\nRead the guide\nThen practice')).toBe(
      '<svg/>Week 1<br>Read the guide<br>Then practice'
    );
  });

  it('keeps preformatted text in a pre element written with a trailing slash', () => {
    expect(toHtmlContent('<pre/>first\n    second</pre>After\nmore')).toBe(
      '<pre/>first\n    second</pre>After<br>more'
    );
  });

  it('does not count SVG tags inside a CDATA section as nested diagrams', () => {
    expect(toHtmlContent('<svg><text><![CDATA[> <svg>]]></text></svg>After\nmore')).toBe(
      '<svg><text><![CDATA[> <svg>]]></text></svg>After<br>more'
    );
  });

  it('ends CDATA-like markup at the first > outside an SVG diagram', () => {
    expect(toHtmlContent('<b><![CDATA[ a>\nNext]]>\nEnd')).toBe('<b><![CDATA[ a><br>Next]]><br>End');
  });

  it('keeps repeated unterminated CDATA openers inside an SVG diagram unchanged', () => {
    const fragments = '<![CDATA[>'.repeat(2000);
    const content = `<svg>${fragments}</svg>After\nmore`;

    expect(toHtmlContent(content)).toBe(`<svg>${fragments}</svg>After<br>more`);
  });

  it('keeps repeated CDATA openers with no later > outside an SVG diagram unchanged', () => {
    const content = `<p>x</p>${'<![CDATA['.repeat(2000)}`;

    expect(toHtmlContent(content)).toBe(content);
  });

  it('keeps repeated unterminated comment openers unchanged', () => {
    const content = `<p>x</p>${'<!--'.repeat(2000)}`;

    expect(toHtmlContent(content)).toBe(content);
  });

  it('keeps a terminated comment intact and still converts the break after it', () => {
    expect(toHtmlContent('<b><!-- one -->\nNext <!-- two</b>')).toBe('<b><!-- one --><br>Next <!-- two</b>');
  });

  it('keeps repeated unfinished ordinary tags unchanged', () => {
    const content = `<p>Hello</p>${'<a'.repeat(2000)}`;

    expect(toHtmlContent(content)).toBe(content);
  });

  it('still tokenizes a tag after an unfinished quoted tag', () => {
    expect(toHtmlContent('<a title="<p>\nmore')).toBe('<a title="<p>\nmore');
  });

  it('leaves laid-out HTML and preformatted text unchanged', () => {
    const html = '<p>Hello</p>\n<p>World</p>\n<pre>line one\nline two</pre>';

    expect(toHtmlContent(html)).toBe(html);
  });
});
