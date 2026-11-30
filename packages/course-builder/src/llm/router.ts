import type * as z from 'zod/v4';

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

export interface ClientBudget {
  limitUsd: number;
  /** Spent by earlier stages of the same build, with other clients. */
  spentUsd?: number;
}

export interface RoutedClientOptions {
  /** Anthropic API key; `adapter` replaces the client it makes. */
  apiKey?: string;
  roleModels?: Partial<Record<CourseBuilderRole, Partial<RoleModel>>>;
  ledger?: UsageLedger;
  maxRetries?: number;
  /** No request is sent once the build has spent this much; requests already running finish. */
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
  private reservedUsd = 0;
  private inFlight = 0;
  private settleWaiters: Array<() => void> = [];

  constructor(options: RoutedClientOptions) {
    this.ledger = options.ledger ?? new UsageLedger();
    this.budget = options.budget ?? null;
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
    return this.run(request, (adapter, call) => adapter.structured(call, request.schema));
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

  /** The most a request can cost: its model's price, or a server-side fallback model's when that is higher. */
  private reservationOf(roleModel: RoleModel, promptChars: number, maxTokens: number): number {
    const models = [roleModel.model, ...(SERVER_FALLBACK_MODELS[roleModel.model] ?? [])];

    return Math.max(...models.map((model) => maxCostOfRequest(model, promptChars, maxTokens)));
  }

  private async run<Result>(
    request: LlmRequest,
    send: (adapter: ModelAdapter, call: Parameters<ModelAdapter['cited']>[0]) => Promise<Result>
  ): Promise<Result> {
    const roleModel = this.roleModels[request.role];
    const adapter = this.adapter!;
    const maxTokens = request.maxTokens ?? roleModel.maxTokens ?? DEFAULT_MAX_TOKENS;
    const promptChars = request.system.length + JSON.stringify(request.content).length;
    const reservationUsd = this.budget ? this.reservationOf(roleModel, promptChars, maxTokens) : 0;
    await this.admit(request, reservationUsd);

    const record: AdapterCall['record'] = (model, usage, durationMs, marked) => {
      this.ledger.add(request.role, isPriced(model) ? model : roleModel.model, usage, durationMs, marked);
    };

    try {
      return await send(adapter, { request, roleModel, maxTokens, record });
    } finally {
      if (this.budget) this.release(reservationUsd);
    }
  }

  /**
   * Waits until the budget can cover a request's most possible cost on top of what the requests in flight may still
   * cost, so concurrent requests cannot all pass a check that each passes alone. With nothing in flight a request goes
   * ahead while anything is left, so a build overshoots by one request at most. Throws once the budget is spent.
   */
  private async admit(request: LlmRequest, reservationUsd: number): Promise<void> {
    const budget = this.budget;
    if (!budget) return;

    for (;;) {
      request.signal?.throwIfAborted();
      if (this.spentUsd >= budget.limitUsd) throw new BudgetExceededError(request.role, budget.limitUsd);

      const fits = this.spentUsd + this.reservedUsd + reservationUsd <= budget.limitUsd;
      if (fits || this.inFlight === 0) {
        this.reservedUsd += reservationUsd;
        this.inFlight += 1;

        return;
      }

      await new Promise<void>((resolve) => {
        const wake = () => {
          request.signal?.removeEventListener('abort', wake);
          resolve();
        };
        this.settleWaiters.push(wake);
        request.signal?.addEventListener('abort', wake, { once: true });
      });
    }
  }

  private release(reservationUsd: number): void {
    this.reservedUsd -= reservationUsd;
    this.inFlight -= 1;
    for (const wake of this.settleWaiters.splice(0)) wake();
  }
}
