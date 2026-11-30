import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { BetaContentBlockParam, BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type * as z from 'zod/v4';

import { MARKER_INSTRUCTION, parseMarkers, renderParts, sourcesOf } from './markers';
import { MODELS_WITH_SERVER_FALLBACK } from './models';
import {
  ModelRefusalError,
  ModelTruncatedError,
  type AdapterCall,
  type CitedTextPart,
  type ContentPart,
  type ModelAdapter
} from './types';
import type { MarkerCounts, TokenUsage } from './usage';

const SERVER_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

type UsageFields = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number } | null;
};

function tokenUsage(usage: UsageFields): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    cacheWrite5mTokens: usage.cache_creation?.ephemeral_5m_input_tokens ?? usage.cache_creation_input_tokens ?? 0,
    cacheWrite1hTokens: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    outputTokens: usage.output_tokens
  };
}

/**
 * The usage of every attempt behind one message, with the model that ran it. When Anthropic's refusal fallback served the
 * message, `usage.iterations` lists the declined attempts (on the requested model) and the serving one (on the fallback
 * model), and the top-level usage covers only the last; otherwise the top-level usage is the whole request.
 */
export function attemptsOf(message: BetaMessage, requestedModel: string): Array<{ model: string; usage: TokenUsage }> {
  const iterations = message.usage.iterations ?? [];
  const servedByFallback = iterations.some((entry) => entry.type === 'fallback_message');
  if (!servedByFallback) return [{ model: message.model || requestedModel, usage: tokenUsage(message.usage) }];

  return iterations.flatMap((entry) => {
    if (entry.type !== 'message' && entry.type !== 'fallback_message') return [];

    return [{ model: entry.model ?? requestedModel, usage: tokenUsage(entry) }];
  });
}

/** The request's content in Anthropic's shape: sources become numbered blocks the model cites by id. */
export function anthropicContent(content: ContentPart[]): BetaContentBlockParam[] {
  return renderParts(content)
    .filter((part) => part.text)
    .map((part) =>
      part.cache
        ? { type: 'text' as const, text: part.text, cache_control: { type: 'ephemeral' as const } }
        : { type: 'text' as const, text: part.text }
    );
}

function textOf(message: BetaMessage): string {
  return message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
}

/**
 * Sends course-builder requests to Claude through the official SDK: caches the system prompt, turns on Anthropic's
 * refusal fallback where the model supports it, streams every request (outputs can be long), and records the usage of
 * each attempt at the model that ran it.
 *
 * A fallback reserves its budget when its `fallback` block starts; when the budget refuses it, the stream is stopped and
 * the request fails with the budget's error, unless the answer was complete first. A stream that fails or is aborted
 * records the usage the API reported up to then, so a request cut short is charged for what it was sent.
 *
 * The sources go in as numbered blocks, the model ends each factual sentence with the ids of the blocks that state it,
 * and the markers are read back as citations.
 */
export class AnthropicAdapter implements ModelAdapter {
  private readonly client: Anthropic;

  constructor(apiKey: string, maxRetries = 8) {
    this.client = new Anthropic({ apiKey, maxRetries });
  }

  async structured<Schema extends z.ZodType>(call: AdapterCall, schema: Schema): Promise<z.infer<Schema>> {
    const message = await this.send(call, betaZodOutputFormat(schema));
    const parsed = (message as BetaMessage & { parsed_output?: z.infer<Schema> | null }).parsed_output;
    if (parsed === null || parsed === undefined) {
      throw new Error(`Claude's ${call.request.role} response did not match the schema`);
    }

    return parsed;
  }

  async cited(call: AdapterCall): Promise<CitedTextPart[]> {
    const sources = sourcesOf(call.request.content);
    const message = await this.send(call, undefined, (answer) => {
      const parsed = parseMarkers(textOf(answer), sources);

      return { markers: parsed.markers, markerErrors: parsed.markerErrors };
    });

    return parseMarkers(textOf(message), sources).parts;
  }

  private async send(
    call: AdapterCall,
    format?: ReturnType<typeof betaZodOutputFormat>,
    markersOf?: (message: BetaMessage) => MarkerCounts
  ): Promise<BetaMessage> {
    const { request, roleModel, maxTokens } = call;
    const model = roleModel.model;
    const useServerFallback = MODELS_WITH_SERVER_FALLBACK.has(model);
    const outputConfig = format ? { effort: roleModel.effort, format } : { effort: roleModel.effort };
    const system = markersOf ? `${request.system}\n\n${MARKER_INSTRUCTION}` : request.system;
    const startedAt = Date.now();

    const stream = this.client.beta.messages.stream(
      {
        model,
        max_tokens: maxTokens,
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: anthropicContent(request.content) }],
        output_config: outputConfig,
        ...(useServerFallback ? { betas: [SERVER_FALLBACK_BETA], fallbacks: 'default' as const } : {})
      },
      { signal: request.signal }
    );
    let fallbackRefusal: unknown = null;
    const fallbackReservations: Array<Promise<void>> = [];
    stream.on('streamEvent', (event) => {
      if (event.type !== 'content_block_start' || event.content_block.type !== 'fallback') return;

      const reservation = call.reserveFallback(event.content_block.to.model).catch((error: unknown) => {
        fallbackRefusal = error;
        stream.abort();
      });
      fallbackReservations.push(reservation);
    });
    const message = await stream.finalMessage().catch(async (error: unknown) => {
      const unparsed = format ? stream.currentMessage : undefined;
      if (unparsed?.stop_reason && !request.signal?.aborted && !fallbackRefusal) return unparsed;

      await Promise.all(fallbackReservations);
      const partial = stream.currentMessage;
      for (const attempt of partial ? attemptsOf(partial, model) : []) {
        call.record(attempt.model, attempt.usage, Date.now() - startedAt);
      }
      throw fallbackRefusal ?? error;
    });
    await Promise.all(fallbackReservations);

    const durationMs = Date.now() - startedAt;
    const marked = markersOf?.(message);
    for (const attempt of attemptsOf(message, model)) call.record(attempt.model, attempt.usage, durationMs, marked);

    if (message.stop_reason === 'refusal') {
      const details = (message as BetaMessage & { stop_details?: { category?: string | null } | null }).stop_details;
      throw new ModelRefusalError(request.role, details?.category ?? null);
    }

    if (message.stop_reason === 'max_tokens') throw new ModelTruncatedError(request.role);

    return message;
  }
}
