import { runSitePublishChecks } from '@api/services/site/checks';
import { assertOrgAdmin } from '@api/services/v1/shared';

import { requirePublicApiSite } from './pages';

/**
 * The dashboard's pre-publish checks over every page's working copy and the chrome. `errors` block a publish.
 */
export async function getPublicApiSiteChecksService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);

  return runSitePublishChecks(orgId);
}
