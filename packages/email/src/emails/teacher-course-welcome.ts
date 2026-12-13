import * as z from 'zod';

import { defineEmail } from '../send';
import { escapeHtml } from '../utils/functions/email-helpers';
import { getDefaultTemplate } from '../templates';
import { ZEmailBranding } from '../core/branding';

export const teacherCourseWelcomeEmail = defineEmail({
  id: 'teacherCourseWelcome',
  subject: 'You have been invited to a course!',
  schema: z.object({
    name: z.string().min(1),
    orgName: z.string().min(1),
    courseName: z.string().min(1),
    inviteLink: z.url(),
    branding: ZEmailBranding
  }),
  render: (fields) => {
    const content = `
      <p>Hey ${fields.name},</p>
      <p>You have been given access to teach a course by ${escapeHtml(fields.orgName)}</p>
      <p>The course is titled: ${escapeHtml(fields.courseName)}</p>
      <div>
        <a class="button" href="${fields.inviteLink}">Open Dashboard</a>
      </div>
    `;

    return getDefaultTemplate(content, fields.branding);
  }
});
