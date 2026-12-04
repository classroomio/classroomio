import * as z from 'zod';

// Response shape for OpenAPI docs only; handlers don't validate against it.
const ZPublicApiResourceUsage = z.object({
  used: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative().nullable().describe('Plan limit; null when unlimited')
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
  limits: z
    .object({
      students: ZPublicApiResourceUsage.describe('Students holding a seat'),
      teamMembers: ZPublicApiResourceUsage.describe('Admins and tutors, including pending invites'),
      academies: ZPublicApiResourceUsage.describe('Academies in the account, counting the primary'),
      templates: ZPublicApiResourceUsage.describe('Course templates'),
      storageBytes: ZPublicApiResourceUsage.describe(
        'Media library storage in bytes: uploaded videos and documents. External embeds such as YouTube do not count'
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
