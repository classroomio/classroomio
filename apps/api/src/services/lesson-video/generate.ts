import {
  LessonVideoLineBuilder,
  LessonVideoStreamParser,
  buildLessonVideoSystemPrompt,
  buildLessonVideoUserPrompt,
  type LessonScriptProvider,
  type LessonVideoLine,
  type LessonVideoStep,
  type LessonVideoWordTiming,
  type LessonVideoSceneMeta
} from '@cio/ai-assistant';
import type { TLessonVideo } from '@cio/db/types';
import {
  getLessonVideoByHash,
  listLessonVideoClips,
  saveLessonVideo,
  saveLessonVideoClips
} from '@cio/db/queries/lesson-video';
import { recordFlatCostUnits, recordTokenUsage, enforceTokenBalance } from '@cio/core/services/agent/usage';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import type { TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';

import { LESSON_VIDEO_TTS_MODEL_LABEL, getLessonVideoConfig, type LessonVideoConfig } from './config';
import { buildLessonVideoSource } from './source';
import { LessonVoiceError } from './voice-providers';

/** `ai_token_usage.user_id` is NOT NULL, so a key with no creator bills to the nil UUID. */
const UNATTRIBUTED_USER_ID = '00000000-0000-0000-0000-000000000000';
const MIN_SAY_SEGMENTS = 3;
const MIN_NARRATION_WORDS = 60;
const FIRST_TOKEN_TIMEOUT_MS = 3_000;

export type LessonVideoEvent =
  | {
      event: 'start';
      data: {
        videoId: string | null;
        cached: boolean;
        title: string;
        language: string;
        scriptVersion: string;
        voice: boolean;
      };
    }
  | { event: 'line'; data: LessonVideoLine }
  | {
      event: 'clip';
      data: {
        segmentIndex: number;
        text: string;
        mimeType: string;
        audioBase64: string;
        words: LessonVideoWordTiming[];
        durationMs: number;
      };
    }
  | {
      event: 'done';
      data: {
        videoId: string;
        title: string;
        cached: boolean;
        narrationCharacters: number;
        costUnits: number;
      };
    }
  | { event: 'error'; data: { code: string; message: string } };

export interface StreamLessonVideoInput {
  organizationId: string;
  userId: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  courseTitle: string;
  language: TLessonVideoLanguage;
  /** Ignore a cached script and generate again. It always spends credits. */
  force: boolean;
  selfHosted: boolean;
  signal?: AbortSignal;
}

interface SynthesizedClip {
  segmentIndex: number;
  text: string;
  mimeType: string;
  audioBase64: string;
  words: LessonVideoWordTiming[];
  durationMs: number;
}

function clipEvents(video: TLessonVideo, clips: Awaited<ReturnType<typeof listLessonVideoClips>>): LessonVideoEvent[] {
  const lines = (video.script as LessonVideoLine[]) ?? [];
  const events: LessonVideoEvent[] = [
    {
      event: 'start',
      data: {
        videoId: video.id,
        cached: true,
        title: video.title ?? '',
        language: video.language,
        scriptVersion: video.scriptVersion,
        voice: clips.length > 0
      }
    }
  ];

  for (const line of lines) events.push({ event: 'line', data: line });

  for (const clip of clips) {
    events.push({
      event: 'clip',
      data: {
        segmentIndex: clip.segmentIndex,
        text: clip.text,
        mimeType: clip.mimeType,
        audioBase64: clip.audioBase64,
        words: clip.words,
        durationMs: clip.durationMs
      }
    });
  }

  events.push({
    event: 'done',
    data: {
      videoId: video.id,
      title: video.title ?? '',
      cached: true,
      narrationCharacters: video.narrationCharacters,
      costUnits: 0
    }
  });

  return events;
}

async function firstChunkWithin(stream: AsyncIterable<string>, timeoutMs: number, signal?: AbortSignal) {
  const iterator = stream[Symbol.asyncIterator]();
  let timer: NodeJS.Timeout | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Model did not start responding in time')), timeoutMs);
  });

  try {
    const first = await Promise.race([iterator.next(), timeout]);

    return { iterator, first };
  } catch (error) {
    void iterator.return?.(undefined);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    if (signal?.aborted) void iterator.return?.(undefined);
  }
}

