import type { TokenBalance, TokenUsage } from '@cio/ai-assistant';
import {
  aggregateTokenUsageByUser,
  countRequests,
  getDailyTokenUsageHistory,
  getMonthlyTokenUsage,
  getOrgCreditBalance,
  insertTokenUsageAndDrainCredits,
  summarizePurchases
} from '@cio/db/queries/agent';
import type { UsageLeaderboardRow } from '@cio/db/queries/agent';
import type { DbOrTxClient } from '@cio/db/drizzle';

import { AppError } from '@cio/utils/errors';
import { startOfCurrentMonthUtc as startOfCurrentMonth } from '@cio/utils/functions';
import { LESSON_VIDEO_USAGE_NAME } from '@cio/utils/validation/lesson-video';

import { capturePlanLimitReached } from '../posthog';
import { getEffectiveOrgLimits } from '../organization/effective-limits';

// ─── Model Cost Multipliers ───────────────────────────────────────────────────

// Blended multiplier vs Gemini 3.1 Flash Lite baseline ($0.50/1M blended at 80/20 input/output mix); unknown → 1×.
// gemini-2.5-flash kept for backward compat with historical usage records.
const MODEL_COST_MULTIPLIER: Record<string, number> = {
  'gemini-3.1-flash-lite': 1,
  'gemini-2.5-flash': 1.5,
  'gpt-5.4-mini': 4,
  'claude-sonnet-4-6': 11,
  'claude-haiku-4-5-20251001': 1.5,
  'kimi-k2.6': 1,
  [LESSON_VIDEO_USAGE_NAME]: 1,
  // Non-LLM spend: billed as a flat charge via `recordFlatCostUnits`, so the
  // multiplier is never applied. Listed to keep this map a complete inventory.
  'supadata-youtube-captions': 1
};

function computeCostUnits(promptTokens: number, completionTokens: number, model: string): number {
  const multiplier = MODEL_COST_MULTIPLIER[model] ?? 1;
  return Math.round((promptTokens + completionTokens) * multiplier);
}

type AccountAiPool = {
  planName: string;
  allowance: number;
  accountRootId: string;
  accountOrgIds: string[];
};

/**
 * The AI pool an organization draws from: the account root's plan allowance plus its 'aiTokens' add-ons and
 * overrides, shared by the root and every child academy.
 */
async function getAccountAiPool(orgId: string, dbClient?: DbOrTxClient): Promise<AccountAiPool> {
  const effective = await (dbClient ? getEffectiveOrgLimits(orgId, dbClient) : getEffectiveOrgLimits(orgId));
  const activePlan = effective.plan;
  const planName = activePlan?.planName ?? 'BASIC';
  const payload = activePlan?.payload as Record<string, unknown> | null | undefined;
  const customAllowance = payload?.aiTokenAllowance as number | undefined;
  const { addonAmount, overrideAmount, limit } = effective.limits.aiTokens;
  const allowance = customAllowance === undefined ? limit : customAllowance + addonAmount + overrideAmount;

  return {
    planName,
    allowance,
    accountRootId: effective.accountRootId,
    accountOrgIds: effective.accountOrgIds
  };
}

async function getPlanAllowance(
  orgId: string,
  dbClient?: DbOrTxClient
): Promise<{ planName: string; allowance: number }> {
  const { planName, allowance } = await getAccountAiPool(orgId, dbClient);

  return { planName, allowance };
}

export async function getMonthlyUsage(orgId: string): Promise<number> {
  const pool = await getAccountAiPool(orgId);

  return getMonthlyTokenUsage(pool.accountOrgIds, startOfCurrentMonth());
}

export async function getCreditBalance(orgId: string): Promise<number> {
  const pool = await getAccountAiPool(orgId);

  return getOrgCreditBalance(pool.accountOrgIds);
}

export async function getTokenBalance(orgId: string, dbClient?: DbOrTxClient): Promise<TokenBalance> {
  const pool = await getAccountAiPool(orgId, dbClient);
  const [monthlyUsage, creditBalance] = await Promise.all([
    getMonthlyTokenUsage(pool.accountOrgIds, startOfCurrentMonth(), dbClient),
    getOrgCreditBalance(pool.accountOrgIds, dbClient)
  ]);

  const remainingAllowance = Math.max(0, pool.allowance - monthlyUsage);
  const remaining = remainingAllowance + creditBalance;

  return {
    used: monthlyUsage,
    allowance: pool.allowance,
    creditBalance,
    remaining
  };
}

/**
 * Requires `needed` units of an account's AI budget, or any at all when it is left out.
 * @throws AppError 402 TOKEN_LIMIT_REACHED
 */
export async function enforceTokenBalance(
  orgId: string,
  { needed = 1, dbClient }: { needed?: number; dbClient?: DbOrTxClient } = {}
): Promise<TokenBalance> {
  const balance = await getTokenBalance(orgId, dbClient);

  if (balance.remaining < needed) {
    const { planName } = await getPlanAllowance(orgId, dbClient);

    capturePlanLimitReached({
      orgId,
      limitType: 'ai_tokens',
      plan: planName,
      limit: balance.allowance,
      current: balance.used,
      blocked: true
    });

    throw new AppError('Token limit reached', 'TOKEN_LIMIT_REACHED', 402);
  }

  return balance;
}

