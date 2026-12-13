import * as z from 'zod';

import { ZCreateWorkspace } from '../account/workspaces';

export const ZPublicApiCreateAcademy = z.object({
  name: ZCreateWorkspace.shape.name.describe(
    'Academy name: at least 5 characters, not starting or ending with a hyphen'
  ),
  siteName: ZCreateWorkspace.shape.siteName
    .refine((value) => /^[a-z0-9-]{5,63}$/.test(value), {
      message: 'Site name must be 5 to 63 lowercase letters, numbers or hyphens'
    })
    .describe(
      'Subdomain the academy is served on: at least 5 characters, not starting or ending with a hyphen, and not already taken'
    )
});
export type TPublicApiCreateAcademy = z.infer<typeof ZPublicApiCreateAcademy>;

export const ZPublicApiAcademyIdParam = z.object({
  academyId: z.uuid().describe('Academy (organization) id from GET /organization/academies')
});
