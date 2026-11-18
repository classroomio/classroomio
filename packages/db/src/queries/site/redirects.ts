import * as schema from '@db/schema';

import type { TSiteRedirect } from '@db/types';
import { asc, eq } from 'drizzle-orm';
import { db, type DbOrTxClient, type TxClient } from '@db/drizzle';

export type TSiteRedirectInput = { fromPath: string; toPath: string; permanent: boolean };

export async function listSiteRedirects(siteId: string, dbClient: DbOrTxClient = db): Promise<TSiteRedirect[]> {
  return dbClient
    .select()
    .from(schema.siteRedirect)
    .where(eq(schema.siteRedirect.siteId, siteId))
    .orderBy(asc(schema.siteRedirect.fromPath));
}

async function runReplaceSiteRedirects(siteId: string, redirects: TSiteRedirectInput[], tx: DbOrTxClient) {
  await tx.delete(schema.siteRedirect).where(eq(schema.siteRedirect.siteId, siteId));

  if (redirects.length === 0) return [];

  return tx
    .insert(schema.siteRedirect)
    .values(redirects.map((redirect) => ({ ...redirect, siteId })))
    .returning();
}

/**
 * Replaces every redirect of the site with `redirects`.
 */
export async function replaceSiteRedirects(
  siteId: string,
  redirects: TSiteRedirectInput[],
  dbClient?: DbOrTxClient
): Promise<TSiteRedirect[]> {
  if (dbClient) return runReplaceSiteRedirects(siteId, redirects, dbClient);

  return db.transaction((tx: TxClient) => runReplaceSiteRedirects(siteId, redirects, tx));
}
