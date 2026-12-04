import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { describe, expect, it, vi } from 'vitest';
import { anthropicContent, attemptsOf, AnthropicAdapter } from './anthropic-adapter';
import { UsageLedger } from './usage';
import * as z from 'zod/v4';
import { BudgetExceededError, ModelSchemaError, ModelTruncatedError } from './types';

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
      {
        model: 'claude-opus-5-5',
        usage: expect.objectContaining({ inputTokens: 1_000, outputTokens: 500 }),
        billed: true
      }
    ]);
  });

  it('prices the counters at the model the message started on, not the fallback it was relabelled to', () => {
    const relabelled = message({ model: 'claude-opus-4-8', usage: { ...usage(1_000, 40), iterations: null } });

    expect(attemptsOf(relabelled, 'claude-opus-5-5', 'claude-opus-5-5')).toEqual([
      expect.objectContaining({ model: 'claude-opus-5-5' })
    ]);
  });

  it('bills a refusal before any output only in the categories Anthropic bills', () => {
    const refused = (category: string | null) =>
      message({ stop_reason: 'refusal', stop_details: { category }, usage: { ...usage(500, 0), iterations: null } });

    expect(attemptsOf(refused('cyber'), 'claude-opus-5-5')[0].billed).toBe(false);
    expect(attemptsOf(refused(null), 'claude-opus-5-5')[0].billed).toBe(false);
    expect(attemptsOf(refused('bio'), 'claude-opus-5-5')[0].billed).toBe(true);
  });

  it('leaves an unbilled declined attempt out of the spend but keeps its tokens, and bills a mid-output decline', () => {
    const served = (category: string | null, declinedOutput: number) =>
      message({
        model: 'claude-opus-4-8',
        content: [
          {
            type: 'fallback',
            from: { model: 'claude-opus-5-5' },
            to: { model: 'claude-opus-4-8' },
            trigger: { type: 'refusal', category }
          },
          { type: 'text', text: 'answer' }
        ],
        usage: {
          ...usage(1_000, 800),
          iterations: [
            { type: 'message', model: 'claude-opus-5-5', ...usage(1_000, declinedOutput) },
            { type: 'fallback_message', model: 'claude-opus-4-8', ...usage(1_000, 800) }
          ]
        }
      });
    const ledger = new UsageLedger();

    for (const attempt of attemptsOf(served('cyber', 0), 'claude-opus-5-5')) {
      ledger.add('checker', attempt.model, attempt.usage, 1, undefined, attempt.billed);
    }

    expect(ledger.entries.map((entry) => [entry.inputTokens, entry.billed])).toEqual([
      [1_000, false],
      [1_000, true]
    ]);
    expect(ledger.totalCostUsd).toBeCloseTo((1_000 * 5 + 800 * 25) / 1_000_000, 10);
    expect(attemptsOf(served('cyber', 40), 'claude-opus-5-5').map((attempt) => attempt.billed)).toEqual([true, true]);
    expect(attemptsOf(served('frontier_llm', 0), 'claude-opus-5-5').map((attempt) => attempt.billed)).toEqual([
      true,
      true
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
            finalMessage: async () => truncated
          }
      }
    };
  }
}));

const HANDOVER = {
  type: 'content_block_start',
  index: 1,
  content_block: {
    type: 'fallback',
    from: { model: 'claude-opus-5-5' },
    to: { model: 'claude-opus-4-8' },
    trigger: { type: 'refusal', category: null }
  }
};

/**
 * A stream whose requested model starts, writes, then declines and hands over to `claude-opus-4-8`, relabelling its
 * snapshot as the SDK does, and which stops when aborted.
 */
function decliningStream() {
  const listeners: Array<(event: unknown) => void> = [];
  let fail: (error: Error) => void = () => undefined;
  const started = { model: 'claude-opus-5-5', stop_reason: null, content: [], usage: usage(1_000, 40) };
  const stream = {
    aborted: false,
    currentMessage: started as Record<string, unknown>,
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
        queueMicrotask(() => {
          listeners.forEach((listener) => listener({ type: 'message_start', message: started }));
          stream.currentMessage = { ...started, model: 'claude-opus-4-8' };
          listeners.forEach((listener) => listener(HANDOVER));
        });
      })
  };

  return stream;
}

/** A stream that emits `events`, then settles with `outcome`: a message it answers with, or an error it fails with. */
function scriptedStream(snapshot: Record<string, unknown>, events: unknown[], outcome: { error: Error } | 'answer') {
  const listeners: Array<(event: unknown) => void> = [];
  const stream = {
    currentMessage: snapshot,
    on: (_name: string, listener: (event: unknown) => void) => {
      listeners.push(listener);

      return stream;
    },
    abort: () => undefined,
    finalMessage: async () => {
      for (const event of events) listeners.forEach((listener) => listener(event));
      if (outcome !== 'answer') throw outcome.error;

      return snapshot;
    }
  };

  return stream;
}

