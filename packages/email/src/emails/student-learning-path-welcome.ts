import * as z from 'zod';

import { defineEmail } from '../send';
import { escapeHtml } from '../utils/functions/email-helpers';
import { getDefaultTemplate } from '../templates';
import { ZEmailBranding } from '../core/branding';

export const studentLearningPathWelcomeEmail = defineEmail({
  id: 'studentLearningPathWelcome',
  subject: (fields) => `You have access to ${fields.learningPathName} learning path`,
  schema: z.object({
    orgName: z.string().min(1),
    learningPathName: z.string().min(1),
    loginUrl: z.string().min(1),
    customMessage: z.string().optional(),
    branding: ZEmailBranding
  }),
  render: (fields) => {
    const hasCustomMessage = !!fields.customMessage && fields.customMessage.trim().length > 0;

    const intro = hasCustomMessage
      ? fields.customMessage
      : `
      <p>Hi there,</p>
      <p>You now have access to <strong>${escapeHtml(fields.learningPathName)}</strong> in <strong>${escapeHtml(fields.orgName)}</strong>.</p>
      <p>If you run into any issues, reach out to your instructor(s).</p>
      <p>Cheers,</p>
      <p>${escapeHtml(fields.orgName)}</p>
    `;

    const content = `
      ${intro}
      <p><a href="${fields.loginUrl}">Sign in to the LMS</a> to open the learning path and start learning.</p>
    `;

    return getDefaultTemplate(content, fields.branding);
  }
});
