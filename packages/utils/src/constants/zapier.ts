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
  'course:write',
  'course:member:read',
  'course:member:write',
  'course:student:write',
  'course:certificate:read',
  'cohort:read',
  'cohort:write',
  'media:write',
  'webhook:subscription:read',
  'webhook:subscription:write'
] as const satisfies readonly (TOrganizationApiKeyScope | typeof OFFLINE_ACCESS_SCOPE)[];

type TZapierRouteMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/**
 * Every public API route the ClassroomIO Zapier app calls, relative to `/public-api/v1`. The app can only build
 * request URLs from these entries, and the API refuses a Zapier connection on any other route, whatever its scopes.
 */
export const ZAPIER_PUBLIC_API_ROUTES = {
  getIdentity: { method: 'GET', path: '/me' },
  findStudents: { method: 'GET', path: '/audience' },
  addStudent: { method: 'POST', path: '/audience' },
  updateStudent: { method: 'PUT', path: '/audience/:memberId' },
  removeStudent: { method: 'DELETE', path: '/audience/:memberId' },
  listCourses: { method: 'GET', path: '/courses' },
  enrollStudent: { method: 'POST', path: '/courses/:courseId/enrollments' },
  findCourseMembers: { method: 'GET', path: '/courses/:courseId/members' },
  removeCourseMember: { method: 'DELETE', path: '/courses/:courseId/members/:memberId' },
  resetCourseProgress: { method: 'POST', path: '/courses/:courseId/members/:memberId/reset-progress' },
  setLessonCompletion: { method: 'PUT', path: '/courses/:courseId/members/:memberId/lessons/:lessonId/completion' },
  listCourseInvites: { method: 'GET', path: '/courses/:courseId/invites' },
  sendCourseInvite: { method: 'POST', path: '/courses/:courseId/invites' },
  revokeCourseInvite: { method: 'POST', path: '/courses/:courseId/invites/:inviteId/revoke' },
  downloadCertificate: { method: 'GET', path: '/courses/:courseId/certificates/:memberId/download' },
  listSections: { method: 'GET', path: '/courses/:courseId/sections' },
  listLessons: { method: 'GET', path: '/courses/:courseId/lessons' },
  createLesson: { method: 'POST', path: '/courses/:courseId/lessons' },
  updateLesson: { method: 'PUT', path: '/courses/:courseId/lessons/:lessonId' },
  addLessonBlock: { method: 'POST', path: '/courses/:courseId/lessons/:lessonId/blocks' },
  listCohorts: { method: 'GET', path: '/cohorts' },
  addCohortMembers: { method: 'POST', path: '/cohorts/:cohortId/members' },
  postCohortAnnouncement: { method: 'POST', path: '/cohorts/:cohortId/newsfeed' },
  reserveVideoUpload: { method: 'POST', path: '/assets' },
  completeVideoUpload: { method: 'POST', path: '/assets/:assetId/complete' },
  importVideo: { method: 'POST', path: '/assets/import' },
  listWebhookSamples: { method: 'GET', path: '/webhooks/samples' },
  subscribeWebhook: { method: 'POST', path: '/webhooks/subscriptions' },
  unsubscribeWebhook: { method: 'DELETE', path: '/webhooks/subscriptions/:subscriptionId' }
} as const satisfies Record<string, { method: TZapierRouteMethod; path: string }>;

export type TZapierPublicApiRouteKey = keyof typeof ZAPIER_PUBLIC_API_ROUTES;

type TRouteParamNames<TPath extends string> = TPath extends `${string}:${infer Param}/${infer Rest}`
  ? Param | TRouteParamNames<`/${Rest}`>
  : TPath extends `${string}:${infer Param}`
    ? Param
    : never;

export type TZapierRouteParamNames<TKey extends TZapierPublicApiRouteKey> = TRouteParamNames<
  (typeof ZAPIER_PUBLIC_API_ROUTES)[TKey]['path']
>;

export type TZapierRouteParams<TKey extends TZapierPublicApiRouteKey> = Record<TZapierRouteParamNames<TKey>, string>;

/**
 * The route's path with each `:param` replaced by its URL-encoded value. Throws when a value is empty.
 */
export function buildZapierRoutePath<TKey extends TZapierPublicApiRouteKey>(
  key: TKey,
  params: TZapierRouteParams<TKey>
): string {
  const values = params as Record<string, string>;

  return ZAPIER_PUBLIC_API_ROUTES[key].path.replace(/:([A-Za-z]+)/g, (_match, name: string) => {
    const value = values[name];

    if (!value) {
      throw new Error(`Missing ${name} for the ${key} route`);
    }

    return encodeURIComponent(value);
  });
}

const ZAPIER_PUBLIC_API_PATH_PREFIX = /^\/public-api\/v1(?=\/)/;

