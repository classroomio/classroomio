import { describe, expect, it } from 'vitest';

import { sanitizePostBodyHtml } from '../sanitize';

describe('sanitizePostBodyHtml', () => {
  it('keeps the formatting a post needs', () => {
    const html =
      '<h2>Heading</h2><p>Text with <strong>bold</strong>, <em>italic</em> and <a href="https://example.com">a link</a>.</p><blockquote><p>Quote</p></blockquote><ul><li>One</li></ul><pre><code>const a = 1;</code></pre><table><tbody><tr><td>Cell</td></tr></tbody></table>';

    expect(sanitizePostBodyHtml(html)).toBe(html);
  });

  it('turns h1 into h2 because the title is the page h1', () => {
    expect(sanitizePostBodyHtml('<h1>Big</h1>')).toBe('<h2>Big</h2>');
    expect(sanitizePostBodyHtml('<H1 class="x">Big</H1>')).toBe('<h2>Big</h2>');
  });

  it.each([
    ['script tags', '<p>Hi</p><script>alert(1)</script>', '<p>Hi</p>'],
    ['event handlers', '<p onclick="alert(1)">Hi</p>', '<p>Hi</p>'],
    ['inline styles', '<p style="color:red">Hi</p>', '<p>Hi</p>'],
    ['iframes', '<iframe src="https://evil.test"></iframe><p>Hi</p>', '<p>Hi</p>'],
    ['javascript links', '<a href="javascript:alert(1)">x</a>', '<a>x</a>'],
    ['data images', '<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">', ''],
    ['javascript images', '<img src="javascript:alert(1)">', ''],
    ['protocol-relative images', '<img src="//evil.test/a.png">', '']
  ])('removes %s', (_label, input, expected) => {
    expect(sanitizePostBodyHtml(input)).toBe(expected);
  });

  it('keeps https and root-relative images and makes them lazy', () => {
    expect(sanitizePostBodyHtml('<img src="https://cdn.example.com/a.png" alt="A">')).toBe(
      '<img src="https://cdn.example.com/a.png" alt="A" loading="lazy">'
    );
    expect(sanitizePostBodyHtml('<img src="/assets/a.png" alt="">')).toContain('src="/assets/a.png"');
  });

  it('forces rel on links that open a new tab', () => {
    expect(sanitizePostBodyHtml('<a href="https://example.com" target="_blank">x</a>')).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>'
    );
  });
});
