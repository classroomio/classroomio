export const ASSEMBLYAI_DEFAULT_BASE_URL = 'https://api.assemblyai.com';
export const ASSEMBLYAI_DEFAULT_SPEECH_MODELS = ['assemblyai-stt-3-7', 'universal-2'];
export const ASSEMBLYAI_POLL_INTERVAL_MS = 3_000;
export const ASSEMBLYAI_POLL_TIMEOUT_MS = 30 * 60 * 1_000;
export const ASSEMBLYAI_REQUEST_TIMEOUT_MS = 60 * 1_000;
export const ASSEMBLYAI_UPLOAD_TIMEOUT_MS = 15 * 60 * 1_000;
export const ASSEMBLYAI_COST_CENTS_PER_MINUTE = 0.35;

const SEGMENT_MAX_SECONDS = 7;
const SEGMENT_MAX_CHARS = 90;
const SEGMENT_MIN_CHARS_BEFORE_SENTENCE_BREAK = 20;
const SEGMENT_GAP_BREAK_SECONDS = 1.5;
const SENTENCE_END = /[.!?…]["')\]]?$/;

export interface TranscriptionSegment {
  start: number;
  end: number;
  text: string;
}

export interface AssemblyAiWord {
  text: string;
  start: number;
  end: number;
}

export interface AssemblyAiTranscript {
  id: string;
  status: 'queued' | 'processing' | 'completed' | 'error';
  error?: string | null;
  text?: string | null;
  words?: AssemblyAiWord[] | null;
  language_code?: string | null;
  audio_duration?: number | null;
  speech_model_used?: string | null;
}

export interface AssemblyAiRequestOptions {
  apiKey: string;
  baseUrl?: string;
}

export class AssemblyAiError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly transcriptFailed = false
  ) {
    super(message);
    this.name = 'AssemblyAiError';
  }
}

function endpoint(baseUrl: string | undefined, pathname: string): string {
  return `${(baseUrl || ASSEMBLYAI_DEFAULT_BASE_URL).replace(/\/+$/, '')}${pathname}`;
}

function parseErrorField(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { error?: unknown };

    return typeof parsed.error === 'string' && parsed.error ? parsed.error : undefined;
  } catch {
    return undefined;
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  const body = await response.text().catch(() => '');

  return parseErrorField(body) ?? (body.slice(0, 300) || response.statusText);
}

