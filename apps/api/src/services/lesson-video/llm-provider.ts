import {
  LESSON_VIDEO_JSON_SCHEMA,
  createOpenAICompatibleModel,
  type LessonScriptProvider,
  type LessonScriptStream
} from '@cio/ai-assistant';
import { defaultSettingsMiddleware, streamText, wrapLanguageModel } from 'ai';

export interface OpenAIScriptProviderConfig {
  id: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

/**
 * A model on an OpenAI-compatible host (Cerebras, Groq) constrained to the scene
 * script's JSON schema. The schema is applied as the request's `response_format`,
 * which is what made output validity jump from 0% to 100% in the bake-off, and the
 * text still streams token by token so the first step can be spoken before the
 * document closes.
 */
export function createOpenAIScriptProvider(config: OpenAIScriptProviderConfig): LessonScriptProvider {
  return {
    id: config.id,
    model: config.model,
    async streamText(request): Promise<LessonScriptStream> {
      const baseModel = createOpenAICompatibleModel(config);
      const model = wrapLanguageModel({
        model: baseModel as Parameters<typeof wrapLanguageModel>[0]['model'],
        middleware: defaultSettingsMiddleware({
          settings: {
            responseFormat: {
              type: 'json',
              schema: LESSON_VIDEO_JSON_SCHEMA as unknown as Record<string, unknown>,
              name: 'lesson_video_script',
              description: 'One whiteboard scene script: scenes of narration steps with drawing actions.'
            }
          }
        })
      });

      const result = streamText({
        model,
        system: request.system,
        prompt: request.prompt,
        maxOutputTokens: 4_000,
        temperature: 0.4,
        abortSignal: request.signal
      });

      return {
        text: result.textStream,
        usage: Promise.resolve(
          result.totalUsage.then((usage) => ({
            promptTokens: usage.inputTokens ?? 0,
            completionTokens: usage.outputTokens ?? 0
          }))
        )
      };
    }
  };
}

export function hasScriptProvider(provider: LessonScriptProvider | null): provider is LessonScriptProvider {
  return provider !== null;
}
