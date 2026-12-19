import { beforeEach, describe, expect, it, vi } from 'vitest';

const spies = vi.hoisted(() => ({
  primaryStream: vi.fn(),
  fallbackStream: vi.fn(),
  primaryVoice: vi.fn(),
  fallbackVoice: vi.fn(),
  saveLessonVideo: vi.fn(),
  saveLessonVideoClips: vi.fn(),
  recordTokenUsage: vi.fn(),
  recordFlatCostUnits: vi.fn(),
  enforceTokenBalance: vi.fn()
}));

vi.mock('@cio/db/queries/lesson-video', () => ({
  getLessonVideoByHash: vi.fn(async () => null),
  listLessonVideoClips: vi.fn(async () => []),
  saveLessonVideo: spies.saveLessonVideo,
  saveLessonVideoClips: spies.saveLessonVideoClips
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: spies.enforceTokenBalance,
  recordTokenUsage: spies.recordTokenUsage,
  recordFlatCostUnits: spies.recordFlatCostUnits
}));

vi.mock('@api/services/lesson-video/source', () => ({
  buildLessonVideoSource: vi.fn(async () => ({ text: 'Text', hash: 'hash' }))
}));

vi.mock('@api/services/lesson-video/config', () => ({
  LESSON_VIDEO_TTS_MODEL_LABEL: 'lesson-video-tts',
  isSelfHosted: () => false,
  getLessonVideoConfig: () => ({
    scriptVersion: '1',
    ttsUnitsPerThousandChars: 24_000,
    ttsVoiceId: 'voice-1',
    llm: {
      primary: { id: 'cerebras', model: 'gpt-oss-120b', streamText: spies.primaryStream },
      fallback: { id: 'groq', model: 'gpt-oss-120b', streamText: spies.fallbackStream }
    },
    voice: {
      primary: { id: 'speechify', model: 'simba-3.5', synthesize: spies.primaryVoice },
      fallback: { id: 'inworld', model: 'inworld-tts-2-flash', synthesize: spies.fallbackVoice }
    }
  })
}));

import { getPublicApiRouteScope } from '@api/middlewares/public-api-scopes';
import { streamLessonVideo } from '@api/services/lesson-video/generate';

const say =
  'Photosynthesis is the process green plants use to make their own food, and it happens inside the chloroplasts of leaf cells.';

function document(): string {
  return JSON.stringify({
    title: 'Title',
    scenes: [
      {
        layout: 'bullets',
        heading: 'One',
        kind: null,
        n: null,
        steps: [
          { say, actions: [{ op: 'write', id: 'a1', text: 'A', role: 'body', at: null }] },
          { say, actions: [] }
        ]
      },
      {
        layout: 'bullets',
        heading: 'Two',
        kind: null,
        n: null,
        steps: [
          { say, actions: [] },
          { say, actions: [] }
        ]
      }
    ]
  });
}

async function* chunks(value: string) {
  yield value;
}

describe('lesson video provider failover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    spies.enforceTokenBalance.mockResolvedValue({ remaining: 1_000_000 });
    spies.saveLessonVideo.mockResolvedValue({ id: 'video-1' });
    spies.fallbackStream.mockImplementation(async () => ({
      text: chunks(document()),
      usage: Promise.resolve({ promptTokens: 10, completionTokens: 10 })
    }));
  });

  it('falls over to the fallback model when the primary host errors', async () => {
    spies.primaryStream.mockRejectedValue(new Error('cerebras 503'));
    spies.primaryVoice.mockRejectedValue(new Error('speechify 500'));
    spies.fallbackVoice.mockResolvedValue({
      audio: new Uint8Array([1]),
      mimeType: 'audio/mpeg',
      words: [],
      durationMs: 10
    });

    const events = [];

    for await (const event of streamLessonVideo({
      organizationId: 'org-1',
      userId: 'user-1',
      courseId: 'course-1',
      lessonId: 'lesson-1',
      lessonTitle: 'Title',
      courseTitle: 'Course',
      language: 'en',
      force: false,
      selfHosted: false
    })) {
      events.push(event);
    }

    expect(spies.primaryStream).toHaveBeenCalledTimes(1);
    expect(spies.fallbackStream).toHaveBeenCalledTimes(1);
    expect(spies.fallbackVoice).toHaveBeenCalled();
    expect(events.filter((event) => event.event === 'line').length).toBeGreaterThan(4);
    expect(events.find((event) => event.event === 'done')).toBeTruthy();
  });

  it('fails over when the primary produces no first token in time', async () => {
    spies.primaryStream.mockImplementation(async () => ({
      text: (async function* silent() {
        await new Promise((resolve) => setTimeout(resolve, 10_000));
      })(),
      usage: Promise.resolve({ promptTokens: 0, completionTokens: 0 })
    }));
    spies.primaryVoice.mockResolvedValue({
      audio: new Uint8Array([1]),
      mimeType: 'audio/mpeg',
      words: [],
      durationMs: 10
    });

    vi.useFakeTimers();

    const run = (async () => {
      const events = [];

      for await (const event of streamLessonVideo({
        organizationId: 'org-1',
        userId: 'user-1',
        courseId: 'course-1',
        lessonId: 'lesson-1',
        lessonTitle: 'Title',
        courseTitle: 'Course',
        language: 'en',
        force: false,
        selfHosted: false
      })) {
        events.push(event);
      }

      return events;
    })();

    await vi.advanceTimersByTimeAsync(3_500);
    const events = await run;
    vi.useRealTimers();

    expect(spies.fallbackStream).toHaveBeenCalledTimes(1);
    expect(events.find((event) => event.event === 'done')).toBeTruthy();
  });
});

describe('public API scope for the lesson video route', () => {
  it('makes generation a course write and reads a course read', () => {
    const path = '/public-api/v1/courses/course-1/lessons/lesson-1/video';

    expect(getPublicApiRouteScope('POST', path)).toBe('course:write');
    expect(getPublicApiRouteScope('GET', path)).toBe('course:read');
  });
});
