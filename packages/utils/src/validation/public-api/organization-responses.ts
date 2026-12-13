import * as z from 'zod';

// Response shape for OpenAPI docs only; handlers don't validate against it.
const ZPublicApiResourceUsage = z.object({
  used: z.number().int().nonnegative(),
  limit: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .describe('Effective limit: the plan limit plus active add-ons and overrides; null when unlimited')
});

export const ZPublicApiOrganizationResponse = z.object({
  id: z.string().uuid(),
  name: z.string(),
  siteName: z.string().nullable().describe('Subdomain of the organization site. Read-only.'),
  avatarUrl: z.string().nullable().describe('Logo URL, null when no logo is set'),
  theme: z.string().nullable().describe('A preset (blue, rose, green, orange or purple) or a custom hex color'),
  planName: z
    .string()
    .nullable()
    .describe('Active plan: BASIC, STARTER, GROWTH, SCALE, EARLY_ADOPTER or ENTERPRISE. Read-only.'),
  studentLockAt: z
    .string()
    .nullable()
    .describe(
      'ISO timestamp from which learners lose access to this academy because the account has more academies than its plan allows; null when learners have access. Admins and tutors are never affected. Read-only.'
    ),
  limits: z
    .object({
      students: ZPublicApiResourceUsage.describe(
        'Learners holding a seat, pooled across the parent organization and its academies'
      ),
      teamMembers: ZPublicApiResourceUsage.describe(
        'Admins and tutors counted once per person across the account, including pending invites'
      ),
      academies: ZPublicApiResourceUsage.describe('Academies in the account, counting the primary'),
      templates: ZPublicApiResourceUsage.describe('Course templates'),
      courses: ZPublicApiResourceUsage.describe('Courses across the account, excluding templates'),
      storageBytes: ZPublicApiResourceUsage.describe(
        'Media library storage in bytes, pooled across the account: uploaded videos and documents. External embeds such as YouTube and student exercise recordings do not count'
      )
    })
    .describe('Current usage against the plan limits. Read-only.')
});

export const ZPublicApiOrganizationCustomizationResponse = z.object({
  dashboard: z.object({
    community: z.boolean(),
    exercise: z.boolean(),
    bannerImage: z.string().nullable().describe('null when no banner image is set'),
    bannerText: z.string()
  }),
  course: z.object({
    newsfeed: z.boolean(),
    grading: z.boolean()
  }),
  apps: z.object({
    comments: z.boolean()
  }),
  auth: z.object({
    backgroundImage: z.string().nullable().describe('null when the login page uses the default background')
  })
});
