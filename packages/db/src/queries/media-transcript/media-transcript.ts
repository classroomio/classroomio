import * as schema from '@db/schema';

import { and, count, eq, gte, inArray } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TMediaTranscript, TNewMediaTranscript } from '@db/types';

export type UpsertMediaTranscriptInput = Omit<TNewMediaTranscript, 'createdAt' | 'updatedAt' | 'id'> & {
  id?: string;
};

/**
 * Insert or replace transcript for an asset (one row per asset).
 */
export async function upsertMediaTranscript(
  input: UpsertMediaTranscriptInput,
  dbClient: DbOrTxClient = db
): Promise<TMediaTranscript> {
  try {
    const now = new Date().toISOString();
    const [row] = await dbClient
      .insert(schema.mediaTranscript)
      .values({
        ...input,
        createdAt: now,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: schema.mediaTranscript.assetId,
        set: {
          organizationId: input.organizationId,
          mediaJobId: input.mediaJobId ?? null,
          language: input.language,
          provider: input.provider,
          model: input.model,
          text: input.text,
          segments: input.segments,
          vttStorageKey: input.vttStorageKey,
          vttBucket: input.vttBucket,
          durationSeconds: input.durationSeconds ?? null,
          costCents: input.costCents,
          updatedAt: now
        }
      })
      .returning();

    if (!row) {
      throw new Error('Upsert returned no row');
    }

    return row;
  } catch (error) {
    console.error('upsertMediaTranscript error:', error);
    throw new Error('Failed to upsert media transcript');
  }
}

/**
 * Update only the editable content (segments + derived text) of an asset's
 * transcript. Scoped by asset + organization. Returns the updated row or
 * `null` when no transcript exists for the asset.
 */
export async function updateMediaTranscriptContent(
  assetId: string,
  organizationId: string,
  patch: { segments: TMediaTranscript['segments']; text: string },
  dbClient: DbOrTxClient = db
): Promise<TMediaTranscript | null> {
  try {
    const now = new Date().toISOString();
    const [row] = await dbClient
      .update(schema.mediaTranscript)
      .set({
        segments: patch.segments,
        text: patch.text,
        updatedAt: now
      })
      .where(
        and(eq(schema.mediaTranscript.assetId, assetId), eq(schema.mediaTranscript.organizationId, organizationId))
      )
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateMediaTranscriptContent error:', error);
    throw new Error('Failed to update media transcript content');
  }
}

export async function getMediaTranscriptByAsset(
  assetId: string,
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<TMediaTranscript | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.mediaTranscript)
      .where(
        and(eq(schema.mediaTranscript.assetId, assetId), eq(schema.mediaTranscript.organizationId, organizationId))
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getMediaTranscriptByAsset error:', error);
    throw new Error('Failed to get media transcript by asset');
  }
}

export async function listMediaTranscriptsByAssetIds(
  assetIds: string[],
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<TMediaTranscript[]> {
  try {
    if (assetIds.length === 0) return [];

    return await dbClient
      .select()
      .from(schema.mediaTranscript)
      .where(
        and(
          inArray(schema.mediaTranscript.assetId, assetIds),
          eq(schema.mediaTranscript.organizationId, organizationId)
        )
      );
  } catch (error) {
    console.error('listMediaTranscriptsByAssetIds error:', error);
    throw new Error('Failed to list media transcripts by asset ids');
  }
}

/**
 * Default freshness window for "active" media_job rows. Rows older than this
 * are assumed to belong to a crashed worker / a Redis-less run and are
 * ignored by `hasActiveMediaJobForAsset` so users can retry. A separate
 * sweeper (`reapStuckMediaJobs`) flips those stale rows to `failed`.
 */
export const MEDIA_JOB_STALE_AFTER_MINUTES = 30;

/**
 * Returns true if any media_job for this asset is still queued or running and
 * has been touched within `staleAfterMinutes` (default 30). Stale rows are
 * treated as dead: they shouldn't block new runs because the worker that
 * owned them is gone (server restart, Redis flush, lost BullMQ job, etc.).
 */
export async function hasActiveMediaJobForAsset(
  assetId: string,
  organizationId: string,
  options: { staleAfterMinutes?: number; dbClient?: DbOrTxClient } = {}
): Promise<boolean> {
  const { staleAfterMinutes = MEDIA_JOB_STALE_AFTER_MINUTES, dbClient = db } = options;

  try {
    const freshSinceIso = new Date(Date.now() - staleAfterMinutes * 60 * 1_000).toISOString();
    const [row] = await dbClient
      .select({ id: schema.mediaJob.id })
      .from(schema.mediaJob)
      .where(
        and(
          eq(schema.mediaJob.assetId, assetId),
          eq(schema.mediaJob.organizationId, organizationId),
          inArray(schema.mediaJob.status, ['queued', 'running']),
          gte(schema.mediaJob.updatedAt, freshSinceIso)
        )
      )
      .limit(1);

    return row !== undefined;
  } catch (error) {
    console.error('hasActiveMediaJobForAsset error:', error);
    throw new Error('Failed to check active media job');
  }
}

/**
 * Counts this organization's media_job rows that are still queued or running
 * and have been touched within `staleAfterMinutes` (default 30), matching
 * `hasActiveMediaJobForAsset`'s staleness window so one reaped backlog can't
 * keep counting against the organization's cap after it's been marked failed.
 */
export async function countActiveMediaJobsForOrg(
  organizationId: string,
  options: { staleAfterMinutes?: number; dbClient?: DbOrTxClient } = {}
): Promise<number> {
  const { staleAfterMinutes = MEDIA_JOB_STALE_AFTER_MINUTES, dbClient = db } = options;

  try {
    const freshSinceIso = new Date(Date.now() - staleAfterMinutes * 60 * 1_000).toISOString();
    const [row] = await dbClient
      .select({ value: count() })
      .from(schema.mediaJob)
      .where(
        and(
          eq(schema.mediaJob.organizationId, organizationId),
          inArray(schema.mediaJob.status, ['queued', 'running']),
          gte(schema.mediaJob.updatedAt, freshSinceIso)
        )
      );

    return row?.value ?? 0;
  } catch (error) {
    console.error('countActiveMediaJobsForOrg error:', error);
    throw new Error('Failed to count active media jobs for organization');
  }
}
