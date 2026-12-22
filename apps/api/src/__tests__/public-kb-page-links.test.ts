import { describe, expect, it } from 'vitest';
import { resolvePublicKbPageLinks } from '@api/services/kb/public-kb-page-links';

const PUBLIC_ID = '8f000000-2000-4000-8000-000000000001';
const PRIVATE_ID = '8f000000-1000-4000-8000-000000000001';

describe('resolvePublicKbPageLinks', () => {
  const slugs = new Map([[PUBLIC_ID, 'instructor-playbook']]);

  it('points a link to a public page at its help-center URL', () => {
    const html = `<p>See <a data-kb-page-link="${PUBLIC_ID}" href="/org/acme/kb/${PUBLIC_ID}" class="kb-page-link">Playbook</a></p>`;

    expect(resolvePublicKbPageLinks(html, slugs)).toBe(
      '<p>See <a href="/kb/instructor-playbook" class="kb-page-link">Playbook</a></p>'
    );
  });

  it('keeps only the text of a link to a page that is not public', () => {
    const html = `<p>See <a href="/org/acme/kb/${PRIVATE_ID}" data-kb-page-link="${PRIVATE_ID}">My <strong>notes</strong></a>.</p>`;

    expect(resolvePublicKbPageLinks(html, slugs)).toBe('<p>See My <strong>notes</strong>.</p>');
  });

  it('leaves ordinary links alone', () => {
    const html = '<p><a href="https://example.com">Example</a></p>';

    expect(resolvePublicKbPageLinks(html, slugs)).toBe(html);
  });
});
