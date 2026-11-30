import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { describe, expect, it, vi } from 'vitest';
import { anthropicContent, attemptsOf, AnthropicAdapter } from './anthropic-adapter';
import { UsageLedger } from './usage';
import * as z from 'zod/v4';
import { BudgetExceededError, ModelTruncatedError } from './types';

function usage(input: number, output: number) {
  return {
    input_tokens: input,
    output_tokens: output,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation: null
  };
}

function message(fields: Record<string, unknown>): BetaMessage {
  return { model: 'claude-opus-5-5', content: [], stop_reason: 'end_turn', ...fields } as unknown as BetaMessage;
}

describe('attemptsOf', () => {
  it('prices a plain answer at the model that answered', () => {
    const attempts = attemptsOf(message({ usage: { ...usage(1_000, 500), iterations: null } }), 'claude-opus-5-5');

    expect(attempts).toEqual([
      { model: 'claude-opus-5-5', usage: expect.objectContaining({ inputTokens: 1_000, outputTokens: 500 }) }
    ]);
  });

  it('charges a fallback-served answer per attempt, the serving one at the fallback model', () => {
    const served = message({
      model: 'claude-opus-4-8',
      usage: {
        ...usage(1_000, 800),
        iterations: [
          { type: 'message', model: null, ...usage(1_000, 40) },
          { type: 'fallback_message', model: 'claude-opus-4-8', ...usage(1_000, 800) }
        ]
      }
    });
    const ledger = new UsageLedger();

    for (const attempt of attemptsOf(served, 'claude-opus-5-5')) ledger.add('checker', attempt.model, attempt.usage, 1);

    expect(ledger.entries.map((entry) => entry.model)).toEqual(['claude-opus-5-5', 'claude-opus-4-8']);
    expect(ledger.totalCostUsd).toBeCloseTo((1_000 * 4 + 40 * 20 + 1_000 * 5 + 800 * 25) / 1_000_000, 10);
  });

  it('keeps the top-level usage when the iterations hold no fallback', () => {
    const attempts = attemptsOf(
      message({ usage: { ...usage(10, 5), iterations: [{ type: 'message', model: null, ...usage(10, 5) }] } }),
      'claude-opus-5-5'
    );

    expect(attempts).toHaveLength(1);
  });
});

describe('anthropicContent', () => {
  it('shows each source as numbered text blocks, keeps the cache breakpoint and leaves out empty parts', () => {
    expect(
      anthropicContent([
        { type: 'text', text: 'prefix', cache: true },
        { type: 'sources', sources: [{ url: 'https://a.test/p', title: 'P', blocks: ['one', 'two'] }] },
        { type: 'sources', sources: [] },
        { type: 'text', text: 'outline' }
      ])
    ).toEqual([
      { type: 'text', text: 'prefix', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: '<source n="1" title="P" url="https://a.test/p">\n[1.1] one\n[1.2] two\n</source>' },
      { type: 'text', text: 'outline' }
    ]);
  });
});

const truncated = {
  model: 'claude-haiku-5-5',
  stop_reason: 'max_tokens',
  content: [{ type: 'text', text: '{"summary": "Adding a me' }],
  usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
};

const streams = vi.hoisted(() => ({ next: null as null | (() => unknown) }));

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    beta = {
      messages: {
        stream: () =>
          streams.next?.() ?? {
            currentMessage: truncated,
            on: () => undefined,
            finalMessage: async () => {
              throw new Error('Failed to parse structured output: Unexpected end of JSON input');
            }
          }
      }
    };
  }
}));

/** A stream whose requested model declines and hands over to `claude-opus-4-8`, and which stops when aborted. */
function decliningStream() {
  const listeners: Array<(event: unknown) => void> = [];
  let fail: (error: Error) => void = () => undefined;
  const stream = {
    aborted: false,
    currentMessage: { model: 'claude-opus-5-5', stop_reason: null, content: [], usage: usage(1_000, 40) },
    on: (_name: string, listener: (event: unknown) => void) => {
      listeners.push(listener);

      return stream;
    },
    abort: () => {
      stream.aborted = true;
      fail(new Error('Request was aborted.'));
    },
    finalMessage: () =>
      new Promise((_resolve, reject) => {
        fail = reject;
        const handover = {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } }
        };
        queueMicrotask(() => listeners.forEach((listener) => listener(handover)));
      })
  };

  return stream;
}

describe('AnthropicAdapter', () => {
  it('records the usage of a structured answer cut off at its output limit and reports it as truncated', async () => {
    const record = vi.fn();
    const adapter = new AnthropicAdapter('test');

    const answer = adapter.structured(
      {
        request: { role: 'card', system: 'Card the page.', content: [] },
        roleModel: { model: 'claude-haiku-5-5', effort: 'low' },
        maxTokens: 5,
        record,
        reserveFallback: async () => undefined
      },
      z.object({ summary: z.string() })
    );

    await expect(answer).rejects.toBeInstanceOf(ModelTruncatedError);
    expect(record).toHaveBeenCalledWith(
      'claude-haiku-5-5',
      expect.objectContaining({ outputTokens: 5 }),
      expect.any(Number),
      undefined
    );
  });
});

describe('AnthropicAdapter refusal fallback', () => {
  it('reserves the fallback as it starts, and stops the stream when the budget refuses it', async () => {
    const stream = decliningStream();
    streams.next = () => stream;
    const record = vi.fn();
    const reserveFallback = vi.fn(async () => {
      throw new BudgetExceededError('checker', 1);
    });

    try {
      const answer = new AnthropicAdapter('test').cited({
        request: { role: 'checker', system: 'Check the lesson.', content: [] },
        roleModel: { model: 'claude-opus-5-5', effort: 'medium' },
        maxTokens: 1_000,
        record,
        reserveFallback
      });

      await expect(answer).rejects.toBeInstanceOf(BudgetExceededError);
    } finally {
      streams.next = null;
    }

    expect(reserveFallback).toHaveBeenCalledWith('claude-opus-4-8');
    expect(stream.aborted).toBe(true);
    expect(record).toHaveBeenCalledWith(
      'claude-opus-5-5',
      expect.objectContaining({ inputTokens: 1_000, outputTokens: 40 }),
      expect.any(Number)
    );
  });
});