function call(overrides: Record<string, unknown> = {}) {
  return {
    request: { role: 'card' as const, system: 'Card the page.', content: [] },
    roleModel: { model: 'claude-opus-5-5', effort: 'low' as const },
    maxTokens: 1_000,
    record: vi.fn(),
    reserveFallback: async () => undefined,
    ...overrides
  };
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
      undefined,
      true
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
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      'claude-opus-5-5',
      expect.objectContaining({ inputTokens: 1_000, outputTokens: 40 }),
      expect.any(Number),
      undefined,
      true
    );
  });

  it('reports a truncated answer whose fallback the budget refused as the budget error', async () => {
    const truncatedAfterHandover = message({
      stop_reason: 'max_tokens',
      content: [{ type: 'text', text: '{"summ' }],
      usage: { ...usage(10, 5), iterations: null }
    });
    streams.next = () => scriptedStream(truncatedAfterHandover as never, [HANDOVER], 'answer');
    const reserveFallback = async () => {
      throw new BudgetExceededError('card', 1);
    };

    try {
      const answer = new AnthropicAdapter('test').structured(
        call({ reserveFallback }),
        z.object({ summary: z.string() })
      );

      await expect(answer).rejects.toBeInstanceOf(BudgetExceededError);
    } finally {
      streams.next = null;
    }
  });
});

describe('AnthropicAdapter late fallback refusal', () => {
  it('reports a fallback the budget refused after the answer finished, instead of the answer', async () => {
    streams.next = () =>
      scriptedStream(
        message({
          content: [{ type: 'text', text: '{"summary":"ok"}' }],
          usage: { ...usage(10, 5), iterations: null }
        }),
        [HANDOVER],
        'answer'
      );
    const reserveFallback = () =>
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new BudgetExceededError('card', 1)), 0);
      });

    try {
      await expect(
        new AnthropicAdapter('test').structured(call({ reserveFallback }), z.object({ summary: z.string() }))
      ).rejects.toBeInstanceOf(BudgetExceededError);
    } finally {
      streams.next = null;
    }
  });
});

describe('AnthropicAdapter structured answers', () => {
  const schema = z.object({ summary: z.string() });

  it('reads JSON that a mid-output fallback split across text blocks', async () => {
    const split = message({
      model: 'claude-opus-4-8',
      content: [{ type: 'text', text: '{"summary": "Add' }, HANDOVER.content_block, { type: 'text', text: 'ing"}' }],
      usage: { ...usage(10, 5), iterations: null }
    });
    streams.next = () => scriptedStream(split as never, [], 'answer');

    try {
      await expect(new AnthropicAdapter('test').structured(call(), schema)).resolves.toEqual({ summary: 'Adding' });
    } finally {
      streams.next = null;
    }
  });

  it('rejects an answer that does not match the schema', async () => {
    const wrong = message({ content: [{ type: 'text', text: '{"title": "x"}' }], usage: { ...usage(10, 5) } });
    streams.next = () => scriptedStream(wrong as never, [], 'answer');

    try {
      await expect(new AnthropicAdapter('test').structured(call(), schema)).rejects.toBeInstanceOf(ModelSchemaError);
    } finally {
      streams.next = null;
    }
  });

  it('keeps the connection error of a stream that broke after its stop reason, and records its usage', async () => {
    const cut = message({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '{"summary": "Adding a meter."}' }],
      usage: { ...usage(10, 5) }
    });
    const lost = new Error('Connection reset');
    streams.next = () => scriptedStream(cut as never, [], { error: lost });
    const record = vi.fn();

    try {
      await expect(new AnthropicAdapter('test').structured(call({ record }), schema)).rejects.toBe(lost);
    } finally {
      streams.next = null;
    }

    expect(record).toHaveBeenCalledWith(
      'claude-opus-5-5',
      expect.objectContaining({ outputTokens: 5 }),
      expect.any(Number),
      undefined,
      true
    );
  });
});

describe('AnthropicAdapter sticky fallback', () => {
  const served = () =>
    message({
      model: 'claude-opus-4-8',
      content: [{ type: 'text', text: '{"summary": "ok"}' }],
      usage: { ...usage(10, 5), iterations: [{ type: 'message', model: 'claude-opus-4-8', ...usage(10, 5) }] }
    });

  it('reserves the fallback when the stream starts on it without a fallback block', async () => {
    const snapshot = served();
    streams.next = () => scriptedStream(snapshot as never, [{ type: 'message_start', message: snapshot }], 'answer');
    const reserveFallback = vi.fn(async () => undefined);

    try {
      const answer = await new AnthropicAdapter('test').structured(
        call({ reserveFallback }),
        z.object({ summary: z.string() })
      );

      expect(answer).toEqual({ summary: 'ok' });
    } finally {
      streams.next = null;
    }

    expect(reserveFallback).toHaveBeenCalledWith('claude-opus-4-8');
  });

  it('stops the stream when the budget refuses the sticky fallback', async () => {
    const snapshot = served();
    const listeners: Array<(event: unknown) => void> = [];
    let fail: (error: Error) => void = () => undefined;
    const sticky = {
      currentMessage: snapshot,
      on: (_name: string, listener: (event: unknown) => void) => {
        listeners.push(listener);

        return sticky;
      },
      abort: () => {
        fail(new Error('Request was aborted.'));
      },
      finalMessage: () =>
        new Promise((resolve, reject) => {
          fail = reject;
          queueMicrotask(() => {
            listeners.forEach((listener) => listener({ type: 'message_start', message: { model: 'claude-opus-4-8' } }));
            setTimeout(() => resolve(snapshot), 0);
          });
        })
    };
    streams.next = () => sticky;
    const reserveFallback = vi.fn(async () => {
      throw new BudgetExceededError('card', 1);
    });

    try {
      const answer = new AnthropicAdapter('test').structured(
        call({ reserveFallback }),
        z.object({ summary: z.string() })
      );

      await expect(answer).rejects.toBeInstanceOf(BudgetExceededError);
    } finally {
      streams.next = null;
    }

    expect(reserveFallback).toHaveBeenCalledWith('claude-opus-4-8');
  });
});
