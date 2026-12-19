import type { LessonScriptProviderPair, LessonVoiceProviderPair } from '@cio/ai-assistant';

import { createOpenAIScriptProvider } from './llm-provider';
import { createInworldVoiceProvider, createSpeechifyVoiceProvider } from './voice-providers';

export const LESSON_VIDEO_TTS_MODEL_LABEL = 'lesson-video-tts';

/**
 * Dollars per cost unit, taken from the credits system's baseline: one unit is about
 * $0.0000005, because the allowance models a blended Gemini 3.1 Flash-Lite token at
 * $0.50 per 1M. TTS is billed per character, so the default 24 units per character is
 * Speechify Simba at $12 per 1M characters. Raise it with
 * `LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS` when the plan price changes.
 */
const DEFAULT_TTS_UNITS_PER_1K_CHARS = 24_000;

export interface LessonVideoConfig {
  scriptVersion: string;
  llm: LessonScriptProviderPair;
  voice: LessonVoiceProviderPair;
  ttsUnitsPerThousandChars: number;
  ttsVoiceId: string | null;
}

function env(name: string, fallback = ''): string {
  return (process.env[name] ?? '').trim() || fallback;
}

export function getLessonVideoConfig(): LessonVideoConfig {
  const primary = createOpenAIScriptProvider({
    id: 'cerebras',
    baseUrl: env('LESSON_VIDEO_LLM_PRIMARY_BASE_URL', 'https://api.cerebras.ai/v1'),
    apiKey: env('CEREBRAS_API_KEY'),
    model: env('LESSON_VIDEO_LLM_PRIMARY_MODEL', 'gpt-oss-120b')
  });
  const fallback = createOpenAIScriptProvider({
    id: 'groq',
    baseUrl: env('LESSON_VIDEO_LLM_FALLBACK_BASE_URL', 'https://api.groq.com/openai/v1'),
    apiKey: env('GROQ_API_KEY'),
    model: env('LESSON_VIDEO_LLM_FALLBACK_MODEL', 'gpt-oss-120b')
  });

  const speechify = createSpeechifyVoiceProvider({
    baseUrl: env('LESSON_VIDEO_TTS_PRIMARY_BASE_URL', 'https://api.speechify.ai'),
    apiKey: env('SPEECHIFY_API_KEY'),
    model: env('LESSON_VIDEO_TTS_PRIMARY_MODEL', 'simba-3.5'),
    voiceId: env('LESSON_VIDEO_TTS_PRIMARY_VOICE_ID')
  });
  const inworld = createInworldVoiceProvider({
    baseUrl: env('LESSON_VIDEO_TTS_FALLBACK_BASE_URL', 'https://api.inworld.ai'),
    apiKey: env('INWORLD_API_KEY'),
    model: env('LESSON_VIDEO_TTS_FALLBACK_MODEL', 'inworld-tts-2-flash'),
    voiceId: env('LESSON_VIDEO_TTS_FALLBACK_VOICE_ID', 'Ashley')
  });

  const voiceDisabled = env('LESSON_VIDEO_TTS_DISABLED').toLowerCase() === 'true';

  return {
    scriptVersion: env('LESSON_VIDEO_SCRIPT_VERSION', '1'),
    llm: { primary, fallback },
    voice: {
      primary: voiceDisabled ? null : speechify,
      fallback: voiceDisabled ? null : inworld
    },
    ttsUnitsPerThousandChars: Number(env('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS')) || DEFAULT_TTS_UNITS_PER_1K_CHARS,
    ttsVoiceId: env('LESSON_VIDEO_TTS_PRIMARY_VOICE_ID') || null
  };
}

export function lessonScriptCostMultiplierModel(config: LessonVideoConfig): string {
  return config.llm.primary?.model ?? 'gpt-oss-120b';
}

/** Self-hosted instances run without credits; generation is free and unbilled there. */
export function isSelfHosted(): boolean {
  return (process.env.PUBLIC_IS_SELFHOSTED ?? '').toLowerCase() === 'true';
}