/** Opens the primary model, and fails over to the fallback when the first token is late or the host errors. */
async function openScriptStream(
  config: LessonVideoConfig,
  request: { system: string; prompt: string; signal?: AbortSignal }
): Promise<{
  provider: LessonScriptProvider;
  text: AsyncIterable<string>;
  usage: Promise<{ promptTokens: number; completionTokens: number }>;
}> {
  const candidates = [config.llm.primary, config.llm.fallback].filter((provider): provider is LessonScriptProvider =>
    Boolean(provider)
  );

  if (candidates.length === 0) {
    throw new AppError('Lesson video model is not configured', ErrorCodes.LESSON_VIDEO_PROVIDER_UNAVAILABLE, 503);
  }

  let lastError: unknown;

  for (const provider of candidates) {
    try {
      const stream = await provider.streamText(request);
      const { iterator, first } = await firstChunkWithin(stream.text, FIRST_TOKEN_TIMEOUT_MS, request.signal);
      if (first.done && !first.value) throw new Error('Model returned an empty response');

      const text = (async function* relay() {
        if (first.value) yield first.value;

        for (;;) {
          const next = await iterator.next();
          if (next.done) return;
          yield next.value;
        }
      })();

      return { provider, text, usage: stream.usage };
    } catch (error) {
      lastError = error;
    }
  }

  console.error('lesson video: every script provider failed:', lastError);
  throw new AppError('Lesson video model is unavailable', ErrorCodes.LESSON_VIDEO_PROVIDER_UNAVAILABLE, 503);
}

/**
 * Charges a finished generation. A metering failure is logged rather than thrown so a
 * script we already paid the providers for is never lost, the same rule the caption
 * charge follows.
 */
async function billGeneration(input: {
  organizationId: string;
  userId: string;
  courseId: string;
  usage: { promptTokens: number; completionTokens: number };
  model: string;
  ttsCostUnits: number;
}): Promise<void> {
  try {
    await recordTokenUsage(
      input.organizationId,
      input.userId,
      input.courseId,
      {
        promptTokens: input.usage.promptTokens,
        completionTokens: input.usage.completionTokens,
        totalTokens: input.usage.promptTokens + input.usage.completionTokens
      },
      input.model
    );

    if (input.ttsCostUnits > 0) {
      await recordFlatCostUnits(
        input.organizationId,
        input.userId,
        input.courseId,
        input.ttsCostUnits,
        LESSON_VIDEO_TTS_MODEL_LABEL
      );
    }
  } catch (error) {
    console.error('lesson video: failed to record generation spend:', error);
  }
}

async function synthesizeClip(
  config: LessonVideoConfig,
  input: { text: string; language: string; segmentIndex: number; signal?: AbortSignal }
): Promise<{ clip: SynthesizedClip | null; provider: string | null }> {
  const candidates = [config.voice.primary, config.voice.fallback].filter((provider) => provider !== null);

  for (const provider of candidates) {
    try {
      const result = await provider.synthesize({ text: input.text, language: input.language, signal: input.signal });

      return {
        clip: {
          segmentIndex: input.segmentIndex,
          text: input.text,
          mimeType: result.mimeType,
          audioBase64: Buffer.from(result.audio).toString('base64'),
          words: result.words,
          durationMs: result.durationMs
        },
        provider: provider.id
      };
    } catch (error) {
      if (!(error instanceof LessonVoiceError)) console.error('lesson video: voice provider failed:', error);
    }
  }

  return { clip: null, provider: null };
}

/**
 * Generates one lesson's scene script and narration, event by event.
 *
 * The lesson text is hashed first: a matching stored script streams back without a
 * model call or a charge. Otherwise the model streams a schema-constrained document,
 * each closed step is converted to player lines, and its `say` goes to TTS at once so
 * narration starts while later scenes are still being written.
 */
