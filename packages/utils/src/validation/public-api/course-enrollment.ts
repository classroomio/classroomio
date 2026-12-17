import * as z from 'zod';

export const ZPublicApiEnrollCourseStudent = z.object({
  email: z
    .email()
    .describe(
      'The student to enroll. If not joined, the course goes on their organization invite (a new email takes a seat as a pending member)'
    ),
  sendEmail: z
    .boolean()
    .default(true)
    .describe(
      'Send the invite email when the invite is new, changed or never emailed, or the welcome email when joined or activated. Default: true.'
    ),
  activate: z
    .boolean()
    .default(false)
    .describe(
      'Make the student active now, creating their account if they have none, instead of inviting them. Org admins only. Default: false.'
    ),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe(
      'With activate: true, the certificate name for a student this call activates. Only replaces a blank or email-prefix name, never on an account in another org.'
    )
});
export type TPublicApiEnrollCourseStudent = z.infer<typeof ZPublicApiEnrollCourseStudent>;

export const ZPublicApiCourseEnrollmentStatus = z.enum([
  'enrolled',
  'already_enrolled',
  'activated',
  'invited',
  'already_invited'
]);
export type TPublicApiCourseEnrollmentStatus = z.infer<typeof ZPublicApiCourseEnrollmentStatus>;

export const ZPublicApiEnrollCourseStudentResponse = z.object({
  status: ZPublicApiCourseEnrollmentStatus.describe(
    'enrolled, activated and invited describe what this call did; already_enrolled and already_invited mean the student already was'
  ),
  memberId: z.uuid().nullable().describe('Course member id when the student is enrolled'),
  inviteId: z
    .uuid()
    .nullable()
    .describe('Organization invite id when the student was invited; the invite carries this course'),
  inviteKind: z
    .enum(['organization'])
    .nullable()
    .describe(
      'Always organization when inviteId is set: course email invites are organization invites that list courses'
    ),
  inviteLink: z
    .string()
    .nullable()
    .describe('Accept URL for an invite this call issued; null when reusing an existing member or invite'),
  email: z.string()
});
export type TPublicApiEnrollCourseStudentResponse = z.infer<typeof ZPublicApiEnrollCourseStudentResponse>;
