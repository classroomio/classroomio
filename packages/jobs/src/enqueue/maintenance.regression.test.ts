import assert from 'node:assert/strict';
import { beforeEach, describe, mock, test } from 'node:test';

/**
 * Regression coverage for the `admit-media-job` fixes made after CodeRabbit
 * flagged two bugs in the original admission-queue implementation:
 *
 * 1. A capacity rejection (the organization is already at its one-job cap)
 *    must not consume the same retry budget as a genuine processing failure,
 *    or a deep queue of legitimate same-organization uploads could exhaust
 *    it just by waiting its turn.
 * 2. A *failed* earlier admission (retries exhausted) must not permanently
 *    block a fresh admission for the same asset — BullMQ's deterministic
 *    job id otherwise dedupes `.add()` against it even in a terminal state.
 *
 * `../queues/factories` is mocked module-wide, before the module under test
 * is ever imported, so `enqueueAdmitMediaJob` below runs its real
 * implementation against a fake queue instead of needing live Redis.
 *
 * Run with: node --experimental-test-module-mocks --import tsx --test \
 *   src/enqueue/maintenance.regression.test.ts
 */

let failedExistingJob = true;
const remove = mock.fn(async () => {});
const isFailed = mock.fn(async () => failedExistingJob);
const add = mock.fn(async (_name: string, _payload: unknown, opts: { jobId: string }) => ({
  id: 'new-job-id',
  jobId: opts.jobId
}));
const getJob = mock.fn(async () => ({ isFailed, remove }));

mock.module('../queues/factories', {
  namedExports: {
    getQueue: () => ({ getJob, add })
  }
});

const {
  decideAdmitMediaJobCapacityRetry,
  ADMIT_MEDIA_JOB_MAX_CAPACITY_RETRIES,
  enqueueAdmitMediaJob,
  isAdmitMediaJobWaitCode
} = await import('./maintenance');

describe('decideAdmitMediaJobCapacityRetry', () => {
  test('retries a capacity rejection under the cap, counting up from the current value', () => {
    const decision = decideAdmitMediaJobCapacityRetry(true, ADMIT_MEDIA_JOB_MAX_CAPACITY_RETRIES - 1);

    assert.equal(decision.shouldRetry, true);
    assert.equal(decision.nextCapacityRetries, ADMIT_MEDIA_JOB_MAX_CAPACITY_RETRIES);
  });

  test('stops retrying once the capacity-wait budget is exhausted', () => {
    const decision = decideAdmitMediaJobCapacityRetry(true, ADMIT_MEDIA_JOB_MAX_CAPACITY_RETRIES);

    assert.equal(decision.shouldRetry, false);
  });

  test('never retries a genuine (non-capacity) failure, however small the counter', () => {
    const decision = decideAdmitMediaJobCapacityRetry(false, 0);

    assert.equal(decision.shouldRetry, false);
  });
});

describe('enqueueAdmitMediaJob', () => {
  const payload = {
    organizationId: 'org-1',
    assetId: 'asset-1',
    storageKey: 'org-1/asset-1/source.mp4',
    triggeredByProfileId: 'profile-1',
    withTranscription: false
  };

  beforeEach(() => {
    remove.mock.resetCalls();
    isFailed.mock.resetCalls();
    add.mock.resetCalls();
    getJob.mock.resetCalls();
  });

  test('removes a previously FAILED admission for the same asset before re-adding it', async () => {
    failedExistingJob = true;

    const jobId = await enqueueAdmitMediaJob(payload);

    assert.equal(jobId, 'new-job-id');
    assert.equal(remove.mock.callCount(), 1);
    assert.equal(add.mock.callCount(), 1);
    assert.equal(add.mock.calls[0].arguments[2].jobId, 'admit-media-job-asset-1');
  });

  test('leaves a WAITING admission for the same asset alone (no removal before the dedup add)', async () => {
    failedExistingJob = false;

    await enqueueAdmitMediaJob(payload);

    assert.equal(remove.mock.callCount(), 0);
    // BullMQ itself ignores `.add()` with an id that already exists; this
    // only asserts the dedup check didn't remove a non-failed job first.
    assert.equal(add.mock.callCount(), 1);
  });
});

describe('isAdmitMediaJobWaitCode', () => {
  test('waits out capacity rejections for every kind', () => {
    assert.equal(isAdmitMediaJobWaitCode('pipeline', 'ORG_MEDIA_JOB_LIMIT_REACHED'), true);
    assert.equal(isAdmitMediaJobWaitCode('transcription', 'ORG_MEDIA_JOB_LIMIT_REACHED'), true);
  });

  test('also waits out an own-asset conflict, but only for transcription', () => {
    assert.equal(isAdmitMediaJobWaitCode('transcription', 'CONFLICT'), true);
    assert.equal(isAdmitMediaJobWaitCode('pipeline', 'CONFLICT'), false);
    assert.equal(isAdmitMediaJobWaitCode('pipeline', null), false);
  });
});

describe('enqueueAdmitMediaJob job ids', () => {
  test('keeps a transcription admission from colliding with the pipeline admission for the same asset', async () => {
    failedExistingJob = false;
    const base = { organizationId: 'org-1', assetId: 'asset-9', storageKey: 'k', triggeredByProfileId: 'p' };

    const pipelineId = await enqueueAdmitMediaJob({ ...base });
    const transcriptionId = await enqueueAdmitMediaJob({ ...base, kind: 'transcription' });

    assert.equal(pipelineId, 'new-job-id');
    const ids = add.mock.calls.slice(-2).map((call) => (call.arguments[2] as { jobId: string }).jobId);
    assert.deepEqual(ids, ['admit-media-job-asset-9', 'admit-transcription-job-asset-9']);
    assert.equal(transcriptionId, 'new-job-id');
  });
});
