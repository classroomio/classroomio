import { describe, expect, it, vi } from 'vitest';

import { type LessonVideoServiceConfig } from '@api/services/lesson-video/config';
import { createPlayback, isServiceVideoMissing } from '@api/services/lesson-video/service-client';

const config: LessonVideoServiceConfig = {
  serviceUrl: 'https://video.test',
  serviceKey: 'service-key',
  playerOrigin: 'https://video.test'
};

const input = { videoId: 'video-1', organizationId: 'org-1', lessonId: 'lesson-1', viewer: 'team' as const };

function failsWith(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
  );
}

describe('lesson video playback', () => {
  it('asks for the look the lesson shows and returns the still address untouched', async () => {
    const answer = {
      token: 'token-1',
      playerUrl: 'https://video.test/player/v1/player.js',
      expiresAt: 'later',
      title: 'Kenya',
      posterUrl: 'https://video.test/still?theme=sketch&sig=a%2Bb',
      durationMs: null
    };
    const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json(answer));
    vi.stubGlobal('fetch', request);

    expect(await createPlayback(config, { ...input, theme: 'sketch' })).toEqual(answer);
    expect(JSON.parse(String(request.mock.calls[0][1].body))).toMatchObject({ viewer: 'team', theme: 'sketch' });
  });
});

describe('lesson video service errors', () => {
  it('keeps a refused key a conflict, not a bad gateway', async () => {
    failsWith(409, { error: { code: 'IDEMPOTENCY_CONFLICT', message: 'This key already names another request' } });

    await expect(createPlayback(config, input)).rejects.toMatchObject({
      statusCode: 409,
      code: 'IDEMPOTENCY_CONFLICT'
    });
  });

  it('answers a video the service no longer has as a service error the read can recognise', async () => {
    failsWith(404, { error: { code: 'VIDEO_NOT_FOUND', message: 'No video with that id' } });

    const error = await createPlayback(config, input).catch((reason) => reason);

    expect(error).toMatchObject({ code: 'VIDEO_NOT_FOUND', statusCode: 502 });
    expect(isServiceVideoMissing(error)).toBe(true);
  });

  it('does not mistake an outage for a missing video', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      })
    );

    const error = await createPlayback(config, input).catch((reason) => reason);

    expect(error).toMatchObject({ code: 'LESSON_VIDEO_SERVICE_ERROR', statusCode: 503 });
    expect(isServiceVideoMissing(error)).toBe(false);
  });
});
