import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';

export type KbPageFeedbackSummary = {
  helpful: number;
  notHelpful: number;
};

/** Records a reader's answer, replacing their earlier one on the same page. */
export async function upsertKbPageFeedback(kbPageId: string, visitorKey: string, helpful: boolean): Promise<void> {
  try {
    const now = new Date().toISOString();

    await db
      .insert(schema.kbPageFeedback)
      .values({ kbPageId, visitorKey, helpful })
      .onConflictDoUpdate({
        target: [schema.kbPageFeedback.kbPageId, schema.kbPageFeedback.visitorKey],
        set: { helpful, updatedAt: now }
      });
  } catch (error) {
    console.error('upsertKbPageFeedback error:', error);
    throw new Error('Failed to record page feedback');
  }
}

export async function getKbPageFeedbackSummary(kbPageId: string): Promise<KbPageFeedbackSummary> {
  try {
    const [row] = await db
      .select({
        helpful: sql<number>`count(*) filter (where ${schema.kbPageFeedback.helpful})::int`,
        notHelpful: sql<number>`count(*) filter (where not ${schema.kbPageFeedback.helpful})::int`
      })
      .from(schema.kbPageFeedback)
      .where(eq(schema.kbPageFeedback.kbPageId, kbPageId));

    return { helpful: row?.helpful ?? 0, notHelpful: row?.notHelpful ?? 0 };
  } catch (error) {
    console.error('getKbPageFeedbackSummary error:', error);
    throw new Error('Failed to load page feedback');
  }
}

/**
 * Lists an organization's most viewed kb pages since a date, busiest first. Callers filter the ids
 * against the pages the reader may see.
 */
export async function listMostViewedKbPageIds(
  organizationId: string,
  kbPageIds: string[],
  sinceDate: string,
  limit: number
) {
  if (kbPageIds.length === 0) return [];

  try {
    const rows = await db
      .select({
        kbPageId: schema.analyticsKbPageDaily.kbPageId,
        views: sql<number>`sum(${schema.analyticsKbPageDaily.views})::int`
      })
      .from(schema.analyticsKbPageDaily)
      .where(
        and(
          eq(schema.analyticsKbPageDaily.orgId, organizationId),
          inArray(schema.analyticsKbPageDaily.kbPageId, kbPageIds),
          sql`${schema.analyticsKbPageDaily.date} >= ${sinceDate}`
        )
      )
      .groupBy(schema.analyticsKbPageDaily.kbPageId)
      .orderBy(sql`sum(${schema.analyticsKbPageDaily.views}) desc`)
      .limit(limit);

    return rows.map((row) => row.kbPageId);
  } catch (error) {
    console.error('listMostViewedKbPageIds error:', error);
    throw new Error('Failed to list popular pages');
  }
}
