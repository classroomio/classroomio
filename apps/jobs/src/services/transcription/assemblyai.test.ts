import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AssemblyAiError,
  assemblyAiCostCents,
  assemblyAiWordsToSegments,
  deleteAssemblyAiTranscript,
  parseAssemblyAiSpeechModels,
  submitAssemblyAiTranscript,
  uploadAssemblyAiAudio,
  waitForAssemblyAiTranscript,
  type AssemblyAiTranscript
} from './assemblyai';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function word(text: string, startMs: number, endMs: number) {
  return { text, start: startMs, end: endMs };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('submitAssemblyAiTranscript', () => {
  it('posts the audio url with the raw key, speech models and language detection', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-1', status: 'queued' }));
    vi.stubGlobal('fetch', fetchMock);

    const id = await submitAssemblyAiTranscript({
      apiKey: 'key-123',
      audioUrl: 'https://storage.test/audio.mp3?sig=1',
      speechModels: ['assemblyai-stt-3-7', 'universal-2']
    });

    expect(id).toBe('tr-1');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.assemblyai.com/v2/transcript');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('key-123');
    expect(JSON.parse(init.body as string)).toEqual({
      audio_url: 'https://storage.test/audio.mp3?sig=1',
      speech_models: ['assemblyai-stt-3-7', 'universal-2'],
      language_detection: true
    });
  });

  it('uses a custom base url without a doubled slash', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-2', status: 'queued' }));
    vi.stubGlobal('fetch', fetchMock);

    await submitAssemblyAiTranscript({
      apiKey: 'k',
      baseUrl: 'https://api.eu.assemblyai.com/',
      audioUrl: 'https://storage.test/a.mp3'
    });

    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://api.eu.assemblyai.com/v2/transcript');
  });

  it('falls back to the default origin when the base url is an empty string', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-3', status: 'queued' }));
    vi.stubGlobal('fetch', fetchMock);

    await submitAssemblyAiTranscript({ apiKey: 'k', baseUrl: '', audioUrl: 'https://storage.test/a.mp3' });

    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://api.assemblyai.com/v2/transcript');
  });

  it('gives every request a deadline that also covers reading the body', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-4', status: 'queued' }));
    vi.stubGlobal('fetch', fetchMock);

    await submitAssemblyAiTranscript({ apiKey: 'k', audioUrl: 'https://x.test/a.mp3' });

    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('reports a request that is aborted by its deadline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const reason = (init.signal as AbortSignal).reason ?? new DOMException('timed out', 'TimeoutError');
        throw reason;
      })
    );

    await expect(submitAssemblyAiTranscript({ apiKey: 'k', audioUrl: 'https://x.test/a.mp3' })).rejects.toThrow(
      /AssemblyAI request failed/
    );
  });

  it('surfaces the API error text and status', async () => {
    const message = 'Your current account balance is negative. Please top up to continue using the API.';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: message }, 402))
    );

    const failure = await submitAssemblyAiTranscript({ apiKey: 'k', audioUrl: 'https://x.test/a.mp3' }).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(AssemblyAiError);
    expect((failure as AssemblyAiError).status).toBe(402);
    expect((failure as AssemblyAiError).message).toContain(message);
  });

  it('wraps a network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      })
    );

    await expect(submitAssemblyAiTranscript({ apiKey: 'k', audioUrl: 'https://x.test/a.mp3' })).rejects.toThrow(
      /AssemblyAI request failed: fetch failed/
    );
  });
});

describe('uploadAssemblyAiAudio', () => {
  it('posts the raw bytes as octet-stream and returns the upload url', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ upload_url: 'https://cdn.assemblyai.com/upload/abc' }));
    vi.stubGlobal('fetch', fetchMock);
    const audio = new Blob([new Uint8Array([1, 2, 3])]);

    const uploadUrl = await uploadAssemblyAiAudio({ apiKey: 'key-123', audio });

    expect(uploadUrl).toBe('https://cdn.assemblyai.com/upload/abc');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.assemblyai.com/v2/upload');
    expect(init.body).toBe(audio);
    expect(init.headers).toMatchObject({ authorization: 'key-123', 'content-type': 'application/octet-stream' });
  });
});

describe('deleteAssemblyAiTranscript', () => {
  it('sends a DELETE with the raw key for the transcript', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-1', status: 'completed' }));
    vi.stubGlobal('fetch', fetchMock);

    await deleteAssemblyAiTranscript({ apiKey: 'key-123', transcriptId: 'tr-1' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.assemblyai.com/v2/transcript/tr-1');
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>).authorization).toBe('key-123');
  });

  it('treats a transcript that is already gone as deleted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'Transcript not found' }, 404))
    );

    await expect(deleteAssemblyAiTranscript({ apiKey: 'key', transcriptId: 'tr-1' })).resolves.toBeUndefined();
  });

  it('throws on any other failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'busy' }, 503))
    );

    await expect(deleteAssemblyAiTranscript({ apiKey: 'key', transcriptId: 'tr-1' })).rejects.toThrow(/503/);
  });
});

