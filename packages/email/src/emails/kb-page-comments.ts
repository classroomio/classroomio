import * as z from 'zod';

import { defineEmail } from '../send';
import { getDefaultTemplate } from '../templates';
import { ZEmailBranding } from '../core/branding';

export const kbPageCommentMentionEmail = defineEmail({
  id: 'kbPageCommentMention',
  subject: 'You were mentioned in a page comment',
  schema: z.object({
    kbPageTitle: z.string().min(1),
    authorName: z.string().min(1),
    comment: z.string().min(1),
    kbPageLink: z.url(),
    orgName: z.string().min(1),
    branding: ZEmailBranding
  }),
  render: (fields) => {
    const content = `
      <p>${fields.authorName} mentioned you in a comment on <strong>${fields.kbPageTitle}</strong>.</p>
      <div style="font-style: italic; margin-top: 10px;">${fields.comment}</div>
      <div>
        <a class="button" href="${fields.kbPageLink}">View comment</a>
      </div>
    `;

    return getDefaultTemplate(content, fields.branding);
  }
});

export const kbPageCommentReplyEmail = defineEmail({
  id: 'kbPageCommentReply',
  subject: 'New reply on a page comment thread',
  schema: z.object({
    kbPageTitle: z.string().min(1),
    authorName: z.string().min(1),
    comment: z.string().min(1),
    kbPageLink: z.url(),
    orgName: z.string().min(1),
    branding: ZEmailBranding
  }),
  render: (fields) => {
    const content = `
      <p>${fields.authorName} replied in a comment thread on <strong>${fields.kbPageTitle}</strong>.</p>
      <div style="font-style: italic; margin-top: 10px;">${fields.comment}</div>
      <div>
        <a class="button" href="${fields.kbPageLink}">View thread</a>
      </div>
    `;

    return getDefaultTemplate(content, fields.branding);
  }
});
