import * as z from 'zod';

import { defineEmail } from '../send';
import { getDefaultTemplate } from '../templates';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

export const academyStudentLockEmail = defineEmail({
  id: 'academyStudentLock',
  subject: 'Some of your organizations will close to students',
  schema: z.object({
    orgName: z.string().min(1),
    academyNames: z.array(z.string().min(1)).min(1),
    lockDate: z.string().min(1),
    upgradeUrl: z.url()
  }),
  render: (fields) => {
    const academyItems = fields.academyNames.map((name) => `<li>${escapeHtml(name)}</li>`).join('');
    const countLabel = fields.academyNames.length === 1 ? 'this organization' : 'these organizations';

    const content = `
      <p>Hi there,</p>
      <p>Your plan for <strong>${escapeHtml(fields.orgName)}</strong> includes fewer organizations than your account has now. All of your organizations keep working for you and your team, and you can't create new ones until you are within your plan again.</p>
      <p>Students will lose access to ${countLabel} on <strong>${escapeHtml(fields.lockDate)}</strong>:</p>
      <ul>${academyItems}</ul>
      <p>Upgrade your plan or add an extra organization before then and nothing changes for students.</p>
      <div>
        <a class="button" href="${fields.upgradeUrl}">Review your plan</a>
      </div>
    `;

    return getDefaultTemplate(content);
  }
});
