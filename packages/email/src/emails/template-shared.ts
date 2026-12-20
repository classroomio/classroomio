import * as z from 'zod';

import { defineEmail } from '../send';
import { getDefaultTemplate } from '../templates';
import { escapeHtml } from '../utils/functions/email-helpers';

export const templateSharedEmail = defineEmail({
  id: 'templateShared',
  subject: (fields) => {
    const subject = {
      shared: `${fields.sharedByName} shared "${fields.templateTitle}" with ${fields.orgName}`,
      unshared: `${fields.sharedByName} withdrew "${fields.templateTitle}" from your shared library`,
      updated: `${fields.sharedByName} updated "${fields.templateTitle}" in your shared library`
    }[fields.action];

    return `${subject} — ClassroomIO`;
  },
  schema: z.object({
    orgName: z.string().min(1),
    templateTitle: z.string().min(1),
    sharedByName: z.string().min(1),
    sourceOrgName: z.string().min(1),
    libraryUrl: z.string().min(1),
    action: z.enum(['shared', 'unshared', 'updated'])
  }),
  render: (fields) => {
    const intro = {
      shared: `${escapeHtml(fields.sharedByName)} from ${escapeHtml(fields.sourceOrgName)} shared a course template with ${escapeHtml(fields.orgName)}.`,
      unshared: `${escapeHtml(fields.sharedByName)} from ${escapeHtml(fields.sourceOrgName)} removed a course template from the shared library.`,
      updated: `${escapeHtml(fields.sharedByName)} from ${escapeHtml(fields.sourceOrgName)} updated a shared course template.`
    }[fields.action];
    const actionLabel = fields.action === 'updated' ? 'Review the changes' : 'Open the template library';
    const content = `
      <p>${intro}</p>
      <p><strong>Template:</strong> ${escapeHtml(fields.templateTitle)}</p>
      <div><a class="button" href="${escapeHtml(fields.libraryUrl)}">${actionLabel}</a></div>
      <p>You are receiving this because your organization is in the same account. You can turn these emails off in your notification settings.</p>
    `;

    return getDefaultTemplate(content);
  }
});
