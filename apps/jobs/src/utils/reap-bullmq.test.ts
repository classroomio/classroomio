import { describe, expect, it, vi } from 'vitest';

import {
  overdueRows,
  partitionStaleMediaJobs,
  removeReapedHlsEncodeJob,
  removeStuckMediaJobSteps,
  type BullQueueHandle
} from './reap-bullmq';

function queueOf(jobs: Record<string, { state: string; timestamp?: number; removeError?: string }>): {
  queue: BullQueueHandle;
  remove: ReturnType<typeof vi.fn>;
} {
  const remove = vi.fn().mockResolvedValue(undefined);
  const queue: BullQueueHandle = {
    getJob: vi.fn(async (jobId: string) => {
      const job = jobs[jobId];
      if (!job) return undefined;

      const removeJob = job.removeError ? vi.fn().mockRejectedValue(new Error(job.removeError)) : remove;

      return { timestamp: job.timestamp ?? 0, getState: async () => job.state, remove: removeJob };
    })
  };

  return { queue, remove };
}

function row(id: string, jobIds: Record<string, string>, createdAt = '2026-12-14T20:00:00.000Z') {
  return {
    id,
    organizationId: 'org-1',
    assetId: `asset-${id}`,
    status: 'running' as const,
    rootJobId: null,
    jobIds,
    createdAt
  };
}

describe('partitionStaleMediaJobs', () => {
  it('leaves a row alone when its BullMQ job is still waiting for a worker', async () => {
    const { queue } = queueOf({ 'bull-1': { state: 'waiting' } });

    const { waiting, stuck } = await partitionStaleMediaJobs(
      [row('a', { 'probe-metadata': 'bull-1' })],
      new Map([['probe-metadata', queue]])
    );

    expect(waiting.map((r) => r.id)).toEqual(['a']);
    expect(stuck).toEqual([]);
  });

  it.each(['delayed', 'prioritized'])('treats %s as still waiting', async (state) => {
    const { queue } = queueOf({ 'bull-1': { state } });

    const { waiting } = await partitionStaleMediaJobs(
      [row('a', { 'probe-metadata': 'bull-1' })],
      new Map([['probe-metadata', queue]])
    );

    expect(waiting).toHaveLength(1);
  });

  it('never reaps a row whose BullMQ job a worker is processing right now', async () => {
    const { queue } = queueOf({ 'bull-1': { state: 'active' } });

    const { active, waiting, stuck } = await partitionStaleMediaJobs(
      [row('a', { 'generate-thumbnail': 'bull-1' })],
      new Map([['generate-thumbnail', queue]])
    );

    expect(active.map((r) => r.id)).toEqual(['a']);
    expect(waiting).toEqual([]);
    expect(stuck).toEqual([]);
  });

  it('keeps a pipeline whose parent waits on an active child', async () => {
    const { queue } = queueOf({
      'bull-parent': { state: 'waiting-children' },
      'bull-child': { state: 'active' }
    });

    const { active, stuck } = await partitionStaleMediaJobs(
      [row('a', { 'transcribe-audio': 'bull-parent', 'probe-metadata': 'bull-child' })],
      new Map([
        ['transcribe-audio', queue],
        ['probe-metadata', queue]
      ])
    );

    expect(active).toHaveLength(1);
    expect(stuck).toEqual([]);
  });

  it('reaps a row whose only unfinished step is a parent parked in waiting-children', async () => {
    const { queue } = queueOf({
      'bull-parent': { state: 'waiting-children' },
      'bull-child': { state: 'completed' }
    });

    const { stuck } = await partitionStaleMediaJobs(
      [row('a', { 'transcribe-audio': 'bull-parent', 'probe-metadata': 'bull-child' })],
      new Map([
        ['transcribe-audio', queue],
        ['probe-metadata', queue]
      ])
    );

    expect(stuck).toHaveLength(1);
  });

  it('reaps a row whose BullMQ job is gone or failed', async () => {
    const { queue } = queueOf({ 'bull-failed': { state: 'failed' } });
    const queues = new Map([['probe-metadata', queue]]);

    const { active, waiting, stuck } = await partitionStaleMediaJobs(
      [
        row('gone', { 'probe-metadata': 'bull-missing' }),
        row('failed', { 'probe-metadata': 'bull-failed' }),
        row('no-queue', {})
      ],
      queues
    );

    expect(active).toEqual([]);
    expect(waiting).toEqual([]);
    expect(stuck.map((r) => r.id)).toEqual(['gone', 'failed', 'no-queue']);
  });

  it('treats a row as waiting when any one of its steps is still waiting', async () => {
    const { queue } = queueOf({ 'bull-done': { state: 'completed' }, 'bull-next': { state: 'waiting' } });

    const { waiting } = await partitionStaleMediaJobs(
      [row('a', { 'probe-metadata': 'bull-done', 'generate-thumbnail': 'bull-next' })],
      new Map([
        ['probe-metadata', queue],
        ['generate-thumbnail', queue]
      ])
    );

    expect(waiting).toHaveLength(1);
  });

  it('does not discard work when the queue cannot be inspected', async () => {
    const queue: BullQueueHandle = { getJob: vi.fn().mockRejectedValue(new Error('redis down')) };

    const { waiting, stuck } = await partitionStaleMediaJobs(
      [row('a', { 'probe-metadata': 'bull-1' })],
      new Map([['probe-metadata', queue]])
    );

    expect(waiting).toHaveLength(1);
    expect(stuck).toEqual([]);
  });
});

