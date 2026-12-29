/**
 * Auto-import all email definitions to register them in the registry
 *
 * When this module is imported, all emails are automatically registered
 * and available for use with the send() function.
 */

// Import all email definitions (side effect: registers them)
export * from './forgot-password';
export * from './welcome';
export * from './verify-email';
export * from './on-password-reset';
export * from './profile-updated';
export * from './invite-teacher';
export * from './team-role-changed';
export * from './newsfeed';
export * from './kb-page-comments';
export * from './kb-page-citations';
export * from './student-course-welcome';
export * from './student-course-completion';
export * from './student-course-invite';
export * from './teacher-student-joined';
export * from './teacher-student-buy-request';
export * from './student-prove-payment';
export * from './teacher-course-welcome';
export * from './student-org-invite';
export * from './student-cohort-welcome';
export * from './student-learning-path-welcome';
export * from './student-learning-path-completion';
export * from './student-learning-path-invite';
export * from './cohort-goal-reminder';
export * from './quiz-assigned';
export * from './template-shared';
export * from './session';
export * from './submission-received';
export * from './submission-graded';
export * from './early-adopter-ready';
export * from './early-adopter-reminder';
export * from './student-limit-reached';
export * from './certificate-requested';
export * from './student-limit-approaching';
export * from './payment-failed';
export * from './content-report-alert';
export * from './webhook-failing';
export * from './webhook-disabled';
export * from './academy-student-lock';

import type { kbPageCommentMentionEmail, kbPageCommentNewEmail, kbPageCommentReplyEmail } from './kb-page-comments';
import type { kbPageLessonsConfirmedEmail } from './kb-page-citations';
import type { newsfeedCommentEmail, newsfeedPostEmail } from './newsfeed';

// Import types for schema mapping (must be after exports to avoid circular dependency)
import type { forgotPasswordEmail } from './forgot-password';
import type { inviteTeacherEmail } from './invite-teacher';
import type { teamRoleChangedEmail } from './team-role-changed';
import type { onPasswordResetEmail } from './on-password-reset';
import type { profileUpdatedEmail } from './profile-updated';
import type { studentCourseInviteEmail } from './student-course-invite';
import type { studentCourseCompletionEmail } from './student-course-completion';
import type { studentCourseWelcomeEmail } from './student-course-welcome';
import type { studentProvePaymentEmail } from './student-prove-payment';
import type { studentOrgInviteEmail } from './student-org-invite';
import type { studentCohortWelcomeEmail } from './student-cohort-welcome';
import type { studentLearningPathWelcomeEmail } from './student-learning-path-welcome';
import type { studentLearningPathCompletionEmail } from './student-learning-path-completion';
import type { studentLearningPathInviteEmail } from './student-learning-path-invite';
import type { cohortGoalReminderEmail } from './cohort-goal-reminder';
import type { quizAssignedEmail } from './quiz-assigned';
import type { templateSharedEmail } from './template-shared';
import type { sessionReminderEmail, sessionUpdatedEmail } from './session';
import type { submissionReceivedEmail } from './submission-received';
import type { submissionGradedEmail } from './submission-graded';
import type { earlyAdopterReadyEmail } from './early-adopter-ready';
import type { earlyAdopterReminderEmail } from './early-adopter-reminder';
import type { studentLimitReachedEmail } from './student-limit-reached';
import type { certificateRequestedEmail } from './certificate-requested';
import type { studentLimitApproachingEmail } from './student-limit-approaching';
import type { paymentFailedEmail } from './payment-failed';
import type { contentReportAlertEmail } from './content-report-alert';
import type { webhookFailingEmail } from './webhook-failing';
import type { webhookDisabledEmail } from './webhook-disabled';
import type { academyStudentLockEmail } from './academy-student-lock';
import type { teacherCourseWelcomeEmail } from './teacher-course-welcome';
import type { teacherStudentBuyRequestEmail } from './teacher-student-buy-request';
import type { teacherStudentJoinedEmail } from './teacher-student-joined';
import type { verifyEmailEmail } from './verify-email';
import type { welcomeEmail } from './welcome';

/**
 * Type mapping that maps each EmailId to its corresponding Zod schema type
 * This is used for compile-time type inference in sendEmail()
 *
 * **Important**: When adding a new email, add its schema mapping here!
 */
export type EmailSchemas = {
  forgotPassword: typeof forgotPasswordEmail.template.schema;
  welcome: typeof welcomeEmail.template.schema;
  verifyEmail: typeof verifyEmailEmail.template.schema;
  onPasswordReset: typeof onPasswordResetEmail.template.schema;
  profileUpdated: typeof profileUpdatedEmail.template.schema;
  inviteTeacher: typeof inviteTeacherEmail.template.schema;
  teamRoleChanged: typeof teamRoleChangedEmail.template.schema;
  newsfeedPost: typeof newsfeedPostEmail.template.schema;
  newsfeedComment: typeof newsfeedCommentEmail.template.schema;
  kbPageCommentMention: typeof kbPageCommentMentionEmail.template.schema;
  kbPageCommentReply: typeof kbPageCommentReplyEmail.template.schema;
  kbPageCommentNew: typeof kbPageCommentNewEmail.template.schema;
  kbPageLessonsConfirmed: typeof kbPageLessonsConfirmedEmail.template.schema;
  studentCourseWelcome: typeof studentCourseWelcomeEmail.template.schema;
  studentCourseCompletion: typeof studentCourseCompletionEmail.template.schema;
  studentCourseInvite: typeof studentCourseInviteEmail.template.schema;
  teacherStudentJoined: typeof teacherStudentJoinedEmail.template.schema;
  teacherStudentBuyRequest: typeof teacherStudentBuyRequestEmail.template.schema;
  studentProvePayment: typeof studentProvePaymentEmail.template.schema;
  teacherCourseWelcome: typeof teacherCourseWelcomeEmail.template.schema;
  studentOrgInvite: typeof studentOrgInviteEmail.template.schema;
  studentCohortWelcome: typeof studentCohortWelcomeEmail.template.schema;
  studentLearningPathWelcome: typeof studentLearningPathWelcomeEmail.template.schema;
  studentLearningPathCompletion: typeof studentLearningPathCompletionEmail.template.schema;
  studentLearningPathInvite: typeof studentLearningPathInviteEmail.template.schema;
  cohortGoalReminder: typeof cohortGoalReminderEmail.template.schema;
  quizAssigned: typeof quizAssignedEmail.template.schema;
  templateShared: typeof templateSharedEmail.template.schema;
  sessionReminder: typeof sessionReminderEmail.template.schema;
  sessionUpdated: typeof sessionUpdatedEmail.template.schema;
  submissionReceived: typeof submissionReceivedEmail.template.schema;
  submissionGraded: typeof submissionGradedEmail.template.schema;
  earlyAdopterReady: typeof earlyAdopterReadyEmail.template.schema;
  earlyAdopterReminder: typeof earlyAdopterReminderEmail.template.schema;
  studentLimitReached: typeof studentLimitReachedEmail.template.schema;
  certificateRequested: typeof certificateRequestedEmail.template.schema;
  studentLimitApproaching: typeof studentLimitApproachingEmail.template.schema;
  paymentFailed: typeof paymentFailedEmail.template.schema;
  contentReportAlert: typeof contentReportAlertEmail.template.schema;
  webhookFailing: typeof webhookFailingEmail.template.schema;
  webhookDisabled: typeof webhookDisabledEmail.template.schema;
  academyStudentLock: typeof academyStudentLockEmail.template.schema;
};
