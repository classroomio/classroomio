import * as z from 'zod';

export const ZPublicApiAcademyResponse = z.object({
  id: z.string().uuid(),
  name: z.string(),
  siteName: z.string().nullable().describe("Subdomain the organization's academy site is served on"),
  avatarUrl: z.string().nullable().describe('Logo URL, null when no logo is set'),
  studentLockAt: z.string().nullable().describe('When learners are locked out, null when they are not scheduled to be'),
  isPrimary: z.boolean().describe('True for the primary organization that owns the plan; it cannot be deleted')
});

export const ZPublicApiAcademyLimitsResponse = z.object({
  used: z.number().int().nonnegative().describe('Organizations in the account, counting the primary'),
  allowance: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .describe('Organizations the plan allows, counting the primary; null is unlimited'),
  canCreate: z.boolean(),
  requiresUpgrade: z.boolean().describe('True when the plan allows only the primary organization'),
  limitReachedAction: z
    .string()
    .describe('What to offer when the limit is reached, such as upgrading or buying an add-on')
});

export const ZPublicApiAcademyListResponse = z.object({
  academies: z.array(ZPublicApiAcademyResponse),
  limits: ZPublicApiAcademyLimitsResponse
});

export const ZPublicApiDeletedAcademyResponse = z.object({ id: z.string().uuid() });
