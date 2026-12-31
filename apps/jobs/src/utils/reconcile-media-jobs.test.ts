import { describe, expect, it } from 'vitest';

import { classifyFailedMediaJob, completedStageFor } from './reconcile-media-jobs';

const PIPELINE_STEPS = {
  'transcribe-audio': 'bull-4',
  'extract-audio': 'bull-3',
  'generate-thumbnail': 'bull-2',
  'probe-metadata': 'bull-1'
};

function reaped(overrides: Partial<Parameters<typeof classifyFailedMediaJob>[0]> = {}) {
  return {
    kind: 'pipeline' as const,
    jobIds: PIPELINE_STEPS,
    errorCode: 'STUCK_AFTER_RESTART',
    completedStepKeys: [] as string[],
    newerRunId: null,
    ...overrides
  };
}

describe('classifyFailedMediaJob', () => {
  it('leaves a row the reaper did not fail alone', () => {
    expect(classifyFailedMediaJob(reaped({ errorCode: 'WORKER_EXHAUSTED_RETRIES' }), false)).toBe('not-reaped');
  });

  it('never touches a row whose BullMQ job is still live', () => {
    expect(classifyFailedMediaJob(reaped({ completedStepKeys: Object.keys(PIPELINE_STEPS) }), true)).toBe('live');
  });

  it('marks a row finished when every planned step completed after the reap', () => {
    expect(classifyFailedMediaJob(reaped({ completedStepKeys: Object.keys(PIPELINE_STEPS) }), false)).toBe('finished');
  });

  it('requeues a row that stopped partway with its BullMQ jobs gone', () => {
    expect(classifyFailedMediaJob(reaped({ completedStepKeys: ['probe-metadata', 'generate-thumbnail'] }), false)).toBe(
      'requeue'
    );
  });

  it('requeues a row whose flow was never enqueued', () => {
    expect(classifyFailedMediaJob(reaped({ kind: 'thumbnail', jobIds: {} }), false)).toBe('requeue');
  });

  it('skips a row a newer run already covers', () => {
    expect(classifyFailedMediaJob(reaped({ newerRunId: 'newer' }), false)).toBe('superseded');
  });

  it('does not requeue captions runs', () => {
    expect(classifyFailedMediaJob(reaped({ kind: 'captions', jobIds: {} }), false)).toBe('unsupported');
  });
});

describe('completedStageFor', () => {
  it('ends a run with transcription on done and one without on thumbnailed', () => {
    expect(completedStageFor({ jobIds: PIPELINE_STEPS })).toBe('done');
    expect(completedStageFor({ jobIds: { 'generate-thumbnail': 'bull-2' } })).toBe('thumbnailed');
  });
});
