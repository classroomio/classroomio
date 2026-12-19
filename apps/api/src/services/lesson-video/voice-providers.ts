import type { LessonVoiceProvider, LessonVoiceResult } from '@cio/ai-assistant';
import type { LessonVideoWordTiming } from '@cio/ai-assistant';

const REQUEST_TIMEOUT_MS = 20_000;

export class LessonVoiceError extends Error {
  constructor(
    readonly provider: string,
    message: string
  ) {
    super(message);
    this.name = 'LessonVoiceError';
  }
}

interface RawMark {
  value?: string;
  text?: string;
  start?: number;
  end?: number;
  start_time?: number;
  end_time?: number;
  startTime?: number;
  endTime?: number;
  chunks?: RawMark[];
}

function markTimes(mark: RawMark): { cs: number; ce: number; t0: number; t1: number } | null {
  const cs = mark.start ?? Number.NaN;
  const ce = mark.end ?? Number.NaN;
  const t0 = mark.start_time ?? mark.startTime ?? Number.NaN;
  const t1 = mark.end_time ?? mark.endTime ?? Number.NaN;

  if (![cs, ce, t0, t1].every((value) => Number.isFinite(value))) return null;

  return { cs, ce, t0, t1 };
}

/** Leaves of a speech-mark tree, in the order the text is spoken. */
export function flattenMarks(marks: RawMark[]): LessonVideoWordTiming[] {
  const words: LessonVideoWordTiming[] = [];

  const visit = (mark: RawMark) => {
    if (mark.chunks?.length) {
      mark.chunks.forEach(visit);

      return;
    }

    const times = markTimes(mark);
    const value = (mark.value ?? mark.text ?? '').trim();

    if (!times || !value) return;

    words.push({ w: value, cs: times.cs, ce: times.ce, t0: times.t0, t1: times.t1 });
  };

  marks.forEach(visit);

  return words.sort((left, right) => left.cs - right.cs);
}

function durationFromWords(words: LessonVideoWordTiming[]): number {
  const last = words[words.length - 1];

  return last ? Math.ceil(last.t1) : 0;
}

function languageTag(language: string): string | undefined {
  return /^[a-z]{2}-[A-Z]{2}$/.test(language) ? language : undefined;
}

export interface SpeechifyConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  voiceId: string;
}

async function* readSseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf('\n\n');
    while (boundary >= 0) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf('\n\n');

      let event = 'message';
      const dataLines: string[] = [];

      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }

      if (dataLines.length) yield { event, data: dataLines.join('\n') };
    }
  }
}

/**
 * Speechify streams one audio run per SDK event with word-level speech marks on the
 * synthesis timeline. Marks are absolute milliseconds and index the input text.
 */
export function createSpeechifyVoiceProvider(config: SpeechifyConfig): LessonVoiceProvider | null {
  if (!config.apiKey || !config.voiceId) return null;

  return {
    id: 'speechify',
    model: config.model,
    async synthesize({ text, language, signal }): Promise<LessonVoiceResult> {
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      const response = await fetch(`${config.baseUrl.replace(/\/+$/, '')}/v1/audio/stream/with-timestamps`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
          'Speechify-Version': '2026-09-30'
        },
        body: JSON.stringify({
          input: text,
          voice_id: config.voiceId,
          model: config.model,
          ...(languageTag(language) ? { language: languageTag(language) } : {})
        }),
        signal: signal ?? timeout
      });

      if (!response.ok || !response.body) {
        throw new LessonVoiceError('speechify', `Speechify responded ${response.status}`);
      }

      const chunks: Uint8Array[] = [];
      const marks: RawMark[] = [];

      for await (const event of readSseEvents(response.body)) {
        if (event.event === 'speech.done' || event.event === 'speech.error') continue;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          continue;
        }

        const audio = payload.audio ?? payload.audio_chunk ?? payload.audio_base64;
        if (typeof audio === 'string' && audio.length > 0) {
          chunks.push(Buffer.from(audio, 'base64'));
        }

        const rawMarks = (payload.speech_marks ?? payload.speechMarks ?? payload.marks) as RawMark[] | undefined;
        if (Array.isArray(rawMarks)) marks.push(...rawMarks);
      }

      if (chunks.length === 0) {
        throw new LessonVoiceError('speechify', 'Speechify returned no audio');
      }

      const words = flattenMarks(marks);
      const mimeType = response.headers.get('Speechify-Audio-Content-Type') ?? 'audio/mpeg';

      return {
        audio: Buffer.concat(chunks),
        mimeType,
        words,
        durationMs: durationFromWords(words)
      };
    }
  };
}

export interface InworldConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  voiceId: string;
}

interface InworldAlignment {
  words?: string[];
  wordStartTimeSeconds?: number[];
  wordEndTimeSeconds?: number[];
}

function offsetsForWords(text: string, words: string[]): Array<{ cs: number; ce: number } | null> {
  let cursor = 0;

  return words.map((word) => {
    const needle = word.trim();
    if (!needle) return null;

    const index = text.indexOf(needle, cursor);
    if (index < 0) return null;

    cursor = index + needle.length;

    return { cs: index, ce: index + needle.length };
  });
}

/** Inworld returns base64 audio plus word alignment arrays in seconds on one response. */
export function createInworldVoiceProvider(config: InworldConfig): LessonVoiceProvider | null {
  if (!config.apiKey) return null;

  return {
    id: 'inworld',
    model: config.model,
    async synthesize({ text, language, signal }): Promise<LessonVoiceResult> {
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      const response = await fetch(`${config.baseUrl.replace(/\/+$/, '')}/tts/v1/voice`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${config.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          text,
          voiceId: config.voiceId,
          modelId: config.model,
          audioConfig: { audioEncoding: 'MP3' },
          timestampType: 'WORD',
          ...(languageTag(language) ? { language: languageTag(language) } : {})
        }),
        signal: signal ?? timeout
      });

      if (!response.ok) {
        throw new LessonVoiceError('inworld', `Inworld responded ${response.status}`);
      }

      const payload = (await response.json()) as {
        audioContent?: string;
        timestampInfo?: { wordAlignment?: InworldAlignment };
      };

      if (!payload.audioContent) {
        throw new LessonVoiceError('inworld', 'Inworld returned no audio');
      }

      const alignment = payload.timestampInfo?.wordAlignment;
      const words = alignment?.words ?? [];
      const starts = alignment?.wordStartTimeSeconds ?? [];
      const ends = alignment?.wordEndTimeSeconds ?? [];
      const offsets = offsetsForWords(text, words);

      const timings: LessonVideoWordTiming[] = words.flatMap((word, index) => {
        const offset = offsets[index];
        const t0 = starts[index];
        const t1 = ends[index];

        if (!offset || t0 === undefined || t1 === undefined) return [];

        return [{ w: word.trim(), cs: offset.cs, ce: offset.ce, t0: Math.round(t0 * 1000), t1: Math.round(t1 * 1000) }];
      });

      return {
        audio: Buffer.from(payload.audioContent, 'base64'),
        mimeType: 'audio/mpeg',
        words: timings,
        durationMs: durationFromWords(timings)
      };
    }
  };
}
