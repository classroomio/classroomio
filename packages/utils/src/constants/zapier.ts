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

const ZAPIER_ROUTE_MATCHERS = Object.values(ZAPIER_PUBLIC_API_ROUTES).map((route) => ({
  method: route.method as string,
  regex: new RegExp(`^${route.path.replace(/:[A-Za-z]+/g, '[^/]+')}/?$`)
}));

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
