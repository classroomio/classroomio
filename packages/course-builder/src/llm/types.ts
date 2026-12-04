import type * as z from 'zod/v4';

import type { CourseBuilderRole, RoleModel } from './models';
import type { MarkerCounts, TokenUsage, UsageLedger } from './usage';

/** Prompt text. `cache` ends a shared prefix Anthropic may cache. */
export interface TextPart {
  type: 'text';
  text: string;
  cache?: true;
}

/** One page range a cited answer may quote, as numbered blocks. */
export interface SourceDocument {
  title: string;
  url: string;
  blocks: string[];
}

/** Documents a cited answer draws on, shown to the model as numbered blocks it cites by id. */
export interface SourcesPart {
  type: 'sources';
  sources: SourceDocument[];
}

export type ContentPart = TextPart | SourcesPart;

export interface LlmRequest {
  role: CourseBuilderRole;
  /** Stable instructions. Cached, so keep anything that varies per request out of it. */
  system: string;
  content: ContentPart[];
  maxTokens?: number;
  signal?: AbortSignal;
}

/** Blocks `startBlockIndex` up to, not including, `endBlockIndex` of the source at `sourceIndex` in the request. */
export interface SourceSpan {
  sourceIndex: number;
  startBlockIndex: number;
  endBlockIndex: number;
}

export interface CitedTextPart {
  text: string;
  citations: SourceSpan[];
}

/** What every model client gives the pipeline. */
export interface LlmClient {
  readonly ledger: UsageLedger;
  /** What the build has spent: earlier stages plus this client's requests. */
  readonly spentUsd: number;
  modelFor(role: CourseBuilderRole): RoleModel;
  /** Returns output that matches `schema`. Throws on refusal, truncation or an invalid response. */
  structured<Schema extends z.ZodType>(request: LlmRequest & { schema: Schema }): Promise<z.infer<Schema>>;
  /** Returns prose split into parts, each with the spans of the request's sources it cites. */
  cited(request: LlmRequest): Promise<CitedTextPart[]>;
}

/** One request as the router hands it to the adapter. */
export interface AdapterCall {
  request: LlmRequest;
  roleModel: RoleModel;
  maxTokens: number;
  /**
   * Records the usage of one attempt, priced at the model that ran it, or at no cost when Anthropic does not bill it;
   * called before any error is thrown.
   */
  record: (model: string, usage: TokenUsage, durationMs: number, marked?: MarkerCounts, billed?: boolean) => void;
  /**
   * Reserves the budget a server-side refusal fallback to `model` may spend, as the fallback starts: the request's own
   * reservation covers only the attempt that declined. Rejects with `BudgetExceededError` when the budget cannot cover
   * it.
   */
  reserveFallback: (model: string) => Promise<void>;
}

/** Sends requests to the model API. Budgets and the ledger stay with the router. */
export interface ModelAdapter {
  structured<Schema extends z.ZodType>(call: AdapterCall, schema: Schema): Promise<z.infer<Schema>>;
  cited(call: AdapterCall): Promise<CitedTextPart[]>;
}

export class ModelRefusalError extends Error {
  constructor(
    readonly role: CourseBuilderRole,
    readonly category: string | null
  ) {
    super(`The model declined the ${role} request${category ? ` (${category})` : ''}`);
  }
}

export class ModelTruncatedError extends Error {
  constructor(readonly role: CourseBuilderRole) {
    super(`The ${role} response hit its output limit before finishing`);
  }
}

export class ModelSchemaError extends Error {
  constructor(readonly role: CourseBuilderRole) {
    super(`The ${role} response did not match the schema`);
  }
}

export class BudgetExceededError extends Error {
  constructor(
    readonly role: CourseBuilderRole,
    readonly limitUsd: number
  ) {
    super(`The build's budget of $${limitUsd} is spent; the ${role} request was not sent`);
  }
}

/** A role's model cannot be used: no known price, or no adapter to send its requests. */
export class ModelConfigError extends Error {}
