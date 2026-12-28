// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyCommentMarkToHtml, readCommentQuote, stripCommentMarkFromHtml, toCommentAnchor } from './comment-utils';

const THREAD_ID = '8f000000-2000-4000-8000-000000000009';

describe('readCommentQuote', () => {
  it('reads the selected text with the text around it', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>Refunds take <strong>five</strong> days.</p><p>Ask support.</p>';
    const range = document.createRange();
    range.setStart(container.querySelector('strong')!.firstChild!, 0);
    range.setEnd(container.querySelectorAll('p')[1].firstChild!, 3);

    expect(readCommentQuote(container, range)).toEqual({
      quotedText: 'five days.Ask',
      prefix: 'Refunds take ',
      suffix: ' support.'
    });
  });

  it('returns null for a selection outside the container', () => {
    const container = document.createElement('div');
    const outside = document.createElement('p');
    outside.textContent = 'Elsewhere';
    const range = document.createRange();
    range.selectNodeContents(outside);

    expect(readCommentQuote(container, range)).toBeNull();
  });
});

describe('toCommentAnchor', () => {
  it('trims the quote and drops empty context', () => {
    expect(toCommentAnchor(THREAD_ID, { quotedText: ' five ', prefix: '  ', suffix: ' days' })).toEqual({
      version: 1,
      threadId: THREAD_ID,
      quotedText: 'five',
      prefix: undefined,
      suffix: 'days'
    });
  });
});

describe('applyCommentMarkToHtml', () => {
  it('marks the quoted text, picking the occurrence its context names', () => {
    const html = '<p>Five days. Then five more.</p>';
    const marked = applyCommentMarkToHtml(html, THREAD_ID, { quotedText: 'five', prefix: 'Then ', suffix: ' more' });

    expect(marked).toBe(
      `<p>Five days. Then <span data-kb-page-comment="${THREAD_ID}" class="kb-page-comment-mark">five</span> more.</p>`
    );
  });

  it('marks a quote that spans formatting and paragraphs', () => {
    const html = '<p>Refunds take <strong>five</strong> days.</p><p>Ask support.</p>';
    const marked = applyCommentMarkToHtml(html, THREAD_ID, { quotedText: 'five days.Ask' })!;
    const template = document.createElement('template');
    template.innerHTML = marked;
    const marks = [...template.content.querySelectorAll(`[data-kb-page-comment="${THREAD_ID}"]`)];

    expect(marks.map((mark) => mark.textContent)).toEqual(['five', ' days.', 'Ask']);
    expect(stripCommentMarkFromHtml(marked, THREAD_ID)).toBe(html);
  });

  it('returns null when the quote is missing or already marked', () => {
    expect(applyCommentMarkToHtml('<p>Hello</p>', THREAD_ID, { quotedText: 'Bye' })).toBeNull();

    const marked = applyCommentMarkToHtml('<p>Hello</p>', THREAD_ID, { quotedText: 'Hello' })!;
    expect(applyCommentMarkToHtml(marked, THREAD_ID, { quotedText: 'Hello' })).toBeNull();
  });
});
