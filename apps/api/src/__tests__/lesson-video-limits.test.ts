import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startGeneration, supportsVideoLimits } from '@api/services/lesson-video/service-client';
import { lessonVideoGenerationKey } from '@api/services/lesson-video/source';

const config = { serviceUrl: 'https://video.test', serviceKey: 'key', playerOrigin: 'https://video.test' };
const limits = { maxNarrationCharacters: 800, maxEditCharacters: 800 };
const fetchMock = vi.fn();

describe('the limits of a video', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it.each([
    ['a service that has them', 200, { status: 'ok', capabilities: ['video-limits'] }, true],
    ['one that is degraded', 503, { status: 'degraded', capabilities: ['video-limits'] }, true],
    ['an older one', 200, { status: 'ok' }, false],
    ['one with other capabilities', 200, { capabilities: ['copies'] }, false],
    ['an answer of another shape', 200, { capabilities: 'video-limits' }, false],
    ['an answer without a body', 502, null, false]
  ])('are known from the health of %s', async (_case, status, body, isSupported) => {
    fetchMock.mockResolvedValue(new Response(body ? JSON.stringify(body) : 'Bad gateway', { status }));

    expect(await supportsVideoLimits(config)).toBe(isSupported);
    expect(fetchMock.mock.calls[0][0]).toBe('https://video.test/healthz');
  });

  it('are sent as fields of the request, and left out of one without them', async () => {
    fetchMock.mockImplementation(async () => new Response('event: done\n\n'));
    const video = {
      organizationId: 'org',
      courseId: 'course',
      lessonId: 'lesson',
      courseTitle: 'Biology',
      lessonTitle: 'Leaves',
      text: 'Leaves are green.',
      language: 'en',
      voice: 'cloud' as const,
      contentHash: 'hash',
      force: true
    };
    await startGeneration(config, { ...video, limits }, new AbortController().signal);
    await startGeneration(config, video, new AbortController().signal);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));

    expect(bodies).toEqual([{ ...video, ...limits }, video]);
  });

  it('give a generation a key of its own', () => {
    const video = { contentHash: 'hash', theme: 'paper', voice: 'cloud' as const };
    const tighter = { ...limits, maxEditCharacters: 0 };
    const keys = [undefined, limits, tighter].map((chosen) => lessonVideoGenerationKey({ ...video, limits: chosen }));

    expect(new Set(keys).size).toBe(3);
  });
});
