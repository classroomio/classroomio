import { describe, expect, it } from 'vitest';
import { stripKbPageCommentMarks } from '../src/functions/kb-page-comment-marks';

const keepOnly =
  (...threadIds: string[]) =>
  (threadId: string) =>
    threadIds.includes(threadId);

describe('stripKbPageCommentMarks', () => {
  it('unwraps a mark whose thread is not kept and keeps its text', () => {
    const html = '<p>Hello <span data-kb-page-comment="gone" class="kb-page-comment-mark">world</span>!</p>';

    expect(stripKbPageCommentMarks(html, keepOnly())).toBe('<p>Hello world!</p>');
  });

  it('leaves marks of kept threads untouched', () => {
    const html = '<p><span data-kb-page-comment="live" class="kb-page-comment-mark">kept</span></p>';

    expect(stripKbPageCommentMarks(html, keepOnly('live'))).toBe(html);
  });

  it('keeps nested spans and inline markup inside a removed mark', () => {
    const html =
      '<p><span data-kb-page-comment="gone" class="kb-page-comment-mark">a <span style="color: red">b</span> <strong>c</strong></span> d</p>';

    expect(stripKbPageCommentMarks(html, keepOnly())).toBe(
      '<p>a <span style="color: red">b</span> <strong>c</strong> d</p>'
    );
  });

  it('removes every split piece of a mark across nodes and keeps other threads', () => {
    const html =
      '<h2><span data-kb-page-comment="gone" class="kb-page-comment-mark">Title</span></h2>' +
      '<p><span data-kb-page-comment="gone" class="kb-page-comment-mark">Body</span> ' +
      '<span data-kb-page-comment="live" class="kb-page-comment-mark">Other</span></p>';

    expect(stripKbPageCommentMarks(html, keepOnly('live'))).toBe(
      '<h2>Title</h2><p>Body <span data-kb-page-comment="live" class="kb-page-comment-mark">Other</span></p>'
    );
  });

  it('is idempotent and ignores HTML without marks', () => {
    const html = '<p>Plain <span class="other">text</span></p>';

    expect(stripKbPageCommentMarks(html, keepOnly())).toBe(html);

    const once = stripKbPageCommentMarks('<p><span data-kb-page-comment="x">t</span></p>', keepOnly());
    expect(stripKbPageCommentMarks(once, keepOnly())).toBe(once);
  });
});
