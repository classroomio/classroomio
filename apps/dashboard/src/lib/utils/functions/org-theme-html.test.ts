import { describe, expect, it } from 'vitest';
import { applyOrgThemeToHtml } from './org-theme-html';

const PAGE = '<html><head></head><body class="x"><div></div></body></html>';

function freshState() {
  return { bodyWritten: false, styleWritten: false };
}

describe('applyOrgThemeToHtml', () => {
  it('adds a named theme to the body', () => {
    const html = applyOrgThemeToHtml(PAGE, 'green', freshState());

    expect(html).toContain('<body data-theme="green" class="x">');
    expect(html).not.toContain('<style>');
  });

  it('adds the body attribute and theme styles for a hex theme', () => {
    const html = applyOrgThemeToHtml(PAGE, '#1a7f37', freshState());

    expect(html).toContain('<body data-theme="#1a7f37"');
    expect(html).toContain('body[data-theme="#1a7f37"]');
  });

  it('rejects themes that could break out of the attribute', () => {
    const html = applyOrgThemeToHtml(PAGE, '"><script>alert(1)</script>', freshState());

    expect(html).toBe(PAGE);
  });

  it('leaves the page alone without a theme', () => {
    expect(applyOrgThemeToHtml(PAGE, undefined, freshState())).toBe(PAGE);
  });

  it('writes once across chunks', () => {
    const state = freshState();
    const first = applyOrgThemeToHtml(PAGE, 'green', state);
    const second = applyOrgThemeToHtml('<body>', 'green', state);

    expect(first).toContain('data-theme="green"');
    expect(second).toBe('<body>');
  });
});
