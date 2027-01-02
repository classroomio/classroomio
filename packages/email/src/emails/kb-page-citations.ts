import * as z from 'zod';

import { defineEmail } from '../send';
import { getDefaultTemplate } from '../templates';
import { ZEmailBranding } from '../core/branding';
import { escapeHtml } from '../utils/functions/email-helpers';

export const kbPageLessonsConfirmedEmail = defineEmail({
  id: 'kbPageLessonsConfirmed',
  subject: 'A source page changed and your lessons were checked',
  schema: z.object({
    kbPageTitle: z.string().min(1),
    confirmedByName: z.string().min(1),
    courseTitle: z.string().min(1),
    lessonTitles: z.array(z.string().min(1)).min(1),
    kbPageLink: z.url(),
    orgName: z.string().min(1),
    branding: ZEmailBranding
  }),
  render: (fields) => {
    const lessons = fields.lessonTitles.map((title) => `<li>${escapeHtml(title)}</li>`).join('');
    const kbPageTitle = escapeHtml(fields.kbPageTitle);
    const courseTitle = escapeHtml(fields.courseTitle);
    const confirmedByName = escapeHtml(fields.confirmedByName);
    const content = `
      <p><strong>${kbPageTitle}</strong> changed after these lessons in <strong>${courseTitle}</strong> were written from it:</p>
      <ul>${lessons}</ul>
      <p>${confirmedByName} checked the change and marked the lessons as still right.</p>
      <div>
        <a class="button" href="${fields.kbPageLink}">View the page</a>
      </div>
    `;

    return getDefaultTemplate(content, fields.branding);
  }
});