describe('removeStuckMediaJobSteps', () => {
  it('removes every step of a row whose jobs are all dead', async () => {
    const { queue, remove } = queueOf({ 'bull-1': { state: 'failed' }, 'bull-2': { state: 'completed' } });

    const result = await removeStuckMediaJobSteps(
      row('a', { 'probe-metadata': 'bull-1', 'generate-thumbnail': 'bull-2', 'extract-audio': 'bull-missing' }),
      new Map([
        ['probe-metadata', queue],
        ['generate-thumbnail', queue],
        ['extract-audio', queue]
      ])
    );

    expect(result).toEqual({ outcome: 'removed' });
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it('removes nothing when a step turned active after the row was classified stuck', async () => {
    const { queue, remove } = queueOf({ 'bull-1': { state: 'failed' }, 'bull-2': { state: 'active' } });

    const result = await removeStuckMediaJobSteps(
      row('a', { 'probe-metadata': 'bull-1', 'generate-thumbnail': 'bull-2' }),
      new Map([
        ['probe-metadata', queue],
        ['generate-thumbnail', queue]
      ])
    );

    expect(result).toEqual({
      outcome: 'blocked',
      liveSteps: [{ jobName: 'generate-thumbnail', bullJobId: 'bull-2', state: 'active' }]
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it('reports a removal BullMQ refuses because a worker holds the lock', async () => {
    const lockMessage = 'Job bull-1 could not be removed because it is locked by another worker';
    const { queue } = queueOf({ 'bull-1': { state: 'failed', removeError: lockMessage } });

    const result = await removeStuckMediaJobSteps(
      row('a', { 'generate-thumbnail': 'bull-1' }),
      new Map([['generate-thumbnail', queue]])
    );

    expect(result).toEqual({
      outcome: 'failed',
      failures: [{ jobName: 'generate-thumbnail', bullJobId: 'bull-1', message: lockMessage }]
    });
  });

  it('reports a queue it cannot inspect without removing anything', async () => {
    const queue: BullQueueHandle = { getJob: vi.fn().mockRejectedValue(new Error('redis down')) };

    const result = await removeStuckMediaJobSteps(
      row('a', { 'probe-metadata': 'bull-1' }),
      new Map([['probe-metadata', queue]])
    );

    expect(result.outcome).toBe('failed');
  });
});

describe('overdueRows', () => {
  it('keeps only rows created before the threshold', () => {
    const thresholdMs = Date.parse('2026-12-17T10:00:00.000Z');

    const overdue = overdueRows(
      [row('old', {}, '2026-12-17T06:30:00.000Z'), row('new', {}, '2026-12-17T10:30:00.000Z')],
      thresholdMs
    );

    expect(overdue.map((r) => r.id)).toEqual(['old']);
  });
});

describe('removeReapedHlsEncodeJob', () => {
  const REAPED_AT = 1_000_000;

  it('removes the stale original that predates the reap', async () => {
    const { queue, remove } = queueOf({ 'hls-encode-asset-1': { state: 'failed', timestamp: REAPED_AT - 5_000 } });

    await expect(removeReapedHlsEncodeJob(queue, 'asset-1', REAPED_AT)).resolves.toBe(true);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('keeps a replacement dispatched after the asset was marked failed', async () => {
    const { queue, remove } = queueOf({ 'hls-encode-asset-1': { state: 'waiting', timestamp: REAPED_AT + 1 } });

    await expect(removeReapedHlsEncodeJob(queue, 'asset-1', REAPED_AT)).resolves.toBe(false);
    expect(remove).not.toHaveBeenCalled();
  });

  it('does nothing when there is no job', async () => {
    const { queue } = queueOf({});

    await expect(removeReapedHlsEncodeJob(queue, 'asset-1', REAPED_AT)).resolves.toBe(false);
  });
});
