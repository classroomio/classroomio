import * as z from 'zod';

/** A resource's shareable join link, as the cohort and learning path invite-link endpoints return it. */
export const ZPublicApiInviteLinkResponse = z.object({
  id: z.string().uuid(),
  token: z.string(),
  inviteLink: z.string().describe('Full join URL to share with students'),
  isRevoked: z.boolean(),
  joinCount: z.number(),
  lastUsedAt: z.string().nullable()
});
