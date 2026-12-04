import { describe, expect, it, vi } from 'vitest';
import * as z from 'zod/v4';
import { RoutedClient, type BudgetReservations } from './router';
import {
  BudgetExceededError,
  ModelConfigError,
  ModelRefusalError,
  type AdapterCall,
  type LlmRequest,
  type ModelAdapter
} from './types';
import { maxCostOfRequest } from './usage';

const NO_TOKENS = { inputTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0 };

/** An adapter whose requests never leave the test: each waits until the test finishes it at a chosen output size. */
function heldAdapter() {
  const pending: Array<{ call: AdapterCall; finish: (outputTokens: number) => void }> = [];
  const adapter: ModelAdapter = {
    structured: (call) => adapter.cited(call) as never,
    cited: (call) =>
      new Promise((resolve) => {
        pending.push({
          call,
          finish: (outputTokens) => {
            call.record(call.roleModel.model, { ...NO_TOKENS, outputTokens }, 1);
            resolve([]);
          }
        });
      })
  };

  return { adapter, pending };
}

/** An adapter that answers at once, recording one output token, or refuses when told to. */
function answeringAdapter(options: { refuse?: boolean } = {}) {
  const calls: AdapterCall[] = [];
  const adapter: ModelAdapter = {
    structured: async (call) => {
      calls.push(call);
      call.record(call.roleModel.model, { ...NO_TOKENS, outputTokens: 1 }, 1);
      if (options.refuse) throw new ModelRefusalError(call.request.role, null);

      return { ok: true } as never;
    },
    cited: async (call) => {
      calls.push(call);
      call.record(call.roleModel.model, { ...NO_TOKENS, outputTokens: 1 }, 1);
      if (options.refuse) throw new ModelRefusalError(call.request.role, null);

      return [];
    }
  };

  return { adapter, calls };
}

const request = (role: LlmRequest['role']): LlmRequest => ({
  role,
  system: 'system',
  content: [{ type: 'text', text: 'page' }],
  maxTokens: 10_000
});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const SONNET_WRITER = { writer: { model: 'claude-sonnet-5-5' } };
const OPUS_CHECKER = { checker: { model: 'claude-opus-5-5', effort: 'medium' as const } };

/** An adapter whose every request is declined and handed to a fallback model, held until the test finishes it. */
function fallbackAdapter() {
  const pending: Array<() => void> = [];
  const fallbacks: string[] = [];
  const adapter: ModelAdapter = {
    structured: (call) => adapter.cited(call) as never,
    cited: async (call) => {
      call.record(call.roleModel.model, { ...NO_TOKENS, outputTokens: 10 }, 1);
      await call.reserveFallback('claude-opus-4-8');
      fallbacks.push('claude-opus-4-8');

      return new Promise((resolve) => {
        pending.push(() => {
          call.record('claude-opus-4-8', { ...NO_TOKENS, outputTokens: 100 }, 1);
          resolve([]);
        });
      });
    }
  };

  return { adapter, pending, fallbacks };
}

/** One build's reservations shared by several clients, as the job row keeps them across workers. */
function sharedReservations(limitUsd: number): BudgetReservations & { spentUsd: number; reservedUsd: number } {
  let held = 0;
  const store = {
    spentUsd: 0,
    reservedUsd: 0,
    async reserve(amountUsd: number) {
      if (store.spentUsd >= limitUsd) return 'spent' as const;
      if (held > 0 && store.spentUsd + store.reservedUsd + amountUsd > limitUsd) return 'wait' as const;

      store.reservedUsd += amountUsd;
      held += 1;

      return 'reserved' as const;
    },
    async settle(reservedUsd: number, costUsd: number) {
      store.reservedUsd -= reservedUsd;
      held -= 1;
      store.spentUsd += costUsd;
    }
  };

  return store;
}

