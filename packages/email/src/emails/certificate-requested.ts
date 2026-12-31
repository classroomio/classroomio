import * as z from 'zod';

import { defineEmail } from '../send';
import { getDefaultTemplate } from '../templates';
import { escapeHtml } from '../utils/functions/email-helpers';

export const certificateRequestedEmail = defineEmail({
  id: 'certificateRequested',
  subject: 'A student requested a certificate',
  schema: z.object({
    orgName: z.string().min(1),
    courseName: z.string().min(1),
    studentFullname: z.string().min(1),
    reason: z.enum(['PLAN', 'DISABLED']),
    actionUrl: z.url()
  }),
  render: (fields) => {
    const orgName = escapeHtml(fields.orgName);
    const courseName = escapeHtml(fields.courseName);
    const studentFullname = escapeHtml(fields.studentFullname);
    const actionUrl = escapeHtml(fields.actionUrl);
    const isPlanLimit = fields.reason === 'PLAN';
    const explanation = isPlanLimit
      ? `Certificates are not included in <strong>${orgName}</strong>'s Free plan. Upgrade to turn on certificates for your courses.`
      : 'Certificates are turned off for this course. Turn them on in the course certificate settings so students who complete it can download theirs.';
    const buttonLabel = isPlanLimit ? 'Upgrade to enable certificates' : 'Enable certificates on this course';
    const content = `
      <p>Hi there,</p>
      <p><strong>${studentFullname}</strong> wants a certificate for <strong>${courseName}</strong>, but certificates are not available for this course yet.</p>
      <p>${explanation}</p>
      <div>
        <a class="button" href="${actionUrl}">${buttonLabel}</a>
      </div>
    `;

    return getDefaultTemplate(content);
  }
});
