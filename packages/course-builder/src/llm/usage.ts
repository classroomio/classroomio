import { MODEL_PRICING, type CourseBuilderRole } from './models';

export interface TokenUsage {
  inputTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export interface UsageEntry extends TokenUsage {
  role: CourseBuilderRole;
  /** The model that answered, which a refusal fallback can make another than the role's. */
  model: string;
  costUsd: number;
  /** False for an attempt Anthropic does not bill, such as an unbilled refusal before any output; it costs nothing. */
  billed: boolean;
  durationMs: number;
  /** When the response finished, in epoch milliseconds. */
  endedAt: number;
  /** Block-id markers the model wrote and kept. */
  markers: number;
  /** Markers dropped because they named no shown block or sat on a heading. */
  markerErrors: number;
}

export interface MarkerCounts {
  markers: number;
  markerErrors: number;
}

const MILLION = 1_000_000;

/** Whether a model has a price, so its cost can be counted and budgeted. */
export function isPriced(model: string): boolean {
  return model in MODEL_PRICING;
}

/**
 * Cost of one request in USD. Returns 0 for a model without a known price; the router refuses to start with one, so
 * only usage recorded by hand can be unpriced.
 */
export function costOfUsage(model: string, usage: TokenUsage): number {
  const pricing = MODEL_PRICING[model];
  if (!pricing) return 0;

  const promptTokens = usage.inputTokens + usage.cacheWrite5mTokens + usage.cacheWrite1hTokens + usage.cacheReadTokens;
  const isLongPrompt = pricing.longPrompt !== undefined && promptTokens > pricing.longPrompt.threshold;
  const prices = isLongPrompt && pricing.longPrompt ? pricing.longPrompt.prices : pricing.standard;

  const cost =
    usage.inputTokens * prices.input +
    usage.cacheWrite5mTokens * prices.cacheWrite5m +
    usage.cacheWrite1hTokens * prices.cacheWrite1h +
    usage.cacheReadTokens * prices.cacheRead +
    usage.outputTokens * prices.output;

  return cost / MILLION;
}

/** Characters per token assumed when a prompt is priced before it is sent; low on purpose, so the estimate errs high. */
const CHARS_PER_TOKEN_ESTIMATE = 3;

/**
 * The most one request can cost before it is sent: its prompt priced from its length as a five-minute cache write, the
 * dearest way the adapter can bill it, plus every output token it may write. Returns 0 for a model without a known
 * price, as `costOfUsage` does.
 */
export function maxCostOfRequest(model: string, promptChars: number, maxOutputTokens: number): number {
  const promptTokens = Math.ceil(promptChars / CHARS_PER_TOKEN_ESTIMATE);

  return costOfUsage(model, {
    inputTokens: 0,
    cacheWrite5mTokens: promptTokens,
    cacheWrite1hTokens: 0,
    cacheReadTokens: 0,
    outputTokens: maxOutputTokens
  });
}

/** Collects every model call of one build, for cost reports and budget checks. */
export class UsageLedger {
  readonly entries: UsageEntry[] = [];

  add(
    role: CourseBuilderRole,
    model: string,
    usage: TokenUsage,
    durationMs: number,
    marked: MarkerCounts = { markers: 0, markerErrors: 0 },
    billed = true
  ): UsageEntry {
    const costUsd = billed ? costOfUsage(model, usage) : 0;
    const endedAt = Date.now();
    const entry: UsageEntry = { role, model, ...usage, costUsd, billed, durationMs, endedAt, ...marked };
    this.entries.push(entry);

    return entry;
  }

  get totalCostUsd(): number {
    return this.entries.reduce((total, entry) => total + entry.costUsd, 0);
  }

  byRole(): Record<string, { calls: number; costUsd: number; inputTokens: number; outputTokens: number }> {
    const summary: Record<string, { calls: number; costUsd: number; inputTokens: number; outputTokens: number }> = {};

    for (const entry of this.entries) {
      const row = (summary[entry.role] ??= { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 });
      row.calls += 1;
      row.costUsd += entry.costUsd;
      row.inputTokens +=
        entry.inputTokens + entry.cacheWrite5mTokens + entry.cacheWrite1hTokens + entry.cacheReadTokens;
      row.outputTokens += entry.outputTokens;
    }

    return summary;
  }
}
