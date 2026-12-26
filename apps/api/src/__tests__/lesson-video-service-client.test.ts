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
