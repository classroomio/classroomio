import { describe, expect, it } from 'vitest';
import { sanitizeHtml } from '@cio/core/utils/sanitize-html';

describe('kb page link sanitizing', () => {
  it('keeps the page id that backlinks are found by', () => {
    const html =
      '<p>See <a data-kb-page-link="8f000000-2000-4000-8000-000000000001" href="/org/acme/kb/8f000000-2000-4000-8000-000000000001" class="kb-page-link">Playbook</a></p>';

    const sanitized = sanitizeHtml(html);

    expect(sanitized).toContain('data-kb-page-link="8f000000-2000-4000-8000-000000000001"');
    expect(sanitized).toContain('href="/org/acme/kb/8f000000-2000-4000-8000-000000000001"');
  });

  it('keeps heading anchor ids, so the editor does not mint new ones each time a page opens', () => {
    const sanitized = sanitizeHtml('<h2 id="install" data-toc-id="install">Install</h2>');

    expect(sanitized).toBe('<h2 id="install" data-toc-id="install">Install</h2>');
  });

  it('keeps the heading id of a link to a section', () => {
    const html = '<a data-kb-page-link="p1" data-kb-heading="h1" href="/org/acme/kb/p1#install">Install</a>';

    expect(sanitizeHtml(html)).toContain('data-kb-heading="h1"');
  });

  it('still drops other data attributes', () => {
    expect(sanitizeHtml('<a data-evil="1" href="/x">x</a>')).not.toContain('data-evil');
  });
});