async function request<T>(
  options: AssemblyAiRequestOptions,
  pathname: string,
  init: RequestInit,
  timeoutMs = ASSEMBLYAI_REQUEST_TIMEOUT_MS
): Promise<T> {
  try {
    const response = await fetch(endpoint(options.baseUrl, pathname), {
      ...init,
      headers: { 'content-type': 'application/json', ...init.headers, authorization: options.apiKey },
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!response.ok) {
      const message = await readErrorMessage(response);
      throw new AssemblyAiError(`AssemblyAI ${response.status}: ${message}`, response.status);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof AssemblyAiError) throw error;

    const reason = error instanceof Error ? error.message : String(error);
    throw new AssemblyAiError(`AssemblyAI request failed: ${reason}`, null);
  }
}

/**
 * Sends the audio bytes to AssemblyAI and returns the private URL to transcribe. Uploading means AssemblyAI
 * never has to reach the worker's object storage, which a self-hosted deployment often keeps private.
 */
export async function uploadAssemblyAiAudio(options: AssemblyAiRequestOptions & { audio: Blob }): Promise<string> {
  const uploaded = await request<{ upload_url: string }>(
    options,
    '/v2/upload',
    { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: options.audio },
    ASSEMBLYAI_UPLOAD_TIMEOUT_MS
  );

  return uploaded.upload_url;
}

/**
 * Starts a transcription of `audioUrl` and returns its id. AssemblyAI bills a transcript when it completes, so
 * callers store the id and poll it instead of submitting again.
 */
export async function submitAssemblyAiTranscript(
  options: AssemblyAiRequestOptions & { audioUrl: string; speechModels?: string[] }
): Promise<string> {
  const speechModels = options.speechModels?.length ? options.speechModels : ASSEMBLYAI_DEFAULT_SPEECH_MODELS;
  const body = { audio_url: options.audioUrl, speech_models: speechModels, language_detection: true };
  const transcript = await request<AssemblyAiTranscript>(options, '/v2/transcript', {
    method: 'POST',
    body: JSON.stringify(body)
  });

  return transcript.id;
}

export function getAssemblyAiTranscript(
  options: AssemblyAiRequestOptions & { transcriptId: string }
): Promise<AssemblyAiTranscript> {
  return request<AssemblyAiTranscript>(options, `/v2/transcript/${encodeURIComponent(options.transcriptId)}`, {
    method: 'GET'
  });
}

/**
 * Deletes a transcript and the audio uploaded for it from AssemblyAI. A transcript that is already gone counts
 * as deleted.
 */
export async function deleteAssemblyAiTranscript(
  options: AssemblyAiRequestOptions & { transcriptId: string }
): Promise<void> {
  try {
    await request<AssemblyAiTranscript>(options, `/v2/transcript/${encodeURIComponent(options.transcriptId)}`, {
      method: 'DELETE'
    });
  } catch (error) {
    if (error instanceof AssemblyAiError && error.status === 404) return;

    throw error;
  }
}

export interface WaitForTranscriptOptions extends AssemblyAiRequestOptions {
  transcriptId: string;
  pollIntervalMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onPoll?: () => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Polls until the transcript completes. A transcript AssemblyAI reports as `error` throws with
 * `transcriptFailed` set, because polling it again can never succeed. Throws once `timeoutMs` passes.
 */
export async function waitForAssemblyAiTranscript(options: WaitForTranscriptOptions): Promise<AssemblyAiTranscript> {
  const pollIntervalMs = options.pollIntervalMs ?? ASSEMBLYAI_POLL_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? ASSEMBLYAI_POLL_TIMEOUT_MS;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;

  for (;;) {
    await options.onPoll?.();

    const transcript = await getAssemblyAiTranscript(options);

    if (transcript.status === 'completed') return transcript;

    if (transcript.status === 'error') {
      const reason = transcript.error || 'unknown error';
      throw new AssemblyAiError(`AssemblyAI could not transcribe the audio: ${reason}`, null, true);
    }

    if (now() + pollIntervalMs > deadline) {
      throw new AssemblyAiError(
        `AssemblyAI transcript ${options.transcriptId} was still ${transcript.status} after ${Math.round(timeoutMs / 1_000)}s`,
        null
      );
    }

    await sleep(pollIntervalMs);
  }
}

/**
 * Groups word timings (milliseconds) into caption cues in seconds. A cue ends at a sentence end once it has
 * some length, at a pause, or when it reaches the duration or character limit.
 */
export function assemblyAiWordsToSegments(words: AssemblyAiWord[]): TranscriptionSegment[] {
  const segments: TranscriptionSegment[] = [];
  let cueWords: AssemblyAiWord[] = [];
  let cueChars = 0;

  const flush = () => {
    if (cueWords.length === 0) return;

    const first = cueWords[0];
    const last = cueWords[cueWords.length - 1];
    const start = first.start / 1_000;
    const end = Math.max(last.end, first.start) / 1_000;
    const text = cueWords.map((word) => word.text).join(' ');
    segments.push({ start, end, text });
    cueWords = [];
    cueChars = 0;
  };

  for (const word of words) {
    const previous = cueWords[cueWords.length - 1];
    const pausedBefore = previous ? (word.start - previous.end) / 1_000 >= SEGMENT_GAP_BREAK_SECONDS : false;
    if (pausedBefore) flush();

    cueWords.push(word);
    cueChars += word.text.length + 1;

    const cueSeconds = (word.end - cueWords[0].start) / 1_000;
    const endsSentence = SENTENCE_END.test(word.text) && cueChars >= SEGMENT_MIN_CHARS_BEFORE_SENTENCE_BREAK;
    if (endsSentence || cueSeconds >= SEGMENT_MAX_SECONDS || cueChars >= SEGMENT_MAX_CHARS) flush();
  }

  flush();

  return segments;
}

export function assemblyAiCostCents(durationSeconds: number): number {
  return Math.ceil((durationSeconds / 60) * ASSEMBLYAI_COST_CENTS_PER_MINUTE);
}

export function parseAssemblyAiSpeechModels(value: string | undefined): string[] {
  const models = (value ?? '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);

  return models.length > 0 ? models : ASSEMBLYAI_DEFAULT_SPEECH_MODELS;
}
