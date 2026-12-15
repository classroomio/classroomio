import * as schema from '@db/schema';

import { db } from '@db/drizzle';
import type { TNewDashboardDataExportAudit } from '@db/types';

/** Records a data export run from the dashboard: who, which organization, a hash of the query and the row count. */
export async function createDashboardDataExportAudit(data: TNewDashboardDataExportAudit) {
  try {
    const [row] = await db.insert(schema.dashboardDataExportAudit).values(data).returning();

    if (!row) {
      throw new Error('Failed to record the data export');
    }

    return row;
  } catch (error) {
    console.error('createDashboardDataExportAudit error:', error);
    throw new Error('Failed to record the data export');
  }
}
