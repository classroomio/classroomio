import * as z from 'zod';

import { defineEmail } from '../send';
import { ZEmailBranding } from '../core/branding';
import {
  getStudentEmailCopy,
  getLocalizedCourseDueStatus,
  renderStudentEmail,
  renderStudentEmailSubject
} from '../core/student-email';

/** Due-soon and overdue reminder for a course inside a learning path. `daysUntilDue` ≤ 0 reads as overdue. */
export const learningPathCourseDueEmail = defineEmail({
  id: 'learningPathCourseDue',
  subject: (fields, context) => {
    const { locale } = getStudentEmailCopy('learningPathCourseDue', context);

    return renderStudentEmailSubject(
      'learningPathCourseDue',
      {
        org_name: fields.orgName,
        path_name: fields.learningPathName,
        course_name: fields.courseName,
        due_status: getLocalizedCourseDueStatus(fields.daysUntilDue, locale)
      },
      context
    );
  },
  schema: z.object({
    orgName: z.string().min(1),
    learningPathName: z.string().min(1),
    courseName: z.string().min(1),
    daysUntilDue: z.number().int(),
    loginUrl: z.string().min(1),
    branding: ZEmailBranding
  }),
  render: (fields, context) => {
    const { locale } = getStudentEmailCopy('learningPathCourseDue', context);

    return renderStudentEmail({
      id: 'learningPathCourseDue',
      values: {
        org_name: fields.orgName,
        path_name: fields.learningPathName,
        course_name: fields.courseName,
        due_status: getLocalizedCourseDueStatus(fields.daysUntilDue, locale)
      },
      actionUrl: fields.loginUrl,
      branding: fields.branding,
      context
    });
  }
});