describe('RoutedClient budget', () => {
  it('holds back a request the budget cannot cover on top of those in flight, and sends it once they settle', async () => {
    const worst = maxCostOfRequest('claude-sonnet-5-5', 100, 10_000);
    const { adapter, pending } = heldAdapter();
    const client = new RoutedClient({
      adapter,
      roleModels: SONNET_WRITER,
      budget: { limitUsd: worst * 2.5 }
    });

    const calls = [0, 1, 2].map(() => client.cited(request('writer')));
    await tick();
    expect(pending).toHaveLength(2);

    pending[0].finish(100);
    await tick();
    expect(pending).toHaveLength(3);

    pending[1].finish(100);
    pending[2].finish(100);
    await Promise.all(calls);
  });

  it('lets a lone request go while anything is left, and refuses once the budget is spent', async () => {
    const { adapter, pending } = heldAdapter();
    const client = new RoutedClient({ adapter, roleModels: SONNET_WRITER, budget: { limitUsd: 0.01 } });

    const first = client.cited(request('writer'));
    await tick();
    expect(pending).toHaveLength(1);
    pending[0].finish(10_000);
    await first;

    await expect(client.cited(request('writer'))).rejects.toBeInstanceOf(BudgetExceededError);
  });

  it('stops waiting when the request is aborted', async () => {
    const worst = maxCostOfRequest('claude-sonnet-5-5', 100, 10_000);
    const { adapter } = heldAdapter();
    const client = new RoutedClient({ adapter, roleModels: SONNET_WRITER, budget: { limitUsd: worst * 1.5 } });
    const controller = new AbortController();

    void client.cited(request('writer'));
    const waiting = client.cited({ ...request('writer'), signal: controller.signal });
    await tick();
    controller.abort(new Error('stopped'));

    await expect(waiting).rejects.toThrow('stopped');
  });

  it("reserves only the requested model's price up front, not a fallback model's", async () => {
    const opus55 = maxCostOfRequest('claude-opus-5-5', 100, 10_000);
    const { adapter, pending } = heldAdapter();
    const client = new RoutedClient({ adapter, roleModels: OPUS_CHECKER, budget: { limitUsd: opus55 * 2 } });

    void client.cited(request('checker'));
    void client.cited(request('checker'));
    await tick();

    expect(maxCostOfRequest('claude-opus-4-8', 100, 10_000)).toBeGreaterThan(opus55);
    expect(pending).toHaveLength(2);
  });

  it("reserves a refusal fallback's price when it starts, holding back the requests the rest cannot cover", async () => {
    const opus55 = maxCostOfRequest('claude-opus-5-5', 100, 10_000);
    const opus48 = maxCostOfRequest('claude-opus-4-8', 100, 10_000);
    const { adapter, pending, fallbacks } = fallbackAdapter();
    const client = new RoutedClient({
      adapter,
      roleModels: OPUS_CHECKER,
      budget: { limitUsd: opus55 + opus48 + 0.01 }
    });

    const first = client.cited(request('checker'));
    await tick();
    const second = client.cited(request('checker'));
    await tick();
    expect(fallbacks).toEqual(['claude-opus-4-8']);
    expect(pending).toHaveLength(1);

    pending[0]();
    await first;
    await tick();
    expect(pending).toHaveLength(2);

    pending[1]();
    await second;
  });

  it('fails a request whose fallback the budget cannot cover, and frees what it held', async () => {
    const opus55 = maxCostOfRequest('claude-opus-5-5', 100, 10_000);
    const { adapter, pending } = fallbackAdapter();
    const client = new RoutedClient({ adapter, roleModels: OPUS_CHECKER, budget: { limitUsd: opus55 * 1.5 } });

    await expect(client.cited(request('checker'))).rejects.toBeInstanceOf(BudgetExceededError);
    await expect(client.cited(request('checker'))).rejects.toBeInstanceOf(BudgetExceededError);
    expect(pending).toHaveLength(0);
  });

  it("keeps clients that share reservations within one budget, and adds each request's cost as it settles", async () => {
    vi.useFakeTimers();
    try {
      const worst = maxCostOfRequest('claude-sonnet-5-5', 100, 10_000);
      const reservations = sharedReservations(worst * 1.5);
      const first = heldAdapter();
      const second = heldAdapter();
      const budget = { limitUsd: worst * 1.5, reservations };
      const clientA = new RoutedClient({ adapter: first.adapter, roleModels: SONNET_WRITER, budget });
      const clientB = new RoutedClient({ adapter: second.adapter, roleModels: SONNET_WRITER, budget });

      const callA = clientA.cited(request('writer'));
      await vi.advanceTimersByTimeAsync(0);
      const callB = clientB.cited(request('writer'));
      await vi.advanceTimersByTimeAsync(0);
      expect(first.pending).toHaveLength(1);
      expect(second.pending).toHaveLength(0);

      first.pending[0].finish(100);
      await callA;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(second.pending).toHaveLength(1);
      expect(reservations.spentUsd).toBeCloseTo(100 * 10e-6, 10);

      second.pending[0].finish(100);
      await callB;
      expect(reservations.reservedUsd).toBeCloseTo(0, 10);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('RoutedClient routing', () => {
  it('sends the requests of each role to its model and records the model that answered', async () => {
    const answering = answeringAdapter();
    const client = new RoutedClient({ adapter: answering.adapter, roleModels: SONNET_WRITER });

    await client.cited(request('writer'));
    await client.structured({ ...request('checker'), schema: z.object({ ok: z.boolean() }) });

    expect(answering.calls.map((call) => call.roleModel.model)).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
    expect(client.ledger.entries.map((entry) => entry.model)).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
  });

  it('stops at the start when a role names a model without a price', () => {
    expect(
      () =>
        new RoutedClient({
          adapter: answeringAdapter().adapter,
          roleModels: { writer: { model: 'claude-unknown-9' } }
        })
    ).toThrow(ModelConfigError);
  });

  it('stops at the start when no adapter can send the requests', () => {
    expect(() => new RoutedClient({ roleModels: SONNET_WRITER })).toThrow(/no adapter to send its requests/);
  });

  it('uses the output limit set on a role for a request that names none', async () => {
    const anthropic = answeringAdapter();
    const client = new RoutedClient({
      adapter: anthropic.adapter,
      roleModels: { sectionPlanner: { model: 'claude-haiku-5-5', maxTokens: 100_000 } }
    });
    const { maxTokens: _requestLimit, ...withoutLimit } = request('sectionPlanner');

    await client.cited(withoutLimit);
    await client.cited(request('sectionPlanner'));

    expect(anthropic.calls.map((call) => call.maxTokens)).toEqual([100_000, 10_000]);
  });

  it('passes a refusal through, leaving the retries to the SDK', async () => {
    const { adapter, calls } = answeringAdapter({ refuse: true });
    const client = new RoutedClient({ adapter, roleModels: SONNET_WRITER });

    await expect(client.cited(request('writer'))).rejects.toBeInstanceOf(ModelRefusalError);
    expect(calls).toHaveLength(1);
  });

  it('prices usage reported under an unknown model name at the role model', async () => {
    const adapter: ModelAdapter = {
      structured: async () => ({}) as never,
      cited: async (call) => {
        call.record('claude-sonnet-5-5-snapshot', { ...NO_TOKENS, outputTokens: 1_000 }, 1);

        return [];
      }
    };
    const client = new RoutedClient({ adapter, roleModels: SONNET_WRITER });

    await client.cited(request('writer'));

    expect(client.ledger.entries[0]).toMatchObject({ model: 'claude-sonnet-5-5', costUsd: 0.01 });
  });
});

function budgetHeldAdapter() {
  const pending: Array<() => void> = [];
  const cited = (call: AdapterCall) =>
    new Promise<[]>((resolve) => {
      pending.push(() => {
        call.record(call.roleModel.model, { ...NO_TOKENS, outputTokens: 100 }, 1);
        resolve([]);
      });
    });
  const adapter: ModelAdapter = { structured: (call) => cited(call) as never, cited };

  return { adapter, pending };
}

describe('RoutedClient budget waits', () => {
  it('removes its abort listener from the shared signal once a wait for budget ends', async () => {
    const worst = maxCostOfRequest('claude-haiku-5-5', 100, 10_000);
    const { adapter, pending } = budgetHeldAdapter();
    const client = new RoutedClient({
      adapter,
      roleModels: { writer: { model: 'claude-haiku-5-5' } },
      budget: { limitUsd: worst * 100 }
    });
    const controller = new AbortController();
    let listeners = 0;
    const { addEventListener, removeEventListener } = controller.signal;
    controller.signal.addEventListener = (...args: Parameters<AbortSignal['addEventListener']>) => {
      listeners += 1;
      addEventListener.apply(controller.signal, args);
    };
    controller.signal.removeEventListener = (...args: Parameters<AbortSignal['removeEventListener']>) => {
      listeners -= 1;
      removeEventListener.apply(controller.signal, args);
    };
    const request: LlmRequest = {
      role: 'writer',
      system: 'system',
      content: [{ type: 'text', text: 'page' }],
      maxTokens: 10_000,
      signal: controller.signal
    };

    const first = client.cited(request);
    const second = client.cited({ ...request, maxTokens: 1_000_000 });
    await tick();
    expect(pending).toHaveLength(1);
    expect(listeners).toBe(1);

    pending[0]();
    await first;
    await tick();
    pending[1]();
    await second;

    expect(listeners).toBe(0);
  });
});

describe('RoutedClient settlement', () => {
  it('settles every hold and keeps the answer when one settlement fails', async () => {
    const settled: number[] = [];
    const reservations: BudgetReservations = {
      async reserve() {
        return 'reserved' as const;
      },
      async settle(reservedUsd) {
        settled.push(reservedUsd);
        if (settled.length === 1) throw new Error('store unavailable');
      }
    };
    const adapter: ModelAdapter = {
      structured: (call) => adapter.cited(call) as never,
      cited: async (call) => {
        await call.reserveFallback('claude-opus-4-8');
        call.record(call.roleModel.model, { ...NO_TOKENS, outputTokens: 1 }, 1);

        return [];
      }
    };
    const client = new RoutedClient({ adapter, roleModels: OPUS_CHECKER, budget: { limitUsd: 100, reservations } });

    await expect(client.cited(request('checker'))).resolves.toEqual([]);
    expect(settled).toHaveLength(2);
  });

  it('keeps the original error when a settlement also fails', async () => {
    const reservations: BudgetReservations = {
      async reserve() {
        return 'reserved' as const;
      },
      async settle() {
        throw new Error('store unavailable');
      }
    };
    const { adapter } = answeringAdapter({ refuse: true });
    const client = new RoutedClient({ adapter, roleModels: OPUS_CHECKER, budget: { limitUsd: 100, reservations } });

    await expect(client.cited(request('checker'))).rejects.toBeInstanceOf(ModelRefusalError);
  });

  it('reserves the serialized output schema with a structured request', async () => {
    const reserved: number[] = [];
    const reservations: BudgetReservations = {
      async reserve(amountUsd) {
        reserved.push(amountUsd);

        return 'reserved' as const;
      },
      async settle() {
        return undefined;
      }
    };
    const { adapter } = answeringAdapter();
    const client = new RoutedClient({ adapter, roleModels: OPUS_CHECKER, budget: { limitUsd: 10, reservations } });
    const schema = z.object({
      summary: z.string(),
      points: z.array(z.object({ label: z.string(), value: z.number() }))
    });

    await client.structured({ ...request('checker'), schema });

    const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
    const promptChars =
      'system'.length +
      JSON.stringify([{ type: 'text', text: 'page' }]).length +
      JSON.stringify(betaZodOutputFormat(schema).schema).length;
    expect(reserved).toEqual([maxCostOfRequest('claude-opus-5-5', promptChars, 10_000)]);
  });
});
