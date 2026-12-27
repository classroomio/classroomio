import { accountSecurityTopic } from './content/account-security';
import { billingTopic } from './content/billing';
import { certificatesTopic } from './content/certificates';
import { gettingStartedTopic } from './content/getting-started';
import { learningWithYourTeamTopic } from './content/learning-with-your-team';
import { studentHandbookTopic } from './content/student-handbook';
import { takingCoursesTopic } from './content/taking-courses';
import { teamHandbookTopic } from './content/team-handbook';
import { troubleshootingTopic } from './content/troubleshooting';
import type { HelpTopic } from './types';

/** Topics in the order they appear in their space. */
export const HELP_TOPICS: HelpTopic[] = [
  gettingStartedTopic,
  takingCoursesTopic,
  certificatesTopic,
  billingTopic,
  accountSecurityTopic,
  troubleshootingTopic,
  learningWithYourTeamTopic,
  teamHandbookTopic,
  studentHandbookTopic
];
