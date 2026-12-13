import * as z from 'zod';

import { ZCreateWorkspace } from '../account/workspaces';

export const ZPublicApiCreateAcademy = z.object({
  name: ZCreateWorkspace.shape.name.describe(
    'Academy name: at least 5 characters, not starting or ending with a hyphen'
  ),
  siteName: ZCreateWorkspace.shape.siteName.describe(
    'Subdomain the academy is served on: at least 5 characters, not starting or ending with a hyphen, and not already taken'
  )
});
export type TPublicApiCreateAcademy = z.infer<typeof ZPublicApiCreateAcademy>;

export const ZPublicApiAcademyIdParam = z.object({
  academyId: z.uuid().describe('Academy (organization) id from GET /organization/academies')
});
