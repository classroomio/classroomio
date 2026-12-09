import { createDashboardDataExportAudit } from '@cio/db/queries/data-query';
import { DATA_QUERY_SCOPES } from '@cio/utils/constants/data-query';

import { assertPublicApiAllowed } from '@api/services/organization/automation-usage';
import type { DataQueryPrincipal } from './principal';

/**
 * The signed-in admin as a data query principal, with personal columns. Throws 403 `UPGRADE_REQUIRED` unless the
 * organization's plan includes the public API. The service checks the admin role again on every query.
 */
export async function getDashboardDataQueryPrincipal(orgId: string, profileId: string): Promise<DataQueryPrincipal> {
  await assertPublicApiAllowed(orgId);

  return { orgId, actorId: profileId, scopes: [...DATA_QUERY_SCOPES] };
}

/**
 * Records a dashboard export with a hash of the query and the number of rows, never the query text or any row. A
 * failure to record is logged and does not fail the export.
 */
export async function logDashboardDataExport(entry: {
  orgId: string;
  actorId: string;
  queryHash: string;
  rowCount: number;
}): Promise<void> {
  try {
    await createDashboardDataExportAudit({
      organizationId: entry.orgId,
      actorProfileId: entry.actorId,
      queryHash: entry.queryHash,
      rowCount: entry.rowCount
    });
  } catch (error) {
    console.error('logDashboardDataExport: failed to record a data export', error);
  }
}
