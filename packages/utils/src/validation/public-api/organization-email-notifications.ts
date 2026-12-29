import * as z from 'zod';

const TOGGLE_DESCRIPTIONS = {
  newStudent: 'Email tutors when a student enrolls in a course',
  newSubmission: 'Email tutors when a student submits work that needs grading',
  gradingResult: 'Email students when their submission is graded or updated',
  newsfeed: 'Email course members about new newsfeed posts and comments',
  quizAssigned: 'Email students when an exercise is assigned or nudged',
  cohortReminder: 'Email students about upcoming or overdue cohort learning goals',
  session: 'Email students before live sessions and when session details change',
  courseCompletion: 'Email students when they complete a course or learning path',
  templateShared: 'Email admins when an organization in the account shares, withdraws or updates a template',
  kbComments: 'Email team members about new comments, replies and @mentions on Knowledge Base pages',
  enrollmentWelcome: 'Send welcome emails when staff enroll students. Organization defaults only'
} as const;

const toggle = (key: keyof typeof TOGGLE_DESCRIPTIONS) => z.boolean().describe(TOGGLE_DESCRIPTIONS[key]);

const personalToggleShape = {
  newStudent: toggle('newStudent'),
  newSubmission: toggle('newSubmission'),
  gradingResult: toggle('gradingResult'),
  newsfeed: toggle('newsfeed'),
  quizAssigned: toggle('quizAssigned'),
  cohortReminder: toggle('cohortReminder'),
  session: toggle('session'),
  courseCompletion: toggle('courseCompletion'),
  templateShared: toggle('templateShared'),
  kbComments: toggle('kbComments')
};

const organizationToggleShape = {
  ...personalToggleShape,
  enrollmentWelcome: toggle('enrollmentWelcome')
};

const hasFields = (section: object | undefined) => Boolean(section && Object.keys(section).length > 0);

export const ZPublicApiUpdateEmailNotifications = z
  .object({
    personal: z
      .object(personalToggleShape)
      .partial()
      .optional()
      .describe("The API key creator's own email preferences in this organization; omitted keys keep their values"),
    organization: z
      .object(organizationToggleShape)
      .partial()
      .optional()
      .describe(
        'Organization defaults; false stops that email for everyone in the organization. Needs an org admin; omitted keys keep their values'
      )
  })
  .refine((data) => hasFields(data.personal) || hasFields(data.organization), {
    message: 'No fields to update'
  });
export type TPublicApiUpdateEmailNotifications = z.infer<typeof ZPublicApiUpdateEmailNotifications>;

export const ZPublicApiEmailNotificationsResponse = z.object({
  personal: z
    .object(personalToggleShape)
    .describe("The API key creator's own email preferences in this organization. true means the email is sent"),
  organization: z
    .object(organizationToggleShape)
    .nullable()
    .describe(
      'Organization defaults, where false stops that email for everyone; null unless the key creator is an org admin'
    )
});
