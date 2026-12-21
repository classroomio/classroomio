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

  it('leaves laid-out HTML and preformatted text unchanged', () => {
    const html = '<p>Hello</p>\n<p>World</p>\n<pre>line one\nline two</pre>';

    expect(toHtmlContent(html)).toBe(html);
  });
});
