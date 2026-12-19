import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  clips: [] as Record<string, unknown>[]
}));

const spies = vi.hoisted(() => ({
  saveLessonVideo: vi.fn(),
  saveLessonVideoClips: vi.fn(),
  recordTokenUsage: vi.fn(),
  recordFlatCostUnits: vi.fn(),
  enforceTokenBalance: vi.fn(),
  synthesize: vi.fn(),
  streamText: vi.fn()
}));

vi.mock('@cio/db/queries/lesson-video', () => ({
  getLessonVideoByHash: vi.fn(async (input: { contentHash: string; language: string; scriptVersion: string }) => {
    if (!store.row) return null;
    const row = store.row;

    if (
      row.contentHash === input.contentHash &&
      row.language === input.language &&
      row.scriptVersion === input.scriptVersion
    ) {
      return row;
    }

    return null;
  }),
  listLessonVideoClips: vi.fn(async () => store.clips),
  saveLessonVideo: spies.saveLessonVideo,
  saveLessonVideoClips: spies.saveLessonVideoClips
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: spies.enforceTokenBalance,
  recordTokenUsage: spies.recordTokenUsage,
  recordFlatCostUnits: spies.recordFlatCostUnits
}));

vi.mock('@api/services/lesson-video/source', () => ({
  buildLessonVideoSource: vi.fn(async () => ({ text: 'Photosynthesis lesson text', hash: 'hash-1' }))
}));

vi.mock('@api/services/lesson-video/config', () => ({
  LESSON_VIDEO_TTS_MODEL_LABEL: 'lesson-video-tts',
  isSelfHosted: () => false,
  getLessonVideoConfig: () => ({
    scriptVersion: '1',
    ttsUnitsPerThousandChars: 24_000,
    ttsVoiceId: 'voice-1',
    llm: {
      primary: {
        id: 'cerebras',
        model: 'gpt-oss-120b',
        streamText: spies.streamText
      },
      fallback: null
    },
    voice: {
      primary: { id: 'speechify', model: 'simba-3.5', synthesize: spies.synthesize },
      fallback: null
    }
  })
}));

import { streamLessonVideo, type LessonVideoEvent } from '@api/services/lesson-video/generate';

const steps = [
  {
    say: 'Photosynthesis is how green plants make their own food using sunlight.',
    actions: [{ op: 'write', id: 'a1', text: 'Photosynthesis', role: 'heading', at: 'Photosynthesis' }]
  },
  {
    say: 'Inside the leaf, chlorophyll captures energy from the sunlight every day.',
    actions: [{ op: 'sketch', id: 'a2', icon: 'leaf', label: 'leaf', at: 'chlorophyll' }]
  },
  {
    say: 'The plant takes in carbon dioxide from the air and water from the soil.',
    actions: [{ op: 'write', id: 'b1', text: 'CO2 + H2O', role: 'formula', at: 'carbon' }]
  },
  {
    say: 'Light energy turns those ingredients into glucose and releases oxygen gas.',
    actions: [{ op: 'arrow', from: 'b1', to: 'b1', label: null, at: 'glucose' }]
  },
  {
    say: 'So photosynthesis feeds the plant and fills the air we breathe too.',
    actions: [{ op: 'mark', target: 'b1', shape: 'highlight', at: 'breathe' }]
  },
  { say: 'That is why every food chain on Earth begins with this one reaction.', actions: [] }
];

function scriptDocument(): string {
  return JSON.stringify({
    title: 'Photosynthesis',
    scenes: [
      { layout: 'title', heading: null, kind: null, n: null, steps: steps.slice(0, 2) },
      { layout: 'formula', heading: 'The reaction', kind: null, n: null, steps: steps.slice(2, 4) },
      { layout: 'bullets', heading: 'Why it matters', kind: null, n: null, steps: steps.slice(4, 6) }
    ]
  });
}

function fakeLlm() {
  spies.streamText.mockImplementation(async () => {
    const document = scriptDocument();

    return {
      text: (async function* stream() {
        for (let index = 0; index < document.length; index += 37) yield document.slice(index, index + 37);
      })(),
      usage: Promise.resolve({ promptTokens: 1_200, completionTokens: 900 })
    };
  });
}

function fakeVoice() {
  spies.synthesize.mockImplementation(async ({ text }: { text: string }) => ({
    audio: new Uint8Array([1, 2, 3]),
    mimeType: 'audio/mpeg',
    words: [{ w: text.split(' ')[0], cs: 0, ce: 5, t0: 0, t1: 400 }],
    durationMs: 2_400
  }));
}

