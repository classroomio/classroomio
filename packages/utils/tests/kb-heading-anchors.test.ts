import { describe, expect, it } from 'vitest';
import {
  applyKbHeadingAnchors,
  ensureKbHeadingIds,
  findKbHeadingAnchor,
  listKbHeadingAnchors,
  readKbHeadingFragment,
  renewKbHeadingIds,
  slugifyKbHeadingAnchor
} from '../src/functions/kb-heading-anchors';

describe('slugifyKbHeadingAnchor', () => {
  it('turns heading text into a readable anchor', () => {
    expect(slugifyKbHeadingAnchor('Install the CLI')).toBe('install-the-cli');
    expect(slugifyKbHeadingAnchor('  Billing & invoices (2026)  ')).toBe('billing-invoices-2026');
    expect(slugifyKbHeadingAnchor('Café résumé')).toBe('cafe-resume');
  });

  it('keeps letters of non-Latin scripts', () => {
    expect(slugifyKbHeadingAnchor('Привет мир')).toBe('привет-мир');
  });

  it('falls back when a heading has no letters or digits', () => {
    expect(slugifyKbHeadingAnchor('!!!')).toBe('section');
  });
});

describe('listKbHeadingAnchors', () => {
  it('reads stable ids and readable anchors across fragments, numbering repeated titles', () => {
    const headings = listKbHeadingAnchors([
      '<h2 id="a1" data-toc-id="a1">Setup</h2><p>x</p><h3 data-toc-id="b2">Step&nbsp;one</h3>',
      '<h2 id="legacy">Setup</h2><h2></h2><h4>Notes &amp; tips</h4>'
    ]);

    expect(headings).toEqual([
      { id: 'a1', anchor: 'setup', title: 'Setup', level: 2 },
      { id: 'b2', anchor: 'step-one', title: 'Step\u00a0one', level: 3 },
      { id: 'legacy', anchor: 'setup-2', title: 'Setup', level: 2 },
      { id: null, anchor: 'notes-tips', title: 'Notes & tips', level: 4 }
    ]);
  });

  it('reads text the way the browser does, ignoring inline tags', () => {
    expect(listKbHeadingAnchors(['<h2>Use <code>cio</code> it&#39;s easy</h2>'])[0].anchor).toBe('use-cio-it-s-easy');
  });
});

describe('applyKbHeadingAnchors', () => {
  it('puts the readable anchor in id and keeps the stable id in data-toc-id', () => {
    const { htmlParts, headings } = applyKbHeadingAnchors([
      '<h2 class="x" id="11111111-1111-4111-8111-111111111111" data-toc-id="11111111-1111-4111-8111-111111111111">Install</h2>',
      '<h3 id="legacy-id">Install</h3><h2>Configure</h2>'
    ]);

    expect(htmlParts).toEqual([
      '<h2 class="x" id="install" data-toc-id="11111111-1111-4111-8111-111111111111">Install</h2>',
      '<h3 id="install-2" data-toc-id="legacy-id">Install</h3><h2 id="configure">Configure</h2>'
    ]);
    expect(headings.map((heading) => heading.anchor)).toEqual(['install', 'install-2', 'configure']);
  });
});

describe('ensureKbHeadingIds', () => {
  const ids = () => {
    let next = 0;

    return () => `new-${++next}`;
  };

  it('gives headings without an id a stable one', () => {
    expect(ensureKbHeadingIds('<h2>Install</h2><p>x</p><h3 class="y">Run</h3>', ids())).toBe(
      '<h2 id="new-1" data-toc-id="new-1">Install</h2><p>x</p><h3 class="y" id="new-2" data-toc-id="new-2">Run</h3>'
    );
  });

  it('leaves headings that already have one untouched', () => {
    const html = '<h2 id="keep" data-toc-id="keep">Install</h2>';

    expect(ensureKbHeadingIds(html, ids())).toBe(html);
  });

  it('keeps an id saved before data-toc-id existed and replaces a repeated one', () => {
    expect(ensureKbHeadingIds('<h2 id="old">A</h2><h2 id="old" data-toc-id="old">B</h2><h2></h2>', ids())).toBe(
      '<h2 id="old" data-toc-id="old">A</h2><h2 id="new-1" data-toc-id="new-1">B</h2><h2></h2>'
    );
  });

  it('is stable when run again on its own output', () => {
    const once = ensureKbHeadingIds('<h2>Install</h2><h2>Install</h2>');

    expect(ensureKbHeadingIds(once, ids())).toBe(once);
  });
});

describe('renewKbHeadingIds', () => {
  it('replaces every heading id with a fresh one', () => {
    let next = 0;
    const html = '<h2 id="a" data-toc-id="a">Install</h2><p>x</p><h3 data-toc-id="b">Run</h3>';

    expect(renewKbHeadingIds(html, () => `fresh-${++next}`)).toBe(
      '<h2 id="fresh-1" data-toc-id="fresh-1">Install</h2><p>x</p><h3 id="fresh-2" data-toc-id="fresh-2">Run</h3>'
    );
  });
});

describe('findKbHeadingAnchor', () => {
  const headings = listKbHeadingAnchors(['<h2 data-toc-id="id-1">Install</h2><h2 data-toc-id="id-2">Configure</h2>']);

  it('finds a heading by its readable anchor or stable id', () => {
    expect(findKbHeadingAnchor(headings, { anchor: 'configure' })?.id).toBe('id-2');
    expect(findKbHeadingAnchor(headings, { anchor: 'id-1' })?.anchor).toBe('install');
  });

  it('follows a renamed heading by its stable id even when the stored anchor is stale', () => {
    const renamed = listKbHeadingAnchors(['<h2 data-toc-id="id-1">Install the app</h2>']);

    expect(findKbHeadingAnchor(renamed, { id: 'id-1', anchor: 'install' })?.anchor).toBe('install-the-app');
  });

  it('picks the heading whose anchor also matches when copied text repeats an id', () => {
    const repeated = listKbHeadingAnchors([
      '<h2 data-toc-id="id-1">Install</h2>',
      '<h2 data-toc-id="id-1">Upgrade</h2>'
    ]);

    expect(findKbHeadingAnchor(repeated, { id: 'id-1', anchor: 'upgrade' })?.title).toBe('Upgrade');
    expect(findKbHeadingAnchor(repeated, { id: 'id-1', anchor: 'stale' })?.title).toBe('Install');
  });

  it('returns null for a deleted heading', () => {
    expect(findKbHeadingAnchor(headings, { id: 'gone', anchor: 'gone' })).toBeNull();
  });
});

describe('readKbHeadingFragment', () => {
  it('reads and decodes the fragment', () => {
    expect(readKbHeadingFragment('/help/billing#%D0%BC%D0%B8%D1%80')).toBe('мир');
    expect(readKbHeadingFragment('/help/billing#')).toBeNull();
    expect(readKbHeadingFragment('/help/billing')).toBeNull();
  });
});
