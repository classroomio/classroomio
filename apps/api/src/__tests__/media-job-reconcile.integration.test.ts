/**
 * Queries behind the media-job reaper and the reaped-row reconciliation. Each
 * test builds its own fixture inside a transaction and rolls it back. Skipped
 * without a database.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import type { DbOrTxClient } from '@cio/db/drizzle';
import {
  listFailedMediaJobsForAudit,
  listStaleMediaJobs,
  markReapedMediaJobsCompleted,
  reapStuckMediaJobs
} from '@cio/db/queries/jobs';

import { hasDatabase, insertOrganization, withRollback } from './fixtures/learner-db';

const DAY_START = '2026-12-14T00:00:00.000Z';
const DAY_END = '2026-12-15T00:00:00.000Z';
const PIPELINE_JOB_IDS = { 'generate-thumbnail': 'bull-2', 'probe-metadata': 'bull-1' };

async function insertAsset(tx: DbOrTxClient, orgId: string) {
  const assetId = randomUUID();
  await tx.execute(sql`INSERT INTO assets (id, organization_id) VALUES (${assetId}, ${orgId})`);

  return assetId;
}

async function insertMediaJob(
  tx: DbOrTxClient,
  row: {
    orgId: string;
    assetId: string;
    status: string;
    stage?: string;
    kind?: string;
    errorCode?: string;
    createdAt: string;
    updatedAt?: string;
  }
) {
  const id = randomUUID();
  const error = row.errorCode ? JSON.stringify({ code: row.errorCode, message: 'test' }) : null;
  await tx.execute(sql`
    INSERT INTO media_job (id, organization_id, asset_id, status, stage, kind, job_ids, error, created_at, updated_at)
    VALUES (${id}, ${row.orgId}, ${row.assetId}, ${row.status}, ${row.stage ?? row.status}, ${row.kind ?? 'pipeline'},
      ${JSON.stringify(PIPELINE_JOB_IDS)}::jsonb, ${error}::jsonb, ${row.createdAt}, ${row.updatedAt ?? row.createdAt})`);

  return id;
}

async function completeStep(tx: DbOrTxClient, runId: string, stepKey: string) {
  await tx.execute(sql`
    INSERT INTO job_step (domain, run_id, step_key, status) VALUES ('media', ${runId}, ${stepKey}, 'completed')`);
}

async function statusOf(tx: DbOrTxClient, id: string) {
  const result = await tx.execute(sql`SELECT status, stage, error FROM media_job WHERE id = ${id}`);

  return Array.from(result as unknown as Array<{ status: string; stage: string; error: unknown }>)[0];
}

describe.skipIf(!hasDatabase)('media job reconciliation queries (database)', () => {
  it('returns status and created time with stale rows so the reaper can age them', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const assetId = await insertAsset(tx, orgId);
      const id = await insertMediaJob(tx, { orgId, assetId, status: 'queued', createdAt: '2026-12-14T10:00:00Z' });

      const rows = await listStaleMediaJobs('2026-12-14T11:00:00Z', tx);
      const row = rows.find((candidate) => candidate.id === id);

      expect(row?.status).toBe('queued');
      expect(Date.parse(row?.createdAt ?? '')).toBe(Date.parse('2026-12-14T10:00:00Z'));
    });
  }, 30000);

  it('lists failed rows of one org and day with their completed steps and any newer run', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const otherOrgId = await insertOrganization(tx, 'Other');
      const assetId = await insertAsset(tx, orgId);
      const reapedId = await insertMediaJob(tx, {
        orgId,
        assetId,
        status: 'failed',
        errorCode: 'STUCK_AFTER_RESTART',
        createdAt: '2026-12-14T20:00:00Z'
      });
      await completeStep(tx, reapedId, 'probe-metadata');
      const newerId = await insertMediaJob(tx, {
        orgId,
        assetId,
        status: 'completed',
        createdAt: '2026-12-15T09:00:00Z'
      });
      await insertMediaJob(tx, {
        orgId,
        assetId: await insertAsset(tx, orgId),
        status: 'failed',
        errorCode: 'STUCK_AFTER_RESTART',
        createdAt: '2026-12-13T20:00:00Z'
      });
      await insertMediaJob(tx, {
        orgId: otherOrgId,
        assetId: await insertAsset(tx, otherOrgId),
        status: 'failed',
        errorCode: 'STUCK_AFTER_RESTART',
        createdAt: '2026-12-14T20:00:00Z'
      });

      const rows = await listFailedMediaJobsForAudit(
        { organizationId: orgId, createdFromIso: DAY_START, createdBeforeIso: DAY_END },
        tx
      );

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: reapedId,
        errorCode: 'STUCK_AFTER_RESTART',
        completedStepKeys: ['probe-metadata'],
        newerRunId: newerId
      });
    });
  }, 30000);

  it('marks only rows still carrying the reaper error completed', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const reapedId = await insertMediaJob(tx, {
        orgId,
        assetId: await insertAsset(tx, orgId),
        status: 'failed',
        errorCode: 'STUCK_AFTER_RESTART',
        createdAt: '2026-12-14T20:00:00Z'
      });
      const genuinelyFailedId = await insertMediaJob(tx, {
        orgId,
        assetId: await insertAsset(tx, orgId),
        status: 'failed',
        errorCode: 'WORKER_EXHAUSTED_RETRIES',
        createdAt: '2026-12-14T20:00:00Z'
      });

      const updated = await markReapedMediaJobsCompleted([reapedId, genuinelyFailedId], 'thumbnailed', tx);

      expect(updated).toEqual([reapedId]);
      expect(await statusOf(tx, reapedId)).toEqual({ status: 'completed', stage: 'thumbnailed', error: null });
      expect((await statusOf(tx, genuinelyFailedId)).status).toBe('failed');
    });
  }, 30000);

  it('reaps only the rows it is given', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const stuckId = await insertMediaJob(tx, {
        orgId,
        assetId: await insertAsset(tx, orgId),
        status: 'running',
        createdAt: '2026-12-14T10:00:00Z'
      });
      const liveId = await insertMediaJob(tx, {
        orgId,
        assetId: await insertAsset(tx, orgId),
        status: 'running',
        createdAt: '2026-12-14T10:00:00Z'
      });

      const reaped = await reapStuckMediaJobs('2026-12-14T11:00:00Z', [stuckId], tx);

      expect(reaped.map((row) => row.id)).toEqual([stuckId]);
      expect((await statusOf(tx, liveId)).status).toBe('running');
    });
  }, 30000);
});