async function collect() {
  const events: LessonVideoEvent[] = [];

  for await (const event of streamLessonVideo({
    organizationId: 'org-1',
    userId: 'user-1',
    courseId: 'course-1',
    lessonId: 'lesson-1',
    lessonTitle: 'Photosynthesis',
    courseTitle: 'Biology',
    language: 'en',
    force: false,
    selfHosted: false
  })) {
    events.push(event);
  }

  return events;
}

describe('lesson video generation and credits', () => {
  beforeEach(() => {
    store.row = null;
    store.clips = [];
    vi.clearAllMocks();
    fakeLlm();
    fakeVoice();
    spies.enforceTokenBalance.mockResolvedValue({ remaining: 100_000 });
    spies.saveLessonVideo.mockImplementation(async (input: Record<string, unknown>) => {
      store.row = { id: 'video-1', createdAt: '2026-12-19T00:00:00.000Z', narrationCharacters: 400, ...input };

      return store.row;
    });
    spies.saveLessonVideoClips.mockImplementation(async (_videoId: string, clips: Record<string, unknown>[]) => {
      store.clips = clips.map((clip, index) => ({ id: `clip-${index}`, ...clip }));
    });
  });

  it('generates once, streams narration clips and charges the org once', async () => {
    const events = await collect();

    const lineEvents = events.filter((event) => event.event === 'line');
    const clipEvents = events.filter((event) => event.event === 'clip');
    const done = events.find((event) => event.event === 'done');

    expect(lineEvents.length).toBeGreaterThan(10);
    expect(clipEvents).toHaveLength(6);
    expect(done?.data).toMatchObject({ cached: false, videoId: 'video-1' });

    expect(spies.saveLessonVideo).toHaveBeenCalledTimes(1);
    expect(spies.saveLessonVideoClips).toHaveBeenCalledTimes(1);
    expect(spies.recordTokenUsage).toHaveBeenCalledTimes(1);
    expect(spies.recordFlatCostUnits).toHaveBeenCalledTimes(1);

    const [orgId, userId, courseId, costUnits, model] = spies.recordFlatCostUnits.mock.calls[0];
    expect({ orgId, userId, courseId, model }).toEqual({
      orgId: 'org-1',
      userId: 'user-1',
      courseId: 'course-1',
      model: 'lesson-video-tts'
    });
    expect(costUnits).toBeGreaterThan(0);
  });

  it('replays a cached script without calling the model or charging again', async () => {
    await collect();
    spies.recordTokenUsage.mockClear();
    spies.recordFlatCostUnits.mockClear();
    spies.streamText.mockClear();
    spies.synthesize.mockClear();

    const replay = await collect();
    const done = replay.find((event) => event.event === 'done');

    expect(spies.streamText).not.toHaveBeenCalled();
    expect(spies.synthesize).not.toHaveBeenCalled();
    expect(spies.recordTokenUsage).not.toHaveBeenCalled();
    expect(spies.recordFlatCostUnits).not.toHaveBeenCalled();
    expect(spies.saveLessonVideo).toHaveBeenCalledTimes(1);
    expect(done?.data).toMatchObject({ cached: true, costUnits: 0 });
    expect(replay.filter((event) => event.event === 'clip')).toHaveLength(6);
  });

  it('generates and charges again when the caller asks for a fresh script', async () => {
    await collect();
    spies.recordTokenUsage.mockClear();
    spies.streamText.mockClear();

    const events: LessonVideoEvent[] = [];

    for await (const event of streamLessonVideo({
      organizationId: 'org-1',
      userId: 'user-1',
      courseId: 'course-1',
      lessonId: 'lesson-1',
      lessonTitle: 'Photosynthesis',
      courseTitle: 'Biology',
      language: 'en',
      force: true,
      selfHosted: false
    })) {
      events.push(event);
    }

    expect(spies.streamText).toHaveBeenCalledTimes(1);
    expect(spies.recordTokenUsage).toHaveBeenCalledTimes(1);
    expect(events.find((event) => event.event === 'done')?.data).toMatchObject({ cached: false });
  });

  it('bills nothing on a self-hosted instance', async () => {
    const events: LessonVideoEvent[] = [];

    for await (const event of streamLessonVideo({
      organizationId: 'org-1',
      userId: 'user-1',
      courseId: 'course-1',
      lessonId: 'lesson-1',
      lessonTitle: 'Photosynthesis',
      courseTitle: 'Biology',
      language: 'en',
      force: false,
      selfHosted: true
    })) {
      events.push(event);
    }

    expect(spies.recordTokenUsage).not.toHaveBeenCalled();
    expect(spies.recordFlatCostUnits).not.toHaveBeenCalled();
    expect(events.find((event) => event.event === 'done')).toBeTruthy();
  });
});