export function computePurchasedTokenOverflow(params: {
  allowance: number;
  monthlyUsageBefore: number;
  requestTokens: number;
}): number {
  const allowanceRemainingBefore = Math.max(0, params.allowance - params.monthlyUsageBefore);

  return Math.max(0, params.requestTokens - allowanceRemainingBefore);
}

/** Record token usage after an LLM call; drains purchased credits when usage exceeds plan allowance. */
export async function recordTokenUsage(
  orgId: string,
  userId: string,
  courseId: string,
  usage: TokenUsage,
  model: string,
  dbClient?: DbOrTxClient
): Promise<void> {
  const costUnits = computeCostUnits(usage.promptTokens, usage.completionTokens, model);
  const pool = await getAccountAiPool(orgId, dbClient);

  await insertTokenUsageAndDrainCredits(
    {
      orgId,
      accountOrgIds: pool.accountOrgIds,
      creditOrgId: pool.accountRootId,
      userId,
      courseId,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      costUnits,
      model,
      planAllowance: pool.allowance,
      since: startOfCurrentMonth()
    },
    dbClient
  );
}

/**
 * Record a flat, non-token charge (a paid provider call) against the org's AI
 * budget, draining purchased credits once the plan allowance is spent.
 *
 * `recordTokenUsage` cannot express this: it derives `costUnits` from
 * `promptTokens + completionTokens`, so routing a flat charge through it would
 * write fabricated token counts into `ai_token_usage`. Here both token columns
 * stay `0` and `cost_units` carries the charge — safe because every aggregation
 * reads `COALESCE(cost_units, prompt_tokens + completion_tokens)`.
 */
export async function recordFlatCostUnits(
  orgId: string,
  userId: string,
  courseId: string,
  costUnits: number,
  model: string,
  dbClient?: DbOrTxClient
): Promise<void> {
  if (costUnits <= 0) {
    return;
  }

  const pool = await getAccountAiPool(orgId, dbClient);

  await insertTokenUsageAndDrainCredits(
    {
      orgId,
      accountOrgIds: pool.accountOrgIds,
      creditOrgId: pool.accountRootId,
      userId,
      courseId,
      promptTokens: 0,
      completionTokens: 0,
      costUnits,
      model,
      planAllowance: pool.allowance,
      since: startOfCurrentMonth()
    },
    dbClient
  );
}

export async function getOrgPlanName(orgId: string): Promise<string> {
  const { planName } = await getPlanAllowance(orgId);

  return planName;
}

export async function isOrgOnPaidPlan(orgId: string): Promise<boolean> {
  const planName = await getOrgPlanName(orgId);

  return planName !== 'BASIC';
}

// ─── Usage History ───────────────────────────────────────────────────────────

export interface DailyUsage {
  date: string;
  tokens: number;
}

export async function getUsageHistory(orgId: string): Promise<DailyUsage[]> {
  return getDailyTokenUsageHistory(orgId, startOfCurrentMonth());
}

export interface PurchasedSummary {
  totalPurchasedTokens: number;
  totalSpentCents: number;
  currency: 'USD';
  currentBalance: number;
  lastPurchaseAt: string | null;
}

export async function getPurchasedSummary(orgId: string): Promise<PurchasedSummary> {
  const pool = await getAccountAiPool(orgId);
  const [summary, currentBalance] = await Promise.all([
    summarizePurchases(pool.accountOrgIds),
    getOrgCreditBalance(pool.accountOrgIds)
  ]);

  return {
    totalPurchasedTokens: summary.totalPurchasedTokens,
    totalSpentCents: summary.totalSpentCents,
    currency: 'USD',
    currentBalance,
    lastPurchaseAt: summary.lastPurchaseAt
  };
}

export interface LeaderboardEntry {
  userId: string;
  fullname: string | null;
  email: string | null;
  avatarUrl: string | null;
  tokens: number;
  requests: number;
  favoriteModel: string | null;
  percentage: number;
}

export async function getTeamLeaderboard(orgId: string): Promise<{ entries: LeaderboardEntry[]; totalTokens: number }> {
  const rows: UsageLeaderboardRow[] = await aggregateTokenUsageByUser(orgId, startOfCurrentMonth());
  const totalTokens = rows.reduce((sum: number, row: UsageLeaderboardRow) => sum + row.tokens, 0);

  const entries: LeaderboardEntry[] = rows.map((row: UsageLeaderboardRow) => ({
    userId: row.userId,
    fullname: row.fullname,
    email: row.email,
    avatarUrl: row.avatarUrl,
    tokens: row.tokens,
    requests: row.requests,
    favoriteModel: row.favoriteModel,
    percentage: totalTokens > 0 ? row.tokens / totalTokens : 0
  }));

  return { entries, totalTokens };
}

export async function getDetailedUsage(orgId: string) {
  const start = startOfCurrentMonth();
  const [balance, history, requestsThisMonth] = await Promise.all([
    getTokenBalance(orgId),
    getDailyTokenUsageHistory(orgId, start),
    countRequests(orgId, start)
  ]);

  return { ...balance, history, requestsThisMonth };
}
