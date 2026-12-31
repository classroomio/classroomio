import * as z from 'zod';

import { ZCreateAccountOrganization } from '../account/organizations';

export const ZPublicApiCreateAcademy = z.object({
  name: ZCreateAccountOrganization.shape.name.describe(
    'Organization name: at least 5 characters, not starting or ending with a hyphen'
  ),
  siteName: ZCreateAccountOrganization.shape.siteName
    .refine((value) => /^[a-z0-9-]{5,63}$/.test(value), {
      message: 'Site name must be 5 to 63 lowercase letters, numbers or hyphens'
    })
    .describe(
      "Subdomain the organization's academy site is served on: at least 5 characters, not starting or ending with a hyphen, and not already taken"
    )
});
export type TPublicApiCreateAcademy = z.infer<typeof ZPublicApiCreateAcademy>;

export const ZPublicApiAcademyIdParam = z.object({
  academyId: z.uuid().describe('Organization id from GET /organization/academies')
});
