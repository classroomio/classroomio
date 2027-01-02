import { describe, expect, it } from 'vitest';
import { buildKbVersionDiff, htmlToKbVersionBlocks } from './kb-version-diff';

describe('htmlToKbVersionBlocks', () => {
  it('splits headings, paragraphs and list items into separate blocks', () => {
    const html =
      '<h2>Refunds</h2><p>You get a full refund.</p><ul><li><p>Within 14 days</p></li><li><p>Unused</p></li></ul>' +
      '<ol><li><p>Email us</p></li></ol>';

    expect(htmlToKbVersionBlocks(html)).toEqual([
      { kind: 'heading', level: 2, text: 'Refunds' },
      { kind: 'paragraph', text: 'You get a full refund.' },
      { kind: 'bulletItem', text: 'Within 14 days' },
      { kind: 'bulletItem', text: 'Unused' },
      { kind: 'orderedItem', text: 'Email us' }
    ]);
  });

  it('keeps blocks from joined notes apart and decodes entities', () => {
    const html = '<p>full refund.</p>\n<h3>When you can get a refund</h3><p>Fish &amp; chips&nbsp;now</p>';

    expect(htmlToKbVersionBlocks(html).map((block) => block.text)).toEqual([
      'full refund.',
      'When you can get a refund',
      'Fish & chips now'
    ]);
  });

  it('labels nested list items, task items, quotes and code', () => {
    const html =
      '<ul><li><p>Parent</p><ol><li><p>Child</p></li></ol></li></ul>' +
      '<ul data-type="taskList"><li data-checked="false"><p>Todo</p></li></ul>' +
      '<blockquote><p>Quoted</p></blockquote><pre><code>npm i</code></pre>';

    expect(htmlToKbVersionBlocks(html).map((block) => block.kind)).toEqual([
      'bulletItem',
      'orderedItem',
      'taskItem',
      'quote',
      'code'
    ]);
  });
});

describe('buildKbVersionDiff', () => {
  it('shows a one-word edit as a changed block with a word diff, not the whole page replaced', () => {
    const oldHtml = '<h2>Refunds</h2><p>You get a full refund.</p><p>Contact support.</p>';
    const newHtml = '<h2>Refunds</h2><p>You get a partial refund.</p><p>Contact support.</p>';

    const rows = buildKbVersionDiff(oldHtml, newHtml);

    expect(rows.map((row) => row.status)).toEqual(['unchanged', 'changed', 'unchanged']);
    const changed = rows[1];
    expect(changed.status === 'changed' && changed.parts.filter((part) => part.added || part.removed)).toEqual([
      { value: 'full', added: undefined, removed: true },
      { value: 'partial', added: true, removed: undefined }
    ]);
  });

  it('lists added and removed blocks separately', () => {
    const rows = buildKbVersionDiff('<p>Keep</p><h2>Old heading</h2>', '<p>Keep</p><ul><li><p>New item</p></li></ul>');

    expect(rows).toEqual([
      { status: 'unchanged', block: { kind: 'paragraph', text: 'Keep' } },
      { status: 'added', block: { kind: 'bulletItem', text: 'New item' } },
      { status: 'removed', block: { kind: 'heading', level: 2, text: 'Old heading' } }
    ]);
  });

  it('treats every block of a first version as added', () => {
    expect(buildKbVersionDiff('', '<p>One</p><p>Two</p>').map((row) => row.status)).toEqual(['added', 'added']);
  });
});
