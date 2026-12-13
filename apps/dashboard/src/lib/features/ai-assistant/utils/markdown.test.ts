import { describe, expect, it } from 'vitest';

import { renderMarkdown, sanitizeChatHtml } from './markdown';
import { renderMentions } from './mentions';

describe('sanitizeChatHtml', () => {
  it('strips script handlers and javascript links from model output', () => {
    const html = sanitizeChatHtml(
      renderMentions(
        renderMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1)) <script>alert(2)</script>'),
        'c1'
      )
    );

    expect(html).not.toContain('onerror');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script');
  });

  it('keeps mention links usable by the bubble click handler', () => {
    const html = sanitizeChatHtml(renderMentions(renderMarkdown('@[Intro](lesson:abc123)'), 'c1'));

    expect(html).toContain('data-mention-route=');
    expect(html).toContain('mention-link');
  });

  it('removes markup smuggled through a mention label', () => {
    const html = sanitizeChatHtml(renderMentions('<a href="lesson:abc"><img src=x onerror=alert(2)></a>', 'c1'));

    expect(html).not.toContain('onerror');
  });
});
