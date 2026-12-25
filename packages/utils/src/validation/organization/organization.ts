import * as z from 'zod';
import { EMAIL_LOCALES, STUDENT_EMAIL_IDS } from '../../email';

import { ROLE, blockedSubdomain } from '@cio/utils/constants';
import { ZCourseFormat, ZCourseType } from '../course/course-type';
import { containsDisallowedHrefs } from '../shared';
import { ZLandingPageAppearance } from './landing-page';
import { ZStudentHomeDestination } from './student-home';
import { ZHeroVideo } from '../media/hero-video';

/** The org landing page's hero video, `landingpage.hero.video`, when one is set. */
export function getLandingHeroVideo(landingpage: unknown): unknown {
  if (!landingpage || typeof landingpage !== 'object') return undefined;

  const hero = (landingpage as { hero?: unknown }).hero;
  if (!hero || typeof hero !== 'object') return undefined;

  return (hero as { video?: unknown }).video;
}

function isValidLandingHeroVideo(landingpage: unknown): boolean {
  const video = getLandingHeroVideo(landingpage);

  return video == null || ZHeroVideo.safeParse(video).success;
}

export const ZGetOrganizations = z.object({
  siteName: z.string().min(1).optional(),
  customDomain: z.string().min(1).optional(),
  /**
   * Accepts a real boolean (server-side direct calls) or the URL-encoded `'true'`/`'false'`
   * string Hono RPC produces when serializing query params.
   */
  isCustomDomainVerified: z
    .union([z.boolean(), z.literal('true').transform(() => true), z.literal('false').transform(() => false)])
    .optional()
});

export type TGetOrganizations = z.infer<typeof ZGetOrganizations>;

export const ZOrganizationCoursePricing = z.enum(['free', 'paid']);
export type TOrganizationCoursePricing = z.infer<typeof ZOrganizationCoursePricing>;

