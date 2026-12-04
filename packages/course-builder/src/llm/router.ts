import type * as z from 'zod/v4';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

import { AnthropicAdapter } from './anthropic-adapter';
import {
  COURSE_BUILDER_ROLES,
  resolveRoleModels,
  SERVER_FALLBACK_MODELS,
  type CourseBuilderRole,
  type RoleModel
} from './models';
import {
  BudgetExceededError,
  ModelConfigError,
  type AdapterCall,
  type CitedTextPart,
  type LlmClient,
  type LlmRequest,
  type ModelAdapter
} from './types';
import { isPriced, maxCostOfRequest, UsageLedger } from './usage';

const DEFAULT_MAX_TOKENS = 32_000;
/** How often a request held back for budget asks again, since requests in other processes settle unseen. */
const RESERVATION_RETRY_MS = 1_000;

/** The serialized output schema the adapter sends with a structured request, counted as prompt like the rest. */
function schemaChars<Schema extends z.ZodType>(schema: Schema): number {
  const { schema: jsonSchema } = betaZodOutputFormat(schema);

  return JSON.stringify(jsonSchema).length;
}

/**
 * The budget reservations of one build. A store shared by every client of the build, in every process, keeps all of
 * their requests within the budget together.
 */
export interface BudgetReservations {
  /**
   * Holds `amountUsd` for one request in one atomic step. `reserved` when what the build spent plus everything held
   * and this request still fits the budget, or when nothing is held and anything is left, so a build overshoots by one
   * request at most; `wait` when requests in flight hold the rest; `spent` once the budget is spent.
   */
  reserve(amountUsd: number): Promise<'reserved' | 'wait' | 'spent'>;
  /** Frees one reservation and adds what its request cost to the build's spend, in one step. */
  settle(reservedUsd: number, costUsd: number): Promise<void>;
}

export interface ClientBudget {
  limitUsd: number;
  /** Spent by earlier stages of the same build, with other clients. */
  spentUsd?: number;
  /** Shared with every other client of the build; without it, the budget counts this client's requests alone. */
  reservations?: BudgetReservations;
}

/** Reservations only one client's requests share, against what that client counts as spent. */
function clientReservations(limitUsd: number, spentUsd: () => number): BudgetReservations {
  let reservedUsd = 0;
  let held = 0;

  return {
    async reserve(amountUsd) {
      if (spentUsd() >= limitUsd) return 'spent';
      if (held > 0 && spentUsd() + reservedUsd + amountUsd > limitUsd) return 'wait';

      reservedUsd += amountUsd;
      held += 1;

      return 'reserved';
    },
    async settle(reserved) {
      reservedUsd -= reserved;
      held -= 1;
    }
  };
}

export interface RoutedClientOptions {
  /** Anthropic API key; `adapter` replaces the client it makes. */
  apiKey?: string;
  roleModels?: Partial<Record<CourseBuilderRole, Partial<RoleModel>>>;
  ledger?: UsageLedger;
  maxRetries?: number;
  /**
   * No request is sent once the build has spent this much; requests already running finish. A request is sent only once
   * its most possible cost is reserved, and a refusal fallback reserves its own when it starts.
   */
  budget?: ClientBudget;
  /** Sends the requests, replacing the Anthropic adapter; for tests. */
  adapter?: ModelAdapter;
}

/**
 * Sends each pipeline role's requests to its model and keeps one ledger and one budget across them. Settings that could
 * never run, or never be budgeted, stop the build when the client is made rather than half way: a model without a
 * price, or no adapter to send the requests.
 */
export class RoutedClient implements LlmClient {
  readonly ledger: UsageLedger;
  private readonly roleModels: Record<CourseBuilderRole, RoleModel>;
  private readonly adapter: ModelAdapter | null;
  private readonly budget: ClientBudget | null;
  private readonly reservations: BudgetReservations | null;
  private settleWaiters: Array<() => void> = [];

  constructor(options: RoutedClientOptions) {
    this.ledger = options.ledger ?? new UsageLedger();
    this.budget = options.budget ?? null;
    this.reservations = this.budget
      ? (this.budget.reservations ?? clientReservations(this.budget.limitUsd, () => this.spentUsd))
      : null;
    this.adapter =
      options.adapter ?? (options.apiKey ? new AnthropicAdapter(options.apiKey, options.maxRetries) : null);

    const configured = resolveRoleModels(options.roleModels);
    this.roleModels = Object.fromEntries(
      COURSE_BUILDER_ROLES.map((role) => [role, this.usable(role, configured[role])])
    ) as Record<CourseBuilderRole, RoleModel>;
  }

  /** What the build has spent: earlier stages plus this client's requests. */
  get spentUsd(): number {
    return (this.budget?.spentUsd ?? 0) + this.ledger.totalCostUsd;
  }