describe('waitForAssemblyAiTranscript', () => {
  function stubStatuses(statuses: Partial<AssemblyAiTranscript>[]) {
    const queue = [...statuses];
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'tr-1', ...queue.shift() }));
    vi.stubGlobal('fetch', fetchMock);

    return fetchMock;
  }

  it('polls until the transcript completes', async () => {
    const fetchMock = stubStatuses([
      { status: 'queued' },
      { status: 'processing' },
      { status: 'completed', text: 'hello' }
    ]);
    const sleep = vi.fn(async () => undefined);
    const onPoll = vi.fn(async () => undefined);

    const transcript = await waitForAssemblyAiTranscript({
      apiKey: 'k',
      transcriptId: 'tr-1',
      pollIntervalMs: 3_000,
      sleep,
      onPoll
    });

    expect(transcript.text).toBe('hello');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(3_000);
    expect(onPoll).toHaveBeenCalledTimes(3);
  });

  it('marks an AssemblyAI error status as a failed transcript', async () => {
    stubStatuses([{ status: 'error', error: 'Download error, unable to download' }]);

    const failure = await waitForAssemblyAiTranscript({
      apiKey: 'k',
      transcriptId: 'tr-1',
      sleep: async () => undefined
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AssemblyAiError);
    expect((failure as AssemblyAiError).transcriptFailed).toBe(true);
    expect((failure as AssemblyAiError).message).toContain('Download error, unable to download');
  });

  it('gives up once the deadline passes without marking the transcript failed', async () => {
    stubStatuses([{ status: 'processing' }, { status: 'processing' }, { status: 'processing' }]);
    let clock = 0;

    const failure = await waitForAssemblyAiTranscript({
      apiKey: 'k',
      transcriptId: 'tr-1',
      pollIntervalMs: 3_000,
      timeoutMs: 5_000,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      }
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AssemblyAiError);
    expect((failure as AssemblyAiError).transcriptFailed).toBe(false);
    expect((failure as AssemblyAiError).message).toMatch(/still processing/);
  });

  it('stops polling when the poll hook throws', async () => {
    const fetchMock = stubStatuses([{ status: 'processing' }]);

    await expect(
      waitForAssemblyAiTranscript({
        apiKey: 'k',
        transcriptId: 'tr-1',
        sleep: async () => undefined,
        onPoll: async () => {
          throw new Error('canceled');
        }
      })
    ).rejects.toThrow('canceled');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('assemblyAiWordsToSegments', () => {
  it('converts milliseconds to seconds and ends cues at sentence ends', () => {
    const segments = assemblyAiWordsToSegments([
      word('Welcome', 400, 800),
      word('to', 800, 950),
      word('the', 950, 1_100),
      word('course.', 1_100, 1_700),
      word('Today', 1_800, 2_200),
      word('we', 2_200, 2_400),
      word('build', 2_400, 2_800),
      word('a', 2_800, 2_900),
      word('classroom.', 2_900, 3_600)
    ]);

    expect(segments).toEqual([
      { start: 0.4, end: 1.7, text: 'Welcome to the course.' },
      { start: 1.8, end: 3.6, text: 'Today we build a classroom.' }
    ]);
  });

  it('breaks a long unpunctuated run at the duration limit', () => {
    const words = Array.from({ length: 40 }, (_, index) => word('word', index * 500, index * 500 + 400));

    const segments = assemblyAiWordsToSegments(words);

    expect(segments.length).toBeGreaterThan(2);
    for (const segment of segments) expect(segment.end - segment.start).toBeLessThanOrEqual(7.5);
  });

  it('breaks at a long pause', () => {
    const segments = assemblyAiWordsToSegments([word('first', 0, 400), word('second', 5_000, 5_400)]);

    expect(segments).toEqual([
      { start: 0, end: 0.4, text: 'first' },
      { start: 5, end: 5.4, text: 'second' }
    ]);
  });

  it('returns nothing for no words', () => {
    expect(assemblyAiWordsToSegments([])).toEqual([]);
  });
});

describe('assemblyAiCostCents', () => {
  it('rounds the STT-3.7 rate up to whole cents', () => {
    expect(assemblyAiCostCents(0)).toBe(0);
    expect(assemblyAiCostCents(3_600)).toBe(21);
    expect(assemblyAiCostCents(60)).toBe(1);
  });
});

describe('parseAssemblyAiSpeechModels', () => {
  it('splits a comma list and trims it', () => {
    expect(parseAssemblyAiSpeechModels(' universal-2 , assemblyai-stt-3-7 ')).toEqual([
      'universal-2',
      'assemblyai-stt-3-7'
    ]);
  });

  it('falls back to the default order', () => {
    expect(parseAssemblyAiSpeechModels(undefined)).toEqual(['assemblyai-stt-3-7', 'universal-2']);
    expect(parseAssemblyAiSpeechModels(' , ')).toEqual(['assemblyai-stt-3-7', 'universal-2']);
  });
});