export const ZGetCoursesBySiteName = z.object({
  siteName: z.string().min(1),
  tags: z.string().optional(),
  types: z.string().optional(),
  search: z.string().trim().optional(),
  pricing: ZOrganizationCoursePricing.optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export type TGetCoursesBySiteName = z.infer<typeof ZGetCoursesBySiteName>;

export const ZOrganizationCourseSort = z.enum([
  'date_created',
  'last_updated_at',
  'published',
  'lessons',
  'name',
  'price'
]);
export type TOrganizationCourseSort = z.infer<typeof ZOrganizationCourseSort>;

export const ZGetLandingHeroVideoBySiteName = z.object({
  siteName: z.string().min(1)
});

export const ZGetLearningPathsBySiteName = z.object({
  siteName: z.string().min(1),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

export type TGetLearningPathsBySiteName = z.infer<typeof ZGetLearningPathsBySiteName>;

export const ZGetRecommendedLearningPaths = z.object({
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

export type TGetRecommendedLearningPaths = z.infer<typeof ZGetRecommendedLearningPaths>;

export const ZGetOrganizationCoursesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  tags: z.string().max(2000).optional(),
  type: ZCourseType.optional(),
  format: ZCourseFormat.optional(),
  status: z.enum(['published', 'unpublished', 'private']).optional(),
  pricing: ZOrganizationCoursePricing.optional(),
  sort: ZOrganizationCourseSort.optional(),
  order: z.enum(['asc', 'desc']).optional()
});

export type TGetOrganizationCoursesQuery = z.infer<typeof ZGetOrganizationCoursesQuery>;

export const ZEnrolledCoursesQuery = z.object({
  /**
   * When true, only courses taken on their own: a live non-path grant and not `enrollOnlyInLearningPath`.
   *
   * Parsed explicitly because `z.coerce.boolean()` turns the string `"false"`
   * into `true`, which would make `?nonPathOnly=false` silently behave as `true`.
   */
  nonPathOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true')
});

export type TEnrolledCoursesQuery = z.infer<typeof ZEnrolledCoursesQuery>;

export const ZCourseReorder = z.object({
  courses: z
    .array(
      z.object({
        id: z.string().uuid(),
        order: z.number().int().min(0)
      })
    )
    .min(1)
    .max(4)
    .superRefine((courses, ctx) => {
      const uniqueIds = new Set(courses.map((course) => course.id));
      if (uniqueIds.size !== courses.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['courses'],
          message: 'Course ids must be unique'
        });
      }

      const expectedOrders = Array.from({ length: courses.length }, (_, index) => index);
      const actualOrders = courses.map((course) => course.order).sort((a, b) => a - b);
      if (actualOrders.some((order, index) => order !== expectedOrders[index])) {
        ctx.addIssue({
          code: 'custom',
          path: ['courses'],
          message: 'Orders must form a contiguous sequence starting at 0'
        });
      }
    })
});
export type TCourseReorder = z.infer<typeof ZCourseReorder>;

export const ZGetOrgSetup = z.object({
  siteName: z.string().min(1)
});

export type TGetOrgSetup = z.infer<typeof ZGetOrgSetup>;

export const ZCreateOrgPlan = z.object({
  orgId: z.uuid(),
  planName: z.enum(['EARLY_ADOPTER', 'ENTERPRISE', 'BASIC', 'STARTER', 'GROWTH', 'SCALE']),
  subscriptionId: z.string().min(1),
  triggeredBy: z.number().int().positive(),
  payload: z.record(z.string(), z.unknown())
});

export type TCreateOrgPlan = z.infer<typeof ZCreateOrgPlan>;

export const ZSyncOrgAddon = z.object({
  orgId: z.uuid(),
  subscriptionId: z.string().min(1),
  productId: z.string().min(1),
  seats: z.number().int().positive().nullable(),
  status: z.string().min(1),
  currentPeriodEnd: z.string().nullable(),
  payload: z.record(z.string(), z.unknown())
});

export type TSyncOrgAddon = z.infer<typeof ZSyncOrgAddon>;

export const ZUpdateOrgPlan = z.object({
  subscriptionId: z.string().min(1),
  payload: z.record(z.string(), z.unknown())
});

export type TUpdateOrgPlan = z.infer<typeof ZUpdateOrgPlan>;

export const ZCancelOrgPlan = z.object({
  subscriptionId: z.string().min(1),
  payload: z.record(z.string(), z.unknown())
});

export type TCancelOrgPlan = z.infer<typeof ZCancelOrgPlan>;

export const ZMarkOrgPlanPastDue = z.object({
  subscriptionId: z.string().min(1),
  payload: z.record(z.string(), z.unknown())
});

export type TMarkOrgPlanPastDue = z.infer<typeof ZMarkOrgPlanPastDue>;

export const ZEarlyAdopterSubscriptionEvent = z.object({
  event: z.enum(['activated', 'updated', 'revoked']),
  subscriptionId: z.string().min(1),
  customerId: z.string().min(1).nullish(),
  customerEmail: z.email(),
  checkoutId: z.string().min(1).nullish(),
  payload: z.record(z.string(), z.unknown())
});

export type TEarlyAdopterSubscriptionEvent = z.infer<typeof ZEarlyAdopterSubscriptionEvent>;

export const ZClaimEarlyAdopterPlan = z.object({
  token: z.string().trim().min(20).max(200)
});

export type TClaimEarlyAdopterPlan = z.infer<typeof ZClaimEarlyAdopterPlan>;

export const ZSiteName = z
  .string()
  .min(5)
  .refine((val) => !/^[-]|[-]$/.test(val), {
    message: 'Site name cannot start or end with a hyphen'
  })
  .refine((val) => !blockedSubdomain.includes(val), {
    message: 'Sitename already exists.'
  });

export const ZCreateOrganization = z.object({
  name: z
    .string()
    .min(5)
    .refine((val) => !/^[-]|[-]$/.test(val), {
      message: 'Organization name cannot start or end with a hyphen'
    }),
  siteName: ZSiteName
});

export type TCreateOrganization = z.infer<typeof ZCreateOrganization>;

export const ZUpdateOrganization = z.object({
  name: z
    .string()
    .min(5)
    .refine((val) => !/^[-]|[-]$/.test(val), {
      message: 'Organization name cannot start or end with a hyphen'
    })
    .optional(),
  avatarUrl: z.url().optional(),
  favicon: z.union([z.url(), z.null()]).optional(),
  theme: z.string().optional(),
  landingpage: z
    .record(z.string(), z.unknown())
    .optional()
    .refine((val) => !val || !containsDisallowedHrefs(val), {
      message: 'URLs with javascript:, data:, or vbscript: schemes are not allowed'
    })
    .refine(
      (val) => {
        if (!val || typeof val !== 'object' || !('appearance' in val)) return true;
        if (val.appearance === undefined || val.appearance === null) return true;
        return ZLandingPageAppearance.safeParse(val.appearance).success;
      },
      {
        message: 'Invalid landing page appearance'
      }
    )
    .refine((val) => isValidLandingHeroVideo(val), {
      message: 'The hero video is not a valid video',
      path: ['hero', 'video']
    }),
  siteName: ZSiteName.optional(),
  customization: z.record(z.string(), z.unknown()).optional(),
  disableSignup: z.boolean().optional(),
  disableSignupMessage: z.string().optional(),
  disableEmailPassword: z.boolean().optional(),
  disableGoogleAuth: z.boolean().optional(),
  studentHome: ZStudentHomeDestination.nullable().optional(),
  /** Nested settings (stored in organization.settings JSONB). signup.inviteOnly = true means invite-only signup. */
  settings: z
    .object({
      signup: z
        .object({
          inviteOnly: z.boolean().optional()
        })
        .optional(),
      internalEnrollmentOnly: z.boolean().optional(),
      language: z
        .object({
          locale: z.enum(['en', 'hi', 'fr', 'pt', 'de', 'vi', 'ru', 'es', 'pl', 'da', 'tr', 'it', 'ja']).optional(),
          enforced: z.boolean().optional()
        })
        .optional(),
      emailNotifications: z
        .object({
          newStudent: z.boolean().optional(),
          newSubmission: z.boolean().optional(),
          gradingResult: z.boolean().optional(),
          newsfeed: z.boolean().optional(),
          quizAssigned: z.boolean().optional(),
          cohortReminder: z.boolean().optional(),
          session: z.boolean().optional(),
          enrollmentWelcome: z.boolean().optional(),
          courseCompletion: z.boolean().optional()
        })
        .optional()
    })
    .optional()
});

export type TUpdateOrganization = z.infer<typeof ZUpdateOrganization>;

export const ZStudentEmailTemplateParams = z.object({
  emailId: z.enum(STUDENT_EMAIL_IDS),
  locale: z.enum(EMAIL_LOCALES)
});

export const ZUpsertStudentEmailTemplate = z.object({
  content: z.string().min(1).max(50_000),
  subject: z.string().min(1).max(200).nullable().optional()
});

export const ZStudentEmailTestRecipients = z.array(z.string().trim().email()).min(1).max(5);

export const ZTestStudentEmailTemplate = z.object({
  content: z.string().min(1).max(50_000),
  subject: z.string().min(1).max(200),
  recipientEmails: ZStudentEmailTestRecipients
});

export const ZInviteTeamMembers = z.object({
  emails: z.array(z.string().email()).min(1).max(50),
  roleId: z.number().int().positive(),
  confirmedStudentEmails: z.array(z.string().email()).max(50).default([])
});

export type TInviteTeamMembers = z.infer<typeof ZInviteTeamMembers>;

export const ZRemoveTeamMember = z.object({
  memberId: z.coerce.number().int().positive()
});

export type TRemoveTeamMember = z.infer<typeof ZRemoveTeamMember>;

export const ZUpdateTeamMemberRole = z.object({
  roleId: z.union([z.literal(ROLE.ADMIN), z.literal(ROLE.TUTOR)])
});

export type TUpdateTeamMemberRole = z.infer<typeof ZUpdateTeamMemberRole>;

export const ZCreateLinkInvite = z.object({
  roleId: z.number().int().positive()
});

export type TCreateLinkInvite = z.infer<typeof ZCreateLinkInvite>;

export const ZGetLinkInvite = z.object({
  roleId: z.coerce.number().int().positive()
});

export const ZToggleLinkInvite = z.object({
  roleId: z.number().int().positive(),
  isRevoked: z.boolean()
});

export type TToggleLinkInvite = z.infer<typeof ZToggleLinkInvite>;

export const ZGetUserAnalytics = z.object({
  userId: z.uuid()
});

export type TGetUserAnalytics = z.infer<typeof ZGetUserAnalytics>;
