import * as schema from '@db/schema';

import { and, desc, eq, isNull, lt, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TDeadLetterJob, TNewDeadLetterJob } from '@db/types';

/**
 * Dead-letter ledger. Populated on attempt exhaustion or explicit failure;
 * consumed by the internal replay route and by maintenance retention.
 */

export async function recordDeadLetterJob(
  values: TNewDeadLetterJob,
  dbClient: DbOrTxClient = db
): Promise<TDeadLetterJob> {
  try {
    const [row] = await dbClient.insert(schema.deadLetterJob).values(values).returning();
    if (!row) {
      throw new Error('Insert returned no row');
    }

    return row;
  } catch (error) {
    console.error('recordDeadLetterJob error:', error);
    throw new Error('Failed to record dead-letter job');
  }
}

export async function listDeadLetterJobs(
  options: { domain?: string; organizationId?: string; limit?: number; unreplayedOnly?: boolean } = {}
): Promise<TDeadLetterJob[]> {
  try {
    const limit = options.limit ?? 100;
    const conditions = [];
    if (options.domain) {
      conditions.push(eq(schema.deadLetterJob.domain, options.domain));
    }
    if (options.organizationId) {
      conditions.push(eq(schema.deadLetterJob.organizationId, options.organizationId));
    }
    if (options.unreplayedOnly) {
      conditions.push(isNull(schema.deadLetterJob.replayedAt));
    }

    return await db
      .select()
      .from(schema.deadLetterJob)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.deadLetterJob.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('listDeadLetterJobs error:', error);
    throw new Error('Failed to list dead-letter jobs');
  }
}

export async function getDeadLetterJobById(deadLetterId: string): Promise<TDeadLetterJob | null> {
  try {
    const [row] = await db
      .select()
      .from(schema.deadLetterJob)
      .where(eq(schema.deadLetterJob.id, deadLetterId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getDeadLetterJobById error:', error);
    throw new Error('Failed to get dead-letter job');
  }
}

/**
 * Records that a dead-letter row was replayed. Conditional on the row not being
 * replayed yet, so a concurrent replay keeps the first timestamp.
 */
export async function markDeadLetterReplayed(deadLetterId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  try {
    const marked = await dbClient
      .update(schema.deadLetterJob)
      .set({ replayedAt: new Date().toISOString() })
      .where(and(eq(schema.deadLetterJob.id, deadLetterId), isNull(schema.deadLetterJob.replayedAt)))
      .returning({ id: schema.deadLetterJob.id });

    return marked.length > 0;
  } catch (error) {
    console.error('markDeadLetterReplayed error:', error);
    throw new Error('Failed to mark dead-letter job replayed');
  }
}

export interface StaleDeadLetterGroup {
  queueName: string;
  jobName: string;
  count: number;
}

export async function countUnreplayedDeadLetterJobsOlderThan(
  isoCutoff: string,
  dbClient: DbOrTxClient = db
): Promise<StaleDeadLetterGroup[]> {
  try {
    const rows = await dbClient
      .select({
        queueName: schema.deadLetterJob.queueName,
        jobName: schema.deadLetterJob.jobName,
        count: sql<number>`count(*)::int`
      })
      .from(schema.deadLetterJob)
      .where(and(isNull(schema.deadLetterJob.replayedAt), lt(schema.deadLetterJob.createdAt, isoCutoff)))
      .groupBy(schema.deadLetterJob.queueName, schema.deadLetterJob.jobName);

    return rows;
  } catch (error) {
    console.error('countUnreplayedDeadLetterJobsOlderThan error:', error);
    throw new Error('Failed to count unreplayed dead-letter jobs');
  }
}

export async function pruneDeadLetterJobsOlderThan(isoCutoff: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const deleted = await dbClient
      .delete(schema.deadLetterJob)
      .where(lt(schema.deadLetterJob.createdAt, isoCutoff))
      .returning({ id: schema.deadLetterJob.id });

    return deleted.length;
  } catch (error) {
    console.error('pruneDeadLetterJobsOlderThan error:', error);
    throw new Error('Failed to prune dead-letter jobs');
  }
}
