import { describe, expect, it } from 'vitest';
import {
  isKbPageBlocksEmpty,
  resolveKbPageOpeningMode,
  toKbPageReadingBlocks,
  trimTrailingEmptyParagraphs
} from './kb-page-mode-utils';

const writtenPage = {
  canEditContent: true,
  requestedMode: null,
  isTemplate: false,
  isPersonalNote: false,
  isEmpty: false
};

describe('resolveKbPageOpeningMode', () => {
  it('opens a written page for reading', () => {
    expect(resolveKbPageOpeningMode(writtenPage)).toBe('view');
  });

  it('never opens the editor for a viewer who cannot edit', () => {
    expect(
      resolveKbPageOpeningMode({ ...writtenPage, canEditContent: false, requestedMode: 'edit', isEmpty: true })
    ).toBe('view');
  });

  it('opens the editor for an empty page, a requested edit, a template or a personal note', () => {
    expect(resolveKbPageOpeningMode({ ...writtenPage, isEmpty: true })).toBe('edit');
    expect(resolveKbPageOpeningMode({ ...writtenPage, requestedMode: 'edit' })).toBe('edit');
    expect(resolveKbPageOpeningMode({ ...writtenPage, isTemplate: true })).toBe('edit');
    expect(resolveKbPageOpeningMode({ ...writtenPage, isPersonalNote: true })).toBe('edit');
  });

  it('ignores other requested modes', () => {
    expect(resolveKbPageOpeningMode({ ...writtenPage, requestedMode: 'view' })).toBe('view');
  });
});

describe('trimTrailingEmptyParagraphs', () => {
  it('removes the empty paragraphs at the end of a note', () => {
    expect(trimTrailingEmptyParagraphs('<p>Hello</p><p></p><p><br></p> ')).toBe('<p>Hello</p>');
    expect(trimTrailingEmptyParagraphs('<p>Hello</p><p class="x">&nbsp;</p>')).toBe('<p>Hello</p>');
  });

  it('keeps empty paragraphs between content', () => {
    expect(trimTrailingEmptyParagraphs('<p>A</p><p></p><p>B</p>')).toBe('<p>A</p><p></p><p>B</p>');
  });
});

describe('toKbPageReadingBlocks', () => {
  it('drops empty notes and keeps other blocks', () => {
    const blocks = [
      { id: '1', type: 'note', content: '<p></p>' },
      { id: '2', type: 'video', content: '' },
      { id: '3', type: 'note', content: '<p>Text</p><p></p>' }
    ];

    expect(toKbPageReadingBlocks(blocks)).toEqual([
      { id: '2', type: 'video', content: '' },
      { id: '3', type: 'note', content: '<p>Text</p>' }
    ]);
  });
});

describe('isKbPageBlocksEmpty', () => {
  it('treats a page of empty notes as empty', () => {
    expect(isKbPageBlocksEmpty([])).toBe(true);
    expect(isKbPageBlocksEmpty([{ type: 'note', content: '<p><br></p>' }])).toBe(true);
    expect(isKbPageBlocksEmpty([{ type: 'image', content: '' }])).toBe(false);
  });
});