const ZAPIER_ROUTE_MATCHERS = Object.values(ZAPIER_PUBLIC_API_ROUTES).map((route) => {
  const pathPattern = route.path.replace(/:[A-Za-z]+/g, '[^/]+');
  const regex = new RegExp(`^${pathPattern}/?$`);

  return { method: route.method as string, regex };
});

/**
 * Whether the ClassroomIO Zapier app calls this route. `path` may include the `/public-api/v1` prefix; HEAD counts as GET.
 */
export function isZapierPublicApiRoute(method: string, path: string): boolean {
  const normalizedMethod = method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase();
  const relativePath = path.replace(ZAPIER_PUBLIC_API_PATH_PREFIX, '');

  return ZAPIER_ROUTE_MATCHERS.some(
    (matcher) => matcher.method === normalizedMethod && matcher.regex.test(relativePath)
  );
}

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
    description: "Triggers when a learner's compliance status changes, for example to in grace period or non-compliant."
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
 * ClassroomIO's Zap templates on Zapier, keyed by the recipe id in `prd/zapier/zap-templates.md`. Zapier's Workflow
 * Element leaves out any that are still drafts.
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
  teams_completed_channel: '255739436',
  calcom_booking_enroll: '255740879',
  calcom_cancel_remove: '255740895',
  calcom_meeting_invite: '255740896',
  calendly_noshow_enroll: '255740897',
  calendly_form_student: '255740898',
  calendly_cancel_remove: '255740899',
  circle_member_enroll: '255740900',
  circle_certificate_space: '255740901',
  circle_completed_tag: '255740902',
  circle_cohort_group: '255740903',
  circle_removed_student: '255740904',
  confluence_policy_lesson: '255740905',
  confluence_cert_log: '255740907',
  customerio_completed_event: '255740908',
  customerio_enrollment_person: '255740909',
  customerio_certificate_event: '255740910',
  customerio_compliance_event: '255740911',
  customerio_lesson_event: '255740912',
  meet_session_meeting: '255740913',
  gcal_enrollment_attendee: '255740914',
  meet_completed_meeting: '255740915',
  gcal_event_invite: '255740917',
  gcal_event_ended_invite: '255740918',
  sheets_completed_row: '255740922',
  sheets_certificate_row: '255740923',
  sheets_compliance_row: '255740924',
  sheets_payment_row: '255740925',
  sheets_row_cohort: '255740926',
  hubspot_form_enroll: '255740927',
  hubspot_completed_contact: '255740928',
  hubspot_certificate_list: '255740929',
  intercom_completed_message: '255740930',
  intercom_completed_tag: '255740931',
  intercom_lesson_event: '255740932',
  intercom_user_enroll: '255740933',
  intercom_tag_enroll: '255740934',
  jotform_submission_enroll: '255740935',
  jotform_completed_form: '255740936',
  jotform_submission_student: '255740937',
  mailchimp_completed_tag: '255740938',
  mailchimp_removed_untag: '255740940',
  mailchimp_subscriber_student: '255740944',
  mailchimp_tag_enroll: '255740946',
  teams_submission_chat: '255740947',
  teams_compliance_channel: '255740950',
  teams_session_channel: '255740951',
  teams_member_enroll: '255740952',
  notion_completed_item: '255740954',
  mixpanel_completed_event: '255740955',
  mixpanel_enrollment_event: '255740956',
  mixpanel_lesson_event: '255740957',
  mixpanel_certificate_profile: '255740958',
  notion_course_page: '255740960',
  notion_item_enroll: '255740963',
  salesforce_certificate_record: '255740964',
  salesforce_completed_contact: '255740967',
  salesforce_payment_lead: '255740968',
  salesforce_opportunity_enroll: '255740969',
  slack_payment_channel: '255741015',
  slack_lesson_dm: '255741016',
  slack_compliance_channel: '255741017',
  slack_certificate_channel: '255741018',
  slack_member_enroll: '255741019',
  typeform_entry_cohort: '255741020',
  typeform_entry_student: '255741021',
  zendesk_tag_enroll: '255741022',
  zendesk_compliance_ticket: '255741024',
  drive_meet_recording_upload: '255741025',
  zendesk_payment_ticket: '255741026',
  zendesk_completed_user: '255741027',
  zendesk_user_enroll: '255741029',
  zoom_session_meeting: '255741030',
  zoom_registrant_enroll: '255741037',
  zoom_joiner_lesson: '255741038',
  zoom_recording_upload: '255741039'
} as const;

/** Opens a published Zap template in Zapier's editor, behind Zapier's sign-up when the visitor has no account. */
export function getZapierTemplateUrl(templateId: string): string {
  return `https://zapier.com/webintent/create-zap?template=${encodeURIComponent(templateId)}`;
}
