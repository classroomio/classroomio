import { describe, expect, it } from 'vitest';
import { listKbSectionLinkTargets, resolvePublicKbPageLinks } from '@api/services/kb/public-kb-page-links';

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

  describe('links to a section', () => {
    const headings = new Map([
      [
        PUBLIC_ID,
        [
          { id: 'heading-1', anchor: 'grading-rules', title: 'Grading rules', level: 2 },
          { id: 'heading-2', anchor: 'late-work', title: 'Late work', level: 2 }
        ]
      ]
    ]);

    it('points at the heading by its current anchor', () => {
      const html = `<a data-kb-page-link="${PUBLIC_ID}" data-kb-heading="heading-2" href="/org/acme/kb/${PUBLIC_ID}#late-work">Late work</a>`;

      expect(resolvePublicKbPageLinks(html, slugs, headings)).toBe(
        '<a href="/kb/instructor-playbook#late-work" class="kb-page-link">Late work</a>'
      );
    });

    it('follows a renamed heading by its stable id when the stored anchor is stale', () => {
      const html = `<a data-kb-page-link="${PUBLIC_ID}" data-kb-heading="heading-1" href="/org/acme/kb/${PUBLIC_ID}#grading">Grading</a>`;

      expect(resolvePublicKbPageLinks(html, slugs, headings)).toBe(
        '<a href="/kb/instructor-playbook#grading-rules" class="kb-page-link">Grading</a>'
      );
    });

    it('falls back to the anchor in the href for a heading saved without an id', () => {
      const html = `<a data-kb-page-link="${PUBLIC_ID}" href="/org/acme/kb/${PUBLIC_ID}#late-work">Late</a>`;

      expect(resolvePublicKbPageLinks(html, slugs, headings)).toContain('href="/kb/instructor-playbook#late-work"');
    });

    it('opens the top of the page when the heading was deleted', () => {
      const html = `<a data-kb-page-link="${PUBLIC_ID}" data-kb-heading="gone" href="/org/acme/kb/${PUBLIC_ID}#gone">Gone</a>`;

      expect(resolvePublicKbPageLinks(html, slugs, headings)).toContain('href="/kb/instructor-playbook"');
    });

    it('lists the pages whose headings are needed', () => {
      const html = [
        `<a data-kb-page-link="${PUBLIC_ID}" data-kb-heading="heading-1" href="/x">A</a>`,
        `<a data-kb-page-link="${PRIVATE_ID}" href="/org/acme/kb/${PRIVATE_ID}">B</a>`
      ];

      expect(listKbSectionLinkTargets(html)).toEqual([PUBLIC_ID]);
    });
  });

  it('leaves ordinary links alone', () => {
    const html = '<p><a href="https://example.com">Example</a></p>';

    expect(resolvePublicKbPageLinks(html, slugs)).toBe(html);
  });
});
