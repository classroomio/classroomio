import type { LessonVideoWordTiming } from './schema';

export interface LessonScriptRequest {
  system: string;
  prompt: string;
  signal?: AbortSignal;
}

export interface LessonScriptUsage {
  promptTokens: number;
  completionTokens: number;
}

export interface LessonScriptStream {
  text: AsyncIterable<string>;
  usage: Promise<LessonScriptUsage>;
}

/**
 * An OpenAI-compatible chat model that streams one JSON document conforming to
 * `LESSON_VIDEO_JSON_SCHEMA`. Each provider is one host serving one model, so a
 * failover changes the host and not the prompt, schema or output shape.
 */
export interface LessonScriptProvider {
  readonly id: string;
  readonly model: string;
  streamText(request: LessonScriptRequest): Promise<LessonScriptStream>;
}

export interface LessonVoiceRequest {
  text: string;
  language: string;
  signal?: AbortSignal;
}

export interface LessonVoiceResult {
  audio: Uint8Array;
  mimeType: string;
  words: LessonVideoWordTiming[];
  durationMs: number;
}

/** A TTS provider that returns one audio clip per `say` line plus word timestamps on that clip. */
export interface LessonVoiceProvider {
  readonly id: string;
  readonly model: string;
  synthesize(request: LessonVoiceRequest): Promise<LessonVoiceResult>;
}

export interface LessonScriptProviderPair {
  primary: LessonScriptProvider;
  fallback: LessonScriptProvider | null;
}

export interface LessonVoiceProviderPair {
  primary: LessonVoiceProvider | null;
  fallback: LessonVoiceProvider | null;
}