  modelFor(role: CourseBuilderRole): RoleModel {
    return this.roleModels[role];
  }

  async structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }): Promise<z.infer<Schema>> {
    return this.run(request, (adapter, call) => adapter.structured(call, request.schema), schemaChars(request.schema));
  }

  async cited(request: LlmRequest): Promise<CitedTextPart[]> {
    return this.run(request, (adapter, call) => adapter.cited(call));
  }

  /** The role's model when it can run here; throws when it cannot. */
  private usable(role: CourseBuilderRole, roleModel: RoleModel): RoleModel {
    if (!isPriced(roleModel.model)) {
      throw new ModelConfigError(
        `The ${role} role cannot use ${roleModel.model}: it has no price, so its cost could not be budgeted`
      );
    }
    if (!this.adapter) {
      throw new ModelConfigError(`The ${role} role cannot use ${roleModel.model}: no adapter to send its requests`);
    }

    return roleModel;
  }

  /**
   * The most a request can cost on `model`. A model the price list lacks is priced as the dearest model that may serve
   * the role's requests.
   */
  private maxCostOn(model: string, roleModel: RoleModel, promptChars: number, maxTokens: number): number {
    const models = isPriced(model) ? [model] : [roleModel.model, ...(SERVER_FALLBACK_MODELS[roleModel.model] ?? [])];

    return Math.max(...models.map((candidate) => maxCostOfRequest(candidate, promptChars, maxTokens)));
  }

  private async run<Result>(
    request: LlmRequest,
    send: (adapter: ModelAdapter, call: Parameters<ModelAdapter['cited']>[0]) => Promise<Result>,
    extraPromptChars = 0
  ): Promise<Result> {
    const roleModel = this.roleModels[request.role];
    const adapter = this.adapter!;
    const maxTokens = request.maxTokens ?? roleModel.maxTokens ?? DEFAULT_MAX_TOKENS;
    const promptChars = request.system.length + JSON.stringify(request.content).length + extraPromptChars;
    const held: number[] = [];
    let costUsd = 0;
    if (this.reservations) {
      held.push(await this.admit(request, maxCostOfRequest(roleModel.model, promptChars, maxTokens)));
    }

    const record: AdapterCall['record'] = (model, usage, durationMs, marked, billed) => {
      const pricedModel = isPriced(model) ? model : roleModel.model;
      const entry = this.ledger.add(request.role, pricedModel, usage, durationMs, marked, billed);
      costUsd += entry.costUsd;
    };
    const reserveFallback: AdapterCall['reserveFallback'] = async (model) => {
      if (!this.reservations) return;

      const amountUsd = this.maxCostOn(model, roleModel, promptChars, maxTokens);
      if ((await this.reservations.reserve(amountUsd)) !== 'reserved') {
        throw new BudgetExceededError(request.role, this.budget!.limitUsd);
      }
      held.push(amountUsd);
    };

    try {
      return await send(adapter, { request, roleModel, maxTokens, record, reserveFallback });
    } finally {
      if (this.reservations) {
        try {
          await this.settle(held, costUsd);
        } catch {
          // A settlement failure never replaces the request's outcome: it is the shared store's own error, and the
          // store sees it. Every hold was still attempted and the spend is already in the ledger.
        }
      }
    }
  }

  /**
   * Reserves a request's most possible cost, waiting while requests in flight hold the budget it needs, so concurrent
   * requests cannot all pass a check that each passes alone. Returns the amount held; throws once the budget is spent.
   */
  private async admit(request: LlmRequest, amountUsd: number): Promise<number> {
    for (;;) {
      request.signal?.throwIfAborted();
      const verdict = await this.reservations!.reserve(amountUsd);
      if (verdict === 'reserved') return amountUsd;
      if (verdict === 'spent') throw new BudgetExceededError(request.role, this.budget!.limitUsd);

      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(retry);
          request.signal?.removeEventListener('abort', wake);
          this.settleWaiters = this.settleWaiters.filter((waiter) => waiter !== wake);
          resolve();
        };
        const retry = setTimeout(wake, RESERVATION_RETRY_MS);
        this.settleWaiters.push(wake);
        request.signal?.addEventListener('abort', wake, { once: true });
      });
    }
  }

  /** Frees every hold the request took, even when one settlement rejects, and wakes the requests waiting for budget. */
  private async settle(held: number[], costUsd: number): Promise<void> {
    try {
      await Promise.all(
        held.map((reservedUsd, index) => this.reservations!.settle(reservedUsd, index === 0 ? costUsd : 0))
      );
    } finally {
      for (const wake of [...this.settleWaiters]) wake();
    }
  }
}
