import * as schema from '@db/schema';

import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { db, type DbOrTxClient } from '@db/drizzle';

/**
 * Sets `organization.settings.siteBuilder.enabled` without touching any other settings key.
 */
export async function setOrganizationSiteBuilderEnabled(
  orgId: string,
  enabled: boolean,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.organization)
      .set({
        settings: sql`jsonb_set(coalesce(${schema.organization.settings}, '{}'::jsonb), '{siteBuilder}', ${JSON.stringify({ enabled })}::jsonb, true)`
      })
      .where(eq(schema.organization.id, orgId));
  } catch (error) {
    console.error('setOrganizationSiteBuilderEnabled error:', error);
    throw new Error('Failed to update the site builder setting');
  }
}

/**
 * Whether the org has published its site at least once.
 */
export async function isOrganizationSitePublished(orgId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  const [row] = await dbClient
    .select({ id: schema.site.id })
    .from(schema.site)
    .where(and(eq(schema.site.organizationId, orgId), isNotNull(schema.site.publishedAt)))
    .limit(1);

  return row !== undefined;
}
