import { describe, expect, it } from 'vitest';

import { getBlockHeadline } from './block-list-utils';
import type { BlockViewModel } from './types';

function createBlock(type: string, data: Record<string, unknown>, content = ''): BlockViewModel {
  return { id: 'block-1', type, data, content } as unknown as BlockViewModel;
}

describe('getBlockHeadline', () => {
  it('decodes HTML entities in a note', () => {
    const block = createBlock('note', {}, '<p>Q&amp;A &lt;draft&gt; &#39;one&#39; caf&#233;&nbsp;now</p>');

    expect(getBlockHeadline(block)).toBe("Q&A <draft> 'one' café now");
  });

  it('does not turn escaped markup into tags', () => {
    const block = createBlock('note', {}, '<p>&lt;b&gt;bold&lt;/b&gt;</p>');

    expect(getBlockHeadline(block)).toBe('<b>bold</b>');
  });

  it('uses the first non-empty process step heading', () => {
    const block = createBlock('process', {
      steps: [
        { id: 'a', heading: ' ', body: '' },
        { id: 'b', heading: 'Gather the data', body: '' }
      ]
    });

    expect(getBlockHeadline(block)).toBe('Gather the data');
  });

  it('prefers a name over note text and reads video titles', () => {
    expect(getBlockHeadline(createBlock('document', { name: 'Cheat sheet.pdf' }))).toBe('Cheat sheet.pdf');
    expect(getBlockHeadline(createBlock('video', { metadata: { title: 'Intro' }, fileName: 'file.mp4' }))).toBe(
      'Intro'
    );
  });

  it('truncates without splitting a surrogate pair', () => {
    const block = createBlock('document', { name: `${'a '.repeat(29)}a😀 and more text after` });

    expect(getBlockHeadline(block)).toBe(`${'a '.repeat(29)}a😀…`);
  });

  it('truncates long text and returns empty when there is nothing to show', () => {
    const long = createBlock('note', {}, `<p>${'word '.repeat(30)}</p>`);

    expect(getBlockHeadline(long).endsWith('…')).toBe(true);
    expect(getBlockHeadline(long).length).toBeLessThanOrEqual(61);
    expect(getBlockHeadline(createBlock('image', {}))).toBe('');
  });
});
