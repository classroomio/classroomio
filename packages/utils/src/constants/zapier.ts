import type { TOrganizationApiKeyScope } from '../validation/organization';
import { OFFLINE_ACCESS_SCOPE } from './oauth-scopes';
import type { TWebhookEventType } from './webhook';

export const ZAPIER_HOOK_HOSTS = ['hooks.zapier.com'] as const;

export const ZAPIER_LISTING_URL = 'https://zapier.com/apps/classroomio/integrations';

export const ZAPIER_OAUTH_SCOPES = [
  OFFLINE_ACCESS_SCOPE,
  'audience:read',
  'audience:write',
  'course:read',
  'course:member:read',
  'course:member:write',
  'course:student:write',
  'course:certificate:read',
  'cohort:read',
  'cohort:write',
  'webhook:subscription:read',
  'webhook:subscription:write'
] as const satisfies readonly (TOrganizationApiKeyScope | typeof OFFLINE_ACCESS_SCOPE)[];

export type TZapierTrigger = {
  key: string;
  eventType: TWebhookEventType;
  noun: string;
  label: string;
  description: string;
};

export const ZAPIER_TRIGGERS = [
  {
    key: 'new_course_enrollment',
    eventType: 'course.member.added',
    noun: 'Enrollment',
    label: 'New Course Enrollment',
    description: 'Triggers when a student is added to a course, however they joined.'
  },
  {
    key: 'course_member_removed',
    eventType: 'course.member.removed',
    noun: 'Enrollment',
    label: 'Student Removed From Course',
    description: 'Triggers when a student is removed from a course.'
  },
  {
    key: 'course_completed',
    eventType: 'course.completed',
    noun: 'Completion',
    label: 'Course Completed',
    description: 'Triggers when a student completes every required lesson in a course.'
  },
  {
    key: 'new_certificate',
    eventType: 'course.certificate.issued',
    noun: 'Certificate',
    label: 'New Certificate',
    description: 'Triggers when a certificate is issued to a student.'
  },
  {
    key: 'new_submission',
    eventType: 'course.submission.created',
    noun: 'Submission',
    label: 'New Exercise Submission',
    description: 'Triggers when a student submits an exercise.'
  },
  {
    key: 'submission_status_changed',
    eventType: 'course.submission.status_changed',
    noun: 'Submission',
    label: 'Submission Status Changed',
    description: 'Triggers when a submission is graded or its status changes.'
  },
  {
    key: 'lesson_completed',
    eventType: 'lesson.completion.updated',
    noun: 'Lesson Completion',
    label: 'Lesson Completed',
    description: 'Triggers when a student completes a lesson.'
  },
  {
    key: 'course_invite_accepted',
    eventType: 'course.invite.accepted',
    noun: 'Invite',
    label: 'Course Invite Accepted',
    description: 'Triggers when someone accepts a course invite or joins through a course invite link.'
  },
  {
    key: 'new_payment_request',
    eventType: 'course.payment_request.created',
    noun: 'Payment Request',
    label: 'New Payment Request',
    description: 'Triggers when a learner submits a payment request for a course.'
  },
  {
    key: 'new_organization_member',
    eventType: 'organization.member.added',
    noun: 'Member',
    label: 'New Organization Member',
    description: 'Triggers when someone joins the organization as a student, tutor or admin.'
  },
  {
    key: 'compliance_status_changed',
    eventType: 'compliance.record.status_changed',
    noun: 'Compliance Record',
    label: 'Compliance Status Changed',
    description: "Triggers when a learner's compliance status changes, for example to overdue or expired."
  },
  {
    key: 'course_published',
    eventType: 'course.published',
    noun: 'Course',
    label: 'Course Published',
    description: 'Triggers when a course is published.'
  },
  {
    key: 'live_session_scheduled',
    eventType: 'lesson.session.scheduled',
    noun: 'Live Session',
    label: 'Live Session Scheduled',
    description: 'Triggers when a live session is scheduled or rescheduled.'
  },
  {
    key: 'new_cohort_member',
    eventType: 'cohort.member.added',
    noun: 'Cohort Member',
    label: 'New Cohort Member',
    description: 'Triggers when a student is added to a cohort.'
  }
] as const satisfies readonly TZapierTrigger[];
export type TZapierTriggerKey = (typeof ZAPIER_TRIGGERS)[number]['key'];

/**
 * Zap templates published on ClassroomIO's Zapier listing, keyed by the template id in `prd/zapier/zap-templates.md`.
 */
export const ZAPIER_TEMPLATE_IDS = {
  calendly_booking_enroll: '255739375',
  hubspot_list_enroll: '255739411',
  slack_completed_channel: '255739418',
  hubspot_deal_stage_enroll: '255739420',
  drive_certificate_upload: '255739422',
  slack_submission_dm: '255739427',
  salesforce_contact_enroll: '255739428',
  sheets_row_enroll: '255739429',
  mailchimp_enrollment_subscriber: '255739430',
  zoom_enrollment_registrant: '255739432',
  typeform_entry_enroll: '255739434',
  teams_completed_channel: '255739436'
} as const;

/** Opens a published Zap template in Zapier's editor, behind Zapier's sign-up when the visitor has no account. */
export function getZapierTemplateUrl(templateId: string): string {
  return `https://zapier.com/webintent/create-zap?template=${encodeURIComponent(templateId)}`;
}
