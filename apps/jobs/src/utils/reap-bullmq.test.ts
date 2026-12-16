import { describe, expect, it, vi } from 'vitest';

import { partitionStaleMediaJobs, removeReapedHlsEncodeJob, type BullQueueHandle } from './reap-bullmq';

function queueOf(jobs: Record<string, { state: string; timestamp?: number }>): {
  queue: BullQueueHandle;
  remove: ReturnType<typeof vi.fn>;
} {
  const remove = vi.fn().mockResolvedValue(undefined);
  const queue: BullQueueHandle = {
    getJob: vi.fn(async (jobId: string) => {
      const job = jobs[jobId];
      if (!job) return undefined;

      return { timestamp: job.timestamp ?? 0, getState: async () => job.state, remove };
    })
  };

  return { queue, remove };
}

function row(id: string, jobIds: Record<string, string>) {
  return { id, organizationId: 'org-1', assetId: `asset-${id}`, rootJobId: null, jobIds };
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

  it('reaps a row whose only unfinished steps are parents parked in waiting-children behind a hung child', async () => {
    const { queue } = queueOf({
      'bull-parent': { state: 'waiting-children' },
      'bull-child': { state: 'active' }
    });

    const { waiting, stuck } = await partitionStaleMediaJobs(
      [row('a', { 'transcribe-audio': 'bull-parent', 'probe-metadata': 'bull-child' })],
      new Map([
        ['transcribe-audio', queue],
        ['probe-metadata', queue]
      ])
    );

    expect(waiting).toEqual([]);
    expect(stuck).toHaveLength(1);
  });

  it('reaps a row whose BullMQ job is gone, failed, or active but unresponsive', async () => {
    const { queue } = queueOf({ 'bull-failed': { state: 'failed' }, 'bull-active': { state: 'active' } });
    const queues = new Map([['probe-metadata', queue]]);

    const { waiting, stuck } = await partitionStaleMediaJobs(
      [
        row('gone', { 'probe-metadata': 'bull-missing' }),
        row('failed', { 'probe-metadata': 'bull-failed' }),
        row('active', { 'probe-metadata': 'bull-active' }),
        row('no-queue', {})
      ],
      queues
    );

    expect(waiting).toEqual([]);
    expect(stuck.map((r) => r.id)).toEqual(['gone', 'failed', 'active', 'no-queue']);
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
