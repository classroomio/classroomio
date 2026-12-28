import * as z from 'zod';

import { defineEmail } from '../send';
import { getDefaultTemplate } from '../templates';
import { ZEmailBranding } from '../core/branding';
import { escapeHtml } from '../utils/functions/email-helpers';

const ZKbPageCommentEmailFields = z.object({
  kbPageTitle: z.string().min(1),
  authorName: z.string().min(1),
  comment: z.string().min(1),
  kbPageLink: z.url(),
  orgName: z.string().min(1),
  branding: ZEmailBranding
});

type KbPageCommentEmailFields = z.infer<typeof ZKbPageCommentEmailFields>;

function renderKbPageCommentEmail(
  fields: KbPageCommentEmailFields,
  intro: (author: string, title: string) => string,
  buttonLabel: string
) {
  const author = escapeHtml(fields.authorName);
  const title = `<strong>${escapeHtml(fields.kbPageTitle)}</strong>`;
  const content = `
      <p>${intro(author, title)}</p>
      <div style="font-style: italic; margin-top: 10px; white-space: pre-wrap;">${escapeHtml(fields.comment)}</div>
      <div>
        <a class="button" href="${escapeHtml(fields.kbPageLink)}">${buttonLabel}</a>
      </div>
    `;

  return getDefaultTemplate(content, fields.branding);
}

export const kbPageCommentMentionEmail = defineEmail({
  id: 'kbPageCommentMention',
  subject: 'You were mentioned in a page comment',
  schema: ZKbPageCommentEmailFields,
  render: (fields) =>
    renderKbPageCommentEmail(
      fields,
      (author, title) => `${author} mentioned you in a comment on ${title}.`,
      'View comment'
    )
});

export const kbPageCommentReplyEmail = defineEmail({
  id: 'kbPageCommentReply',
  subject: 'New reply on a page comment thread',
  schema: ZKbPageCommentEmailFields,
  render: (fields) =>
    renderKbPageCommentEmail(
      fields,
      (author, title) => `${author} replied in a comment thread on ${title}.`,
      'View thread'
    )
});

export const kbPageCommentNewEmail = defineEmail({
  id: 'kbPageCommentNew',
  subject: (fields) => `New comment on ${fields.kbPageTitle}`,
  schema: ZKbPageCommentEmailFields,
  render: (fields) =>
    renderKbPageCommentEmail(fields, (author, title) => `${author} commented on ${title}.`, 'View comment')
});
