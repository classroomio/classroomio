import type { TOrganizationApiKey } from '@cio/db/types';

import { recordAutomationChange } from '@api/services/organization/automation-change';

export const DATA_EXPORT_ACTION = 'export_data';

/**
 * Records an export in `automation_change_log` with a hash of the query and the number of rows, never the query text
 * or any row. A failure to record is logged and does not fail the export.
 */
export async function logDataExport(entry: {
  automationKey: TOrganizationApiKey;
  oauthClientId?: string | null;
  clientName: string | null;
  method: string;
  route: string;
  queryHash: string;
  rowCount: number;
}): Promise<void> {
  try {
    await recordAutomationChange({
      automationKey: entry.automationKey,
      oauthClientId: entry.oauthClientId ?? null,
      clientName: entry.clientName,
      actorProfileId: entry.automationKey.createdByProfileId ?? null,
      method: entry.method,
      route: entry.route,
      action: DATA_EXPORT_ACTION,
      resourceIds: { queryHash: entry.queryHash, rowCount: String(entry.rowCount) },
      statusCode: 200
    });
  } catch (error) {
    console.error('logDataExport: failed to record a data export', error);
  }
}
