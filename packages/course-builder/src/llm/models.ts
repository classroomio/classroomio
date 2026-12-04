export type CourseBuilderRole =
  | 'card'
  | 'planner'
  | 'sectionPlanner'
  | 'writer'
  | 'quiz'
  | 'conformance'
  | 'checker'
  | 'repair'
  | 'pageTheme';

export const COURSE_BUILDER_ROLES: readonly CourseBuilderRole[] = [
  'card',
  'planner',
  'sectionPlanner',
  'writer',
  'quiz',
  'conformance',
  'checker',
  'repair',
  'pageTheme'
];

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

export type Effort = (typeof EFFORTS)[number];

export interface RoleModel {
  model: string;
  effort: Effort;
  /** The most output tokens one request of the role may use, thinking included. The router's default when absent. */
  maxTokens?: number;
}

/** Which model and effort each pipeline step uses. */
export const DEFAULT_ROLE_MODELS: Record<CourseBuilderRole, RoleModel> = {
  card: { model: 'claude-haiku-5-5', effort: 'low' },
  planner: { model: 'claude-sonnet-5-5', effort: 'high' },
  sectionPlanner: { model: 'claude-haiku-5-5', effort: 'high', maxTokens: 100_000 },
  writer: { model: 'claude-haiku-5-5', effort: 'high' },
  quiz: { model: 'claude-haiku-5-5', effort: 'high' },
  conformance: { model: 'claude-haiku-5-5', effort: 'low' },
  checker: { model: 'claude-haiku-5-5', effort: 'medium' },
  repair: { model: 'claude-haiku-5-5', effort: 'medium' },
  pageTheme: { model: 'claude-haiku-5-5', effort: 'low', maxTokens: 16_000 }
};

/** USD per million tokens. */
export interface TokenPrices {
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

export interface ModelPricing {
  standard: TokenPrices;
  /** Prices for every token of a request whose prompt is longer than `threshold` tokens. */
  longPrompt?: { threshold: number; prices: TokenPrices };
}

/**
 * List prices by model. Anthropic's checked on 27 November 2026 (platform.claude.com/docs/en/about-claude/pricing); the
 * Claude 5 and Opus 4.8 rows are the models Anthropic's server-side refusal fallback answers with.
 */
export const MODEL_PRICING: Record<string, ModelPricing> = {
  'claude-opus-5-5': {
    standard: { input: 4, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 }
  },
  'claude-sonnet-5-5': {
    standard: { input: 2, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1, output: 10 }
  },
  'claude-haiku-5-5': {
    standard: { input: 0.1, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5 },
    longPrompt: {
      threshold: 100_000,
      prices: { input: 0.5, cacheWrite5m: 0.625, cacheWrite1h: 1, cacheRead: 0.05, output: 2.5 }
    }
  },
  'claude-opus-5': {
    standard: { input: 5, cacheWrite5m: 6.25, cacheWrite1h: 10, cacheRead: 0.5, output: 25 }
  },
  'claude-opus-4-8': {
    standard: { input: 5, cacheWrite5m: 6.25, cacheWrite1h: 10, cacheRead: 0.5, output: 25 }
  },
  'claude-sonnet-5': {
    standard: { input: 2, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.2, output: 10 }
  }
};

/**
 * Models that accept Anthropic's server-side refusal fallback (`fallbacks: "default"`), with the models that may answer
 * in their place.
 */
export const SERVER_FALLBACK_MODELS: Record<string, string[]> = {
  'claude-opus-5-5': ['claude-opus-5', 'claude-opus-4-8'],
  'claude-sonnet-5-5': ['claude-sonnet-5']
};

export const MODELS_WITH_SERVER_FALLBACK = new Set(Object.keys(SERVER_FALLBACK_MODELS));

/** The role models, with `overrides` laid over them role by role; a partial override keeps the rest of the default. */
export function resolveRoleModels(
  overrides: Partial<Record<CourseBuilderRole, Partial<RoleModel>>> = {}
): Record<CourseBuilderRole, RoleModel> {
  const resolved = { ...DEFAULT_ROLE_MODELS };

  for (const [role, override] of Object.entries(overrides) as Array<[CourseBuilderRole, Partial<RoleModel>]>) {
    resolved[role] = { ...DEFAULT_ROLE_MODELS[role], ...override };
  }

  return resolved;
}
