import { describe, expect, it } from 'vitest';

import {
  kbPageCommentMentionEmail,
  kbPageCommentNewEmail,
  kbPageCommentReplyEmail
} from '../src/emails/kb-page-comments';

const fields = {
  kbPageTitle: 'Discount <b>approval</b>',
  authorName: 'Tunde <script>',
  comment: 'Can we raise the cap to 20%? <img src=x>',
  kbPageLink: 'https://app.example.com/org/acme/kb/page-1?thread=t-1',
  orgName: 'Acme',
  branding: { orgName: 'Acme' }
};

describe('Knowledge Base comment emails', () => {
  it('tells the page owner about a new comment', () => {
    const rendered = kbPageCommentNewEmail.template.render(fields);

    expect(rendered).toContain('commented on <strong>Discount &lt;b&gt;approval&lt;/b&gt;</strong>');
    expect(rendered).toContain('View comment');
    expect(rendered).toContain('href="https://app.example.com/org/acme/kb/page-1?thread=t-1"');
  });

  it('names the page in the new comment subject', () => {
    const subject = kbPageCommentNewEmail.template.subject;

    expect(typeof subject === 'function' ? subject(fields) : subject).toBe('New comment on Discount <b>approval</b>');
  });

  it.each([
    ['mention', kbPageCommentMentionEmail],
    ['reply', kbPageCommentReplyEmail],
    ['new comment', kbPageCommentNewEmail]
  ])('escapes the author, title and comment in the %s email', (_label, email) => {
    const rendered = email.template.render(fields);

    expect(rendered).toContain('Tunde &lt;script&gt;');
    expect(rendered).toContain('Can we raise the cap to 20%? &lt;img src=x&gt;');
    expect(rendered).not.toContain('<img src=x>');
    expect(rendered).not.toContain('<b>approval</b>');
  });
});
