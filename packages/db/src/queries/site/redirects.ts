import * as schema from '@db/schema';

import type { TSiteRedirect } from '@db/types';
import { and, asc, eq } from 'drizzle-orm';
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

/**
 * Points `fromPath` at `toPath`, replacing any redirect already on `fromPath`.
 */
export async function upsertSiteRedirect(
  siteId: string,
  redirect: TSiteRedirectInput,
  dbClient: DbOrTxClient = db
): Promise<TSiteRedirect> {
  const [row] = await dbClient
    .insert(schema.siteRedirect)
    .values({ ...redirect, siteId })
    .onConflictDoUpdate({
      target: [schema.siteRedirect.siteId, schema.siteRedirect.fromPath],
      set: { toPath: redirect.toPath, permanent: redirect.permanent }
    })
    .returning();

  return row;
}

export async function deleteSiteRedirectByFromPath(
  siteId: string,
  fromPath: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient
    .delete(schema.siteRedirect)
    .where(and(eq(schema.siteRedirect.siteId, siteId), eq(schema.siteRedirect.fromPath, fromPath)));
}

/**
 * Retargets every redirect that points at `oldToPath`, so a page rename never leaves a redirect chain.
 */
export async function repointSiteRedirects(
  siteId: string,
  oldToPath: string,
  newToPath: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient
    .update(schema.siteRedirect)
    .set({ toPath: newToPath })
    .where(and(eq(schema.siteRedirect.siteId, siteId), eq(schema.siteRedirect.toPath, oldToPath)));
}