export async function* streamLessonVideo(input: StreamLessonVideoInput): AsyncGenerator<LessonVideoEvent> {
  const config = getLessonVideoConfig();
  const attributedUserId = input.userId || UNATTRIBUTED_USER_ID;
  const source = await buildLessonVideoSource({
    lessonId: input.lessonId,
    lessonTitle: input.lessonTitle,
    language: input.language
  });

  if (!source.text.trim()) {
    throw new AppError('This lesson has no text to turn into a video', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (!input.force) {
    const cached = await getLessonVideoByHash({
      organizationId: input.organizationId,
      contentHash: source.hash,
      language: input.language,
      scriptVersion: config.scriptVersion
    });

    if (cached) {
      const clips = await listLessonVideoClips(cached.id);
      for (const event of clipEvents(cached, clips)) yield event;

      return;
    }
  }

  if (!input.selfHosted) {
    await enforceTokenBalance(input.organizationId);
  }

  const builder = new LessonVideoLineBuilder(input.lessonTitle, input.language);
  const emittedLines: LessonVideoLine[] = [];
  const pendingSteps: Array<{ step: LessonVideoStep; scene: LessonVideoSceneMeta; ordinal: number }> = [];
  let title = input.lessonTitle;

  const parser = new LessonVideoStreamParser({
    onTitle(nextTitle) {
      title = nextTitle;
    },
    onStep(step, scene, ordinal) {
      pendingSteps.push({ step, scene, ordinal });
    }
  });

  const request = {
    system: buildLessonVideoSystemPrompt(input.language),
    prompt: buildLessonVideoUserPrompt({
      courseTitle: input.courseTitle,
      lessonTitle: input.lessonTitle,
      language: input.language,
      text: source.text
    }),
    signal: input.signal
  };

  const stream = await openScriptStream(config, request);
  const clips: SynthesizedClip[] = [];
  let voiceProvider: string | null = null;
  let sayIndex = 0;

  yield {
    event: 'start',
    data: {
      videoId: null,
      cached: false,
      title,
      language: input.language,
      scriptVersion: config.scriptVersion,
      voice: Boolean(config.voice.primary || config.voice.fallback)
    }
  };

  const emitNewLines = function* () {
    for (let index = emittedLines.length; index < builder.script.length; index += 1) {
      const line = builder.script[index];
      emittedLines.push(line);
      yield { event: 'line', data: line } as LessonVideoEvent;
    }
  };

  try {
    for await (const chunk of stream.text) {
      parser.push(chunk);

      while (pendingSteps.length > 0) {
        const { step, scene, ordinal } = pendingSteps.shift()!;
        builder.addStep(step, scene, ordinal);

        for (const event of emitNewLines()) yield event;

        const say = builder.script.filter((line) => line.t === 'say').at(-1);
        if (say && say.t === 'say') {
          const { clip, provider } = await synthesizeClip(config, {
            text: say.text,
            language: input.language,
            segmentIndex: sayIndex,
            signal: input.signal
          });

          if (clip) {
            clips.push(clip);
            voiceProvider = provider;
            yield { event: 'clip', data: clip };
          }

          sayIndex += 1;
        }
      }
    }
  } catch (error) {
    console.error('lesson video: stream failed:', error);
    throw new AppError('Lesson video generation failed', ErrorCodes.LESSON_VIDEO_GENERATION_FAILED, 502);
  }

  builder.finish();

  for (const event of emitNewLines()) yield event;

  const sayLines = builder.script.filter((line) => line.t === 'say');
  const narrationWords = sayLines.reduce((total, line) => total + (line.text.match(/\S+/g)?.length ?? 0), 0);

  if (sayLines.length < MIN_SAY_SEGMENTS || narrationWords < MIN_NARRATION_WORDS) {
    throw new AppError(
      'The model produced too little narration for a lesson video',
      ErrorCodes.LESSON_VIDEO_GENERATION_FAILED,
      502
    );
  }

  const narrationCharacters = sayLines.reduce((total, line) => total + line.text.length, 0);
  const ttsCostUnits = Math.round((narrationCharacters * config.ttsUnitsPerThousandChars) / 1000);
  const usage = await stream.usage;
  const costUnits = usage.promptTokens + usage.completionTokens + ttsCostUnits;

  const video = await saveLessonVideo({
    organizationId: input.organizationId,
    courseId: input.courseId,
    lessonId: input.lessonId,
    contentHash: source.hash,
    language: input.language,
    scriptVersion: config.scriptVersion,
    title,
    script: builder.script as unknown as Record<string, unknown>[],
    llmProvider: stream.provider.id,
    llmModel: stream.provider.model,
    ttsProvider: voiceProvider,
    ttsModel: voiceProvider ? (config.voice.primary?.model ?? null) : null,
    narrationCharacters,
    costUnits,
    createdBy: attributedUserId
  });

  await saveLessonVideoClips(
    video.id,
    clips.map((clip) => ({
      segmentIndex: clip.segmentIndex,
      text: clip.text,
      mimeType: clip.mimeType,
      audioBase64: clip.audioBase64,
      words: clip.words,
      durationMs: clip.durationMs
    }))
  );

  if (!input.selfHosted) {
    await recordTokenUsage(
      input.organizationId,
      input.userId,
      input.courseId,
      {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.promptTokens + usage.completionTokens
      },
      stream.provider.model
    );

    if (ttsCostUnits > 0) {
      await recordFlatCostUnits(
        input.organizationId,
        input.userId,
        input.courseId,
        ttsCostUnits,
        LESSON_VIDEO_TTS_MODEL_LABEL
      );
    }
  }

  yield {
    event: 'done',
    data: {
      videoId: video.id,
      title,
      cached: false,
      narrationCharacters,
      costUnits
    }
  };
}
