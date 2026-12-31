import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ flowAdd: vi.fn() }));

vi.mock('../../../../packages/jobs/src/queues/factories', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();

  return { ...actual, getFlowProducer: () => ({ add: mocks.flowAdd }) };
});

import { enqueueLessonVideoPipeline } from '@cio/jobs/enqueue';

const organizationId = 'a0ed903e-5fc2-4426-a5f3-8573bd36d154';
const assetId = 'd7efc006-e133-4aee-9944-0bce676407bc';
const storageKey = `${assetId}/source.mp4`;
const triggeredByProfileId = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

describe('enqueueLessonVideoPipeline', () => {
  const pipeline = {
    mediaJobId: 'c1d2e3f4-0000-4000-8000-000000000001',
    assetId,
    storageKey,
    actorContext: { userId: triggeredByProfileId, organizationId }
  };

  const collectJobIds = (node: { opts: { jobId?: string }; children?: unknown[] }): string[] => [
    node.opts.jobId ?? '',
    ...(node.children ?? []).flatMap((child) => collectJobIds(child as typeof node))
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.flowAdd.mockResolvedValue({ job: { id: 'root', name: 'root' } });
  });

  it.each([true, false])(
    'names every job after the media job, so enqueueing it again adds nothing (transcription %s)',
    async (withTranscription) => {
      await enqueueLessonVideoPipeline({ ...pipeline, withTranscription });
      await enqueueLessonVideoPipeline({ ...pipeline, withTranscription });

      const [first, second] = mocks.flowAdd.mock.calls.map(([tree]) => collectJobIds(tree));
      expect(first).toEqual(second);
      expect(first.every((jobId) => jobId.startsWith(`pipeline-${pipeline.mediaJobId}-`))).toBe(true);
      expect(new Set(first).size).toBe(withTranscription ? 4 : 2);
      expect(first.some((jobId) => jobId.includes(':'))).toBe(false);
    }
  );

  it('gives another media job its own ids', async () => {
    await enqueueLessonVideoPipeline(pipeline);
    await enqueueLessonVideoPipeline({ ...pipeline, mediaJobId: 'c1d2e3f4-0000-4000-8000-000000000002' });

    const [first, second] = mocks.flowAdd.mock.calls.map(([tree]) => collectJobIds(tree));
    expect(first.filter((jobId) => second.includes(jobId))).toEqual([]);
  });
});
