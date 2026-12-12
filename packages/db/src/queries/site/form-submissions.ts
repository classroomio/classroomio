import * as schema from '@db/schema';

import type { TNewSiteFormSubmission, TSiteFormSubmission } from '@db/types';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { db, type DbOrTxClient, type TxClient } from '@db/drizzle';

export type TListSiteFormSubmissionsOptions = {
  pageId?: string;
  blockId?: string;
  limit: number;
  offset: number;
};

export async function insertFormSubmission(
  input: Pick<TNewSiteFormSubmission, 'siteId' | 'pageId' | 'blockId' | 'fields' | 'contactId'>,
  dbClient: DbOrTxClient = db
): Promise<TSiteFormSubmission> {
  const [submission] = await dbClient.insert(schema.siteFormSubmission).values(input).returning();

  return submission;
}

export async function listFormSubmissions(
  siteId: string,
  options: TListSiteFormSubmissionsOptions,
  dbClient: DbOrTxClient = db
): Promise<{ items: TSiteFormSubmission[]; total: number }> {
  const conditions = [eq(schema.siteFormSubmission.siteId, siteId)];

  if (options.pageId) conditions.push(eq(schema.siteFormSubmission.pageId, options.pageId));
  if (options.blockId) conditions.push(eq(schema.siteFormSubmission.blockId, options.blockId));

  const where = and(...conditions);

  const [items, [totalRow]] = await Promise.all([
    dbClient
      .select()
      .from(schema.siteFormSubmission)
      .where(where)
      .orderBy(desc(schema.siteFormSubmission.createdAt))
      .limit(options.limit)
      .offset(options.offset),
    dbClient.select({ total: count() }).from(schema.siteFormSubmission).where(where)
  ]);

  return { items, total: totalRow?.total ?? 0 };
}

export type TNewSiteFormContact = { email: string; name: string | null; phone: string | null; message: string | null };

async function runCreateContactIfMissing(orgId: string, contact: TNewSiteFormContact, tx: DbOrTxClient) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`organization_contacts:${orgId}:${contact.email}`}))`);

  const [existing] = await tx
    .select({ id: schema.organizationContacts.id })
    .from(schema.organizationContacts)
    .where(
      and(
        eq(schema.organizationContacts.organizationId, orgId),
        sql`lower(${schema.organizationContacts.email}) = lower(${contact.email})`
      )
    )
    .limit(1);

  if (existing) return { id: existing.id, created: false };

  const [created] = await tx
    .insert(schema.organizationContacts)
    .values({ ...contact, organizationId: orgId })
    .returning({ id: schema.organizationContacts.id });

  return { id: created.id, created: true };
}

/**
 * Adds the sender to the org's contacts when no contact with that email exists. An existing contact is never modified.
 * Concurrent submissions with the same email create a single contact.
 */
export async function createOrganizationContactIfMissing(
  orgId: string,
  contact: TNewSiteFormContact,
  dbClient?: DbOrTxClient
): Promise<{ id: number; created: boolean }> {
  if (dbClient) return runCreateContactIfMissing(orgId, contact, dbClient);

  return db.transaction((tx: TxClient) => runCreateContactIfMissing(orgId, contact, tx));
}
