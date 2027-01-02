import { and, asc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '../../drizzle';
import * as schema from '../../schema';

export type TKbWelcomePageState = 'created' | 'skipped';

const welcomePageState = sql<TKbWelcomePageState | null>`${schema.organization.settings} -> 'kb' ->> 'welcomePage'`;

/** Whether the organization was already given its welcome page (`created`) or passed over (`skipped`). */
export async function getKbWelcomePageState(organizationId: string): Promise<TKbWelcomePageState | null> {
  try {
    const [row] = await db
      .select({ state: welcomePageState })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .limit(1);

    return row?.state ?? null;
  } catch (error) {
    console.error('getKbWelcomePageState error:', error);
    throw new Error('Failed to read the welcome page state');
  }
}

/**
 * Records the welcome page state in one statement, so only one caller wins. `whenEmpty` also requires the
 * organization to have no workspace pages, counting trashed pages and saved templates. `overrideSkipped` lets a
 * `created` claim replace an earlier `skipped`. Returns whether this call recorded the state.
 */
export async function claimKbWelcomePageState(
  organizationId: string,
  state: TKbWelcomePageState,
  options: { whenEmpty?: boolean; overrideSkipped?: boolean } = {},
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const conditions = [eq(schema.organization.id, organizationId)];

    conditions.push(
      options.overrideSkipped ? sql`${welcomePageState} IS DISTINCT FROM 'created'` : sql`${welcomePageState} IS NULL`
    );

    if (options.whenEmpty) {
      conditions.push(
        sql`NOT EXISTS (SELECT 1 FROM ${schema.kbPage} WHERE ${schema.kbPage.organizationId} = ${organizationId} AND ${schema.kbPage.origin} = 'organization')`
      );
    }

    const rows = await dbClient
      .update(schema.organization)
      .set({
        settings: sql`jsonb_set(coalesce(${schema.organization.settings}, '{}'::jsonb), '{kb}', coalesce(${schema.organization.settings} -> 'kb', '{}'::jsonb) || jsonb_build_object('welcomePage', ${state}::text))`
      })
      .where(and(...conditions))
      .returning({ id: schema.organization.id });

    return rows.length > 0;
  } catch (error) {
    console.error('claimKbWelcomePageState error:', error);
    throw new Error('Failed to record the welcome page state');
  }
}

/** Remembers which page is the welcome page, so it never counts against the plan's page limit. */
export async function setKbWelcomePageId(
  organizationId: string,
  kbPageId: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient
      .update(schema.organization)
      .set({
        settings: sql`jsonb_set(coalesce(${schema.organization.settings}, '{}'::jsonb), '{kb}', coalesce(${schema.organization.settings} -> 'kb', '{}'::jsonb) || jsonb_build_object('welcomePageId', ${kbPageId}::text))`
      })
      .where(eq(schema.organization.id, organizationId));
  } catch (error) {
    console.error('setKbWelcomePageId error:', error);
    throw new Error('Failed to record the welcome page');
  }
}

const welcomePageId = sql<string | null>`${schema.organization.settings} -> 'kb' ->> 'welcomePageId'`;

/** A page of organizations whose welcome page is still in the Knowledge Base, ordered by organization id. */
export async function listKbWelcomePages(
  afterOrganizationId: string | null,
  limit: number
): Promise<Array<{ organizationId: string; kbPageId: string }>> {
  try {
    const conditions = [isNull(schema.kbPage.deletedAt)];
    if (afterOrganizationId) conditions.push(gt(schema.organization.id, afterOrganizationId));

    return await db
      .select({ organizationId: schema.organization.id, kbPageId: schema.kbPage.id })
      .from(schema.organization)
      .innerJoin(
        schema.kbPage,
        and(eq(sql`${schema.kbPage.id}::text`, welcomePageId), eq(schema.kbPage.organizationId, schema.organization.id))
      )
      .where(and(...conditions))
      .orderBy(asc(schema.organization.id))
      .limit(limit);
  } catch (error) {
    console.error('listKbWelcomePages error:', error);
    throw new Error('Failed to list welcome pages');
  }
}

/** The organization's longest-standing active admin, usually the person who created it. */
export async function getFirstActiveOrganizationAdminId(organizationId: string): Promise<string | null> {
  try {
    const [row] = await db
      .select({ profileId: schema.organizationmember.profileId })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.roleId, ROLE.ADMIN),
          eq(schema.organizationmember.status, 'ACTIVE'),
          isNotNull(schema.organizationmember.profileId)
        )
      )
      .orderBy(asc(schema.organizationmember.id))
      .limit(1);

    return row?.profileId ?? null;
  } catch (error) {
    console.error('getFirstActiveOrganizationAdminId error:', error);
    throw new Error('Failed to find the organization admin');
  }
}
