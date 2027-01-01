import { existsSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Step = { status: string; result?: Record<string, unknown> | null; attempt?: number };

const state = vi.hoisted(() => ({
  steps: new Map<string, Step>(),
  transcripts: [] as Record<string, unknown>[],
  jobUpdates: [] as Record<string, unknown>[],
  uploads: [] as string[],
  downloads: [] as string[],
  cancelRequested: false,
  failUpload: false,
  charges: [] as Record<string, unknown>[],
  affordable: true,
  probeSeconds: 7_200 as number | null,
  affordabilityChecks: [] as unknown[],
  jobKind: 'pipeline' as string,
  assetDurationSeconds: null as number | null,
  assetUpdates: [] as Record<string, unknown>[],
  events: [] as string[],
  env: {} as Record<string, string | undefined>
}));

vi.mock('@cio/core/services/transcription/transcription-minutes', () => ({
  canAffordTranscription: async (orgId: string, durationSeconds: number, mediaJobId?: string) => {
    state.affordabilityChecks.push({ orgId, durationSeconds, mediaJobId });

    return state.affordable;
  },
  chargeTranscriptionRun: async (input: Record<string, unknown>) => {
    state.events.push('charge');
    state.charges.push(input);
  }
}));

vi.mock('../../config/env', () => ({ env: state.env }));

vi.mock('@cio/db/queries', () => ({
  getJobStep: async (_domain: string, _runId: string, stepKey: string) => state.steps.get(stepKey) ?? null,
  upsertJobStep: async (input: { stepKey: string; status: string; result?: Record<string, unknown> }) => {
    state.steps.set(input.stepKey, { status: input.status, result: input.result ?? null });
  },
  getMediaJobById: async () => ({ warnings: [], costCents: 0, kind: state.jobKind }),
  getAssetById: async () => ({ durationSeconds: state.assetDurationSeconds }),
  updateAsset: async (_id: string, _orgId: string, patch: Record<string, unknown>) => {
    state.assetUpdates.push(patch);
  },
  updateMediaJob: async (_id: string, patch: Record<string, unknown>) => {
    state.jobUpdates.push(patch);
  },
  upsertMediaTranscript: async (row: Record<string, unknown>) => {
    state.events.push('transcript');
    state.transcripts.push(row);
  }
}));

vi.mock('../../utils/storage', () => ({
  videosBucket: () => 'videos',
  downloadObjectToTempFile: async () => {
    const { writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { default: nodePath } = await import('node:path');
    const localPath = nodePath.join(tmpdir(), `transcribe-audio-test-${state.downloads.length}.mp3`);
    await writeFile(localPath, Buffer.from('mp3 bytes'));
    state.downloads.push(localPath);

    return localPath;
  },
  presignObjectUrl: async (_bucket: string, key: string) => `https://media.test/${key}`,
  safeUnlink: async (filePath?: string) => {
    const { rm } = await import('node:fs/promises');
    if (filePath) await rm(filePath, { force: true });
  },
  uploadBufferToBucket: async (bucket: string, key: string) => {
    if (state.failUpload) throw new Error('storage down');

    state.events.push('vtt');
    state.uploads.push(`${bucket}/${key}`);
  }
}));

vi.mock('../../utils/ffmpeg', () => ({
  ffprobeJson: async () => ({ streams: [], format: { duration: String(state.probeSeconds ?? '') } })
}));

vi.mock('../../utils/cancel', () => ({
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  throwIfCancelRequested: async () => {
    state.events.push('cancel-check');
    if (state.cancelRequested) throw new Error('canceled');
  }
}));

import { processTranscribeAudio } from './transcribe-audio';

const payload = {
  mediaJobId: '11111111-1111-4111-8111-111111111111',
  assetId: '22222222-2222-4222-8222-222222222222',
  storageKey: 'asset/audio.mp3',
  actorContext: {
    organizationId: '33333333-3333-4333-8333-333333333333',
    userId: '44444444-4444-4444-8444-444444444444'
  }
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const completedTranscript = {
  id: 'tr-1',
  status: 'completed',
  text: 'Welcome to the course.',
  language_code: 'en',
  audio_duration: 7_200,
  words: [
    { text: 'Welcome', start: 400, end: 800 },
    { text: 'to', start: 800, end: 950 },
    { text: 'the', start: 950, end: 1_100 },
    { text: 'course.', start: 1_100, end: 1_700 }
  ]
};

function methods(fetchMock: ReturnType<typeof vi.fn>): string[] {
  const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];

  return calls.map(([, init]) => init.method ?? 'GET');
}

function isPost(init?: RequestInit): boolean {
  return init?.method === 'POST';
}

function respond(url: string, init: RequestInit | undefined, transcript: unknown): Response {
  if (url.endsWith('/v2/upload')) return jsonResponse({ upload_url: 'https://cdn.assemblyai.com/upload/abc' });
  if (isPost(init)) return jsonResponse({ id: 'tr-1', status: 'queued' });

  return jsonResponse(transcript);
}

beforeEach(() => {
  state.steps.clear();
  state.transcripts.length = 0;
  state.jobUpdates.length = 0;
  state.uploads.length = 0;
  state.downloads.length = 0;
  state.cancelRequested = false;
  state.failUpload = false;
  state.charges.length = 0;
  state.affordable = true;
  state.probeSeconds = 7_200;
  state.affordabilityChecks.length = 0;
  state.jobKind = 'pipeline';
  state.assetDurationSeconds = null;
  state.assetUpdates.length = 0;
  state.events.length = 0;
  for (const key of Object.keys(state.env)) delete state.env[key];
  state.env.ASSEMBLYAI_API_KEY = 'aai-key';
  state.steps.set('extract-audio', {
    status: 'completed',
    result: { bucket: 'videos', key: 'audio/asset/job.mp3', fileSizeBytes: 60 * 1024 * 1024 }
  });
  vi.unstubAllGlobals();
});

describe('processTranscribeAudio with AssemblyAI', () => {
  it('checks the minutes the measured audio needs, not the duration the uploader claimed', async () => {
    state.steps.set('probe-metadata', { status: 'completed', result: { durationSeconds: 1 } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript))
    );

    await processTranscribeAudio(payload);

    expect(state.affordabilityChecks).toEqual([
      { orgId: payload.actorContext.organizationId, durationSeconds: 7_200, mediaJobId: payload.mediaJobId }
    ]);
  });

  it('falls back to the stored duration when the audio cannot be probed', async () => {
    state.probeSeconds = null;
    state.steps.set('probe-metadata', { status: 'completed', result: { durationSeconds: 600 } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript))
    );

    await processTranscribeAudio(payload);

    expect(state.affordabilityChecks).toEqual([
      { orgId: payload.actorContext.organizationId, durationSeconds: 600, mediaJobId: payload.mediaJobId }
    ]);
  });

  it('fails a requested run instead of billing one minute when the length is unknown', async () => {
    state.jobKind = 'transcription';
    state.probeSeconds = null;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    await processTranscribeAudio(payload);

    expect(state.affordabilityChecks).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.charges).toEqual([]);
    expect(state.jobUpdates.at(-1)).toMatchObject({
      status: 'failed',
      error: { code: 'TRANSCRIPTION_DURATION_UNKNOWN' }
    });
  });

  it('falls back to the asset duration for a manual run whose audio cannot be probed', async () => {
    state.jobKind = 'transcription';
    state.probeSeconds = null;
    state.assetDurationSeconds = 10_800;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript))
    );

    await processTranscribeAudio(payload);

    expect(state.affordabilityChecks).toEqual([
      { orgId: payload.actorContext.organizationId, durationSeconds: 10_800, mediaJobId: payload.mediaJobId }
    ]);
  });

  it('stores the measured length on the asset', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript))
    );

    await processTranscribeAudio(payload);

    expect(state.assetUpdates).toEqual([{ durationSeconds: 7_200 }]);
  });

  it('fails a requested run when the account has no minutes left', async () => {
    state.jobKind = 'transcription';
    state.affordable = false;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    await processTranscribeAudio(payload);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.charges).toEqual([]);
    expect(state.steps.get('transcribe-audio')?.status).toBe('failed');
    expect(state.jobUpdates.at(-1)).toMatchObject({
      status: 'failed',
      error: { code: 'TRANSCRIPTION_MINUTES_EXHAUSTED' }
    });
  });

  it('skips the provider and charges nothing when the account has no minutes left', async () => {
    state.affordable = false;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    const result = await processTranscribeAudio(payload);

    expect(result.provider).toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.charges).toEqual([]);
    expect(state.transcripts).toEqual([]);
    expect(state.steps.get('transcribe-audio')?.status).toBe('completed');
  });

  it('transcribes audio past the Whisper size cap and stores the transcript', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    const result = await processTranscribeAudio(payload);

    expect(result.provider).toBe('assemblyai');
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toMatch(/\/v2\/upload$/);
    const submitCall = calls.find(([url, init]) => url.endsWith('/v2/transcript') && isPost(init));
    expect(JSON.parse(submitCall?.[1].body as string).audio_url).toBe('https://cdn.assemblyai.com/upload/abc');
    expect(state.downloads).toHaveLength(1);
    expect(existsSync(state.downloads[0])).toBe(false);
    expect(state.transcripts).toHaveLength(1);
    expect(state.transcripts[0]).toMatchObject({
      provider: 'assemblyai',
      model: 'assemblyai-stt-3-7',
      language: 'en',
      durationSeconds: 7_200,
      costCents: 42,
      vttBucket: 'videos'
    });
    expect(state.uploads).toEqual([`videos/transcripts/${payload.assetId}/${payload.mediaJobId}.vtt`]);
    expect(state.steps.get('assemblyai-submit')).toMatchObject({
      status: 'completed',
      result: { transcriptId: 'tr-1' }
    });
    expect(state.steps.get('transcribe-audio')?.status).toBe('completed');
    expect(state.jobUpdates.at(-1)).toMatchObject({ status: 'completed', stage: 'done', costCents: 42 });
    expect(state.charges).toEqual([
      {
        mediaJobId: payload.mediaJobId,
        orgId: payload.actorContext.organizationId,
        assetId: payload.assetId,
        triggeredBy: payload.actorContext.userId,
        durationSeconds: 7_200
      }
    ]);
  });

  it('stores the speech model AssemblyAI reports having used', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        respond(url, init, { ...completedTranscript, speech_model_used: 'universal-2' })
      )
    );

    await processTranscribeAudio(payload);

    expect(state.transcripts[0]).toMatchObject({ model: 'universal-2' });
  });

  it('keeps the job row fresh while the audio uploads', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

    try {
      let finishUpload: (response: Response) => void = () => {};
      const uploadResponse = new Promise<Response>((resolve) => {
        finishUpload = resolve;
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) =>
          url.endsWith('/v2/upload') ? uploadResponse : respond(url, init, completedTranscript)
        )
      );

      const running = processTranscribeAudio(payload);
      await vi.waitFor(() => expect(state.downloads).toHaveLength(1));
      const updatesBefore = state.jobUpdates.length;

      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
      finishUpload(jsonResponse({ upload_url: 'https://cdn.assemblyai.com/upload/abc' }));
      await running;

      const heartbeats = state.jobUpdates.slice(updatesBefore).filter((patch) => Object.keys(patch).length === 0);
      expect(heartbeats.length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('resumes the stored transcript id instead of submitting the audio again', async () => {
    state.steps.set('assemblyai-submit', { status: 'completed', result: { transcriptId: 'tr-1' } });
    const fetchMock = vi.fn(async () => jsonResponse(completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    await processTranscribeAudio(payload);

    expect(methods(fetchMock)).toEqual(['GET', 'DELETE']);
    expect(state.downloads).toHaveLength(0);
    expect(state.transcripts).toHaveLength(1);
  });

  it('deletes the transcript and its audio from AssemblyAI once the transcript is saved', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    await processTranscribeAudio(payload);

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    const lastCall = calls.at(-1)!;
    expect(lastCall[0]).toMatch(/\/v2\/transcript\/tr-1$/);
    expect(lastCall[1].method).toBe('DELETE');
    expect(state.transcripts).toHaveLength(1);
    expect(state.jobUpdates.at(-1)).toMatchObject({ status: 'completed' });
  });

  it('still completes the job when the delete fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        init?.method === 'DELETE' ? jsonResponse({ error: 'busy' }, 503) : respond(url, init, completedTranscript)
      )
    );

    const result = await processTranscribeAudio(payload);

    expect(result.provider).toBe('assemblyai');
    expect(state.transcripts).toHaveLength(1);
    expect(state.steps.get('transcribe-audio')?.status).toBe('completed');
  });

  it('repeats the delete when a retry finds the step already completed', async () => {
    state.steps.set('transcribe-audio', {
      status: 'completed',
      result: { provider: 'assemblyai', text: 'Welcome to the course.' }
    });
    state.steps.set('assemblyai-submit', { status: 'completed', result: { transcriptId: 'tr-1' } });
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-1', status: 'completed' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await processTranscribeAudio(payload);

    expect(result.provider).toBe('assemblyai');
    expect(methods(fetchMock)).toEqual(['DELETE']);
    expect(state.transcripts).toHaveLength(0);
    expect(state.charges).toHaveLength(0);
  });

  it('keeps the transcript at AssemblyAI when saving the captions fails', async () => {
    state.failUpload = true;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript));
    vi.stubGlobal('fetch', fetchMock);

    await expect(processTranscribeAudio(payload)).rejects.toThrow('storage down');

    expect(methods(fetchMock)).not.toContain('DELETE');
    expect(state.charges).toHaveLength(0);
  });

  it('saves the VTT and transcript before charging the minutes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => respond(url, init, completedTranscript))
    );

    await processTranscribeAudio(payload);

    expect(state.events.filter((event) => event !== 'cancel-check')).toEqual(['vtt', 'transcript', 'charge']);
  });

  it('keeps a paid transcript when a cancel arrives after the provider returned', async () => {
    state.steps.set('assemblyai-submit', { status: 'completed', result: { transcriptId: 'tr-1' } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        state.cancelRequested = true;

        return jsonResponse(completedTranscript);
      })
    );

    await processTranscribeAudio(payload);

    expect(state.transcripts).toHaveLength(1);
    expect(state.charges).toHaveLength(1);
  });

  it('forgets a transcript AssemblyAI failed so the retry submits afresh', async () => {
    const failedFetch = vi.fn(async (url: string, init?: RequestInit) =>
      respond(url, init, { id: 'tr-1', status: 'error', error: 'Audio file is corrupt' })
    );
    vi.stubGlobal('fetch', failedFetch);

    await expect(processTranscribeAudio(payload)).rejects.toThrow(/Audio file is corrupt/);

    expect(state.steps.get('assemblyai-submit')?.status).toBe('failed');
    expect(state.steps.get('transcribe-audio')?.status).toBe('failed');
    expect(methods(failedFetch)).toContain('DELETE');
    expect(state.transcripts).toHaveLength(0);
    expect(state.charges).toHaveLength(0);
  });

  it('keeps the stored transcript id when polling fails for another reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        url.endsWith('/v2/upload') || isPost(init) ? respond(url, init, null) : jsonResponse({ error: 'busy' }, 503)
      )
    );

    await expect(processTranscribeAudio(payload)).rejects.toThrow(/503/);

    expect(state.steps.get('assemblyai-submit')?.status).toBe('completed');
  });

  it('stops polling when the job is canceled', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(completedTranscript));
    vi.stubGlobal('fetch', fetchMock);
    state.steps.set('assemblyai-submit', { status: 'completed', result: { transcriptId: 'tr-1' } });
    state.cancelRequested = true;

    await expect(processTranscribeAudio(payload)).rejects.toThrow('canceled');

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('processTranscribeAudio without a provider key', () => {
  it('completes the job as skipped with a warning', async () => {
    delete state.env.ASSEMBLYAI_API_KEY;

    const result = await processTranscribeAudio(payload);

    expect(result.provider).toBe('skipped');
    expect(state.jobUpdates.at(-1)).toMatchObject({ status: 'completed', stage: 'done' });
    const warnings = state.jobUpdates.map((patch) => patch.warnings).filter(Boolean);
    expect(warnings).toEqual([['transcription-skipped-no-assemblyai-key']]);
  });
});
