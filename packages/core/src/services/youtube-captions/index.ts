import {
  getYoutubeCaption,
  getActiveNegativeYoutubeCaption,
  upsertYoutubeCaption
} from '@cio/db/queries/youtube-caption';

import { getTokenBalance, recordFlatCostUnits } from '../agent/usage';
import { VIDEO_LEVEL_LANGUAGE_KEY, isVideoLevelUnavailableReason, resolveRequestLanguage } from './language';
import {
  CAPTION_FETCH_COST_UNITS,
  CAPTION_FETCH_MODEL_LABEL,
  canOrgFetchYoutubeCaptions,
  isSelfHostedInstance
} from './policy';
import { SupadataAdapter } from './supadata-adapter';
import type {
  YoutubeCaptionBilling,
  YoutubeCaptionBudget,
  YoutubeCaptionFetchResult,
  YoutubeCaptionOutcome,
  YoutubeCaptionUnavailable
} from './types';

const NEGATIVE_CACHE_TTL_HOURS = 24;
const ASYNC_PENDING_CACHE_TTL_MINUTES = 15;
/** `ai_token_usage.course_id` is NOT NULL but carries no FK, so unattributed spend uses the nil UUID. */
const UNATTRIBUTED_COURSE_ID = '00000000-0000-0000-0000-000000000000';
const PROVIDER_COST_CENTS_PER_CALL = 1;
const PROVIDER_COST_USD_PER_CALL = PROVIDER_COST_CENTS_PER_CALL / 100;
const RESERVE_RETRY_DELAYS_MS = [200, 400, 800, 1600, 3200];

export interface FetchAndCacheYoutubeCaptionsInput {
  youtubeVideoId: string;
  canonicalUrl: string;
  preferredLanguages?: string[];
  apiKey: string;
  billing: YoutubeCaptionBilling;
  /** Stops the fetch before the provider is called; a call already sent completes and is charged. */
  signal?: AbortSignal;
}

/**
 * The only function that spends money on captions.
 *
 * The plan gate runs before the cache read: a free org gets no YouTube
 * transcription at all, even when the captions are already cached and would
 * cost nothing. Neither the gate nor the balance check writes to the cache —
 * both are per-org verdicts, while `youtube_caption` is platform-wide.
 *
 * Transient provider errors rethrow so the job retries; the charge is still
 * recorded, because Supadata bills on request rather than on success.
 *
 * Billed to a caller's own `budget` (a course build's), the fetch skips the
 * plan gate and the balance check and debits nothing from the org: it reserves
 * the provider call against that budget instead, and is unavailable with
 * `budget_exhausted` when the budget cannot cover it.
 *
 * An aborted `signal` rejects with its reason before the provider is called, freeing a reservation already made.
 */
export async function fetchAndCacheYoutubeCaptions(
  input: FetchAndCacheYoutubeCaptionsInput
): Promise<YoutubeCaptionOutcome> {
  const { youtubeVideoId, canonicalUrl, preferredLanguages, apiKey, billing, signal } = input;
  signal?.throwIfAborted();
  const language = resolveRequestLanguage(preferredLanguages);

  if (!('budget' in billing) && !(await canOrgFetchYoutubeCaptions(billing.organizationId))) {
    return { unavailable: true, reason: 'plan_gated', providerCalls: 0 };
  }

  const cached = await getYoutubeCaption(youtubeVideoId, language);
  if (cached && cached.status === 'ready' && cached.text) {
    return {
      youtubeVideoId,
      language: cached.language,
      isGenerated: cached.isGenerated,
      text: cached.text,
      segments: (cached.segments as Array<{ start: number; end: number; text: string }>) ?? [],
      provider: 'supadata',
      sourceTrackKind: cached.isGenerated ? 'asr' : 'manual',
      providerCalls: 0
    };
  }

  const [languageNegative, videoNegative] = await Promise.all([
    getActiveNegativeYoutubeCaption(youtubeVideoId, language),
    getActiveNegativeYoutubeCaption(youtubeVideoId, VIDEO_LEVEL_LANGUAGE_KEY)
  ]);
  const negative = videoNegative ?? languageNegative;
  if (negative) {
    return { unavailable: true, reason: negative.unavailableReason ?? 'unavailable', providerCalls: 0 };
  }

  const selfHosted = isSelfHostedInstance();
  if ('budget' in billing) {
    const verdict = await reserveCaptionBudget(billing.budget, signal);
    if (verdict !== 'reserved') {
      return { unavailable: true, reason: 'budget_exhausted', providerCalls: 0 };
    }
    if (signal?.aborted) {
      await billing.budget.settle(PROVIDER_COST_USD_PER_CALL, 0);
      throw signal.reason;
    }
  } else if (!selfHosted) {
    const balance = await getTokenBalance(billing.organizationId);
    if (balance.remaining < CAPTION_FETCH_COST_UNITS) {
      return { unavailable: true, reason: 'token_limit_reached', providerCalls: 0 };
    }
  }

  signal?.throwIfAborted();
  const providerCalls = 1;
  const result = await callProviderAndBill({
    apiKey,
    youtubeVideoId,
    canonicalUrl,
    language,
    billing,
    providerCalls,
    selfHosted
  });

  if ('unavailable' in result) {
    await cacheUnavailable(youtubeVideoId, language, result.reason);

    return { ...result, providerCalls };
  }

  await upsertYoutubeCaption({
    youtubeVideoId,
    // Never `result.language`: a row written as `en-US` would not match the next `en` lookup.
    language,
    status: 'ready',
    unavailableReason: null,
    isGenerated: result.isGenerated,
    text: result.text,
    segments: result.segments,
    provider: 'supadata',
    sourceHash: null,
    costCents: PROVIDER_COST_CENTS_PER_CALL,
    fetchedAt: new Date().toISOString(),
    expiresAt: null
  });

  return { ...result, providerCalls };
}

/**
 * Holds one provider call's cost against a caller's budget. A `wait` verdict only means other reservations hold the
 * rest for now, so it is retried with backoff until the call's own signal aborts it; `spent` ends the wait at once.
 */
async function reserveCaptionBudget(budget: YoutubeCaptionBudget, signal?: AbortSignal): Promise<'reserved' | 'spent'> {
  for (let attempt = 0; ; attempt += 1) {
    const verdict = await budget.reserve(PROVIDER_COST_USD_PER_CALL);
    if (verdict !== 'wait') return verdict;

    signal?.throwIfAborted();
    const delayMs = RESERVE_RETRY_DELAYS_MS[Math.min(attempt, RESERVE_RETRY_DELAYS_MS.length - 1)];
    if (attempt >= RESERVE_RETRY_DELAYS_MS.length) return 'spent';

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      timer.unref?.();
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true }
      );
    });
  }
}

/** Charges the org, or the caller's budget, even when the call throws — Supadata bills on request. */
async function callProviderAndBill(input: {
  apiKey: string;
  youtubeVideoId: string;
  canonicalUrl: string;
  language: string;
  billing: YoutubeCaptionBilling;
  providerCalls: number;
  selfHosted: boolean;
}): Promise<YoutubeCaptionFetchResult | YoutubeCaptionUnavailable> {
  const { apiKey, youtubeVideoId, canonicalUrl, language, billing, providerCalls, selfHosted } = input;
  const adapter = new SupadataAdapter(apiKey);

  try {
    return await adapter.fetchNativeCaptions({ youtubeVideoId, canonicalUrl, language });
  } finally {
    await debitCaptionFetch(billing, providerCalls, selfHosted);
  }
}

/**
 * Records one provider call's cost against the reservation the fetch made. The settlement is a single atomic
 * statement, so a failure leaves the reservation held and the cost unrecorded; one retry recovers the transient
 * failure without losing the transcript, and over-counts at most one call's cost when the first attempt had committed.
 */
async function settleCaptionBudget(budget: YoutubeCaptionBudget, providerCalls: number): Promise<void> {
  const reserved = PROVIDER_COST_USD_PER_CALL;
  const cost = PROVIDER_COST_USD_PER_CALL * providerCalls;
  try {
    await budget.settle(reserved, cost);
  } catch {
    await budget.settle(reserved, cost);
  }
}

/**
 * Wrapped so a metering failure can never lose a transcript we already paid for. A caller's budget settles the
 * reservation the fetch made; the org is debited only when it pays.
 */
async function debitCaptionFetch(
  billing: YoutubeCaptionBilling,
  providerCalls: number,
  selfHosted: boolean
): Promise<void> {
  try {
    if ('budget' in billing) {
      await settleCaptionBudget(billing.budget, providerCalls);
      return;
    }
    if (providerCalls <= 0 || selfHosted) {
      return;
    }

    const costUnits = CAPTION_FETCH_COST_UNITS * providerCalls;
    const courseId = billing.courseId ?? UNATTRIBUTED_COURSE_ID;
    await recordFlatCostUnits(billing.organizationId, billing.userId, courseId, costUnits, CAPTION_FETCH_MODEL_LABEL);
  } catch (error) {
    console.error('debitCaptionFetch failed to record caption spend:', error);
  }
}

async function cacheUnavailable(youtubeVideoId: string, language: string, reason: string): Promise<void> {
  const isAsyncPending = reason === 'async_pending';
  const ttlMs = isAsyncPending
    ? ASYNC_PENDING_CACHE_TTL_MINUTES * 60 * 1000
    : NEGATIVE_CACHE_TTL_HOURS * 60 * 60 * 1000;

  const cacheLanguage = isVideoLevelUnavailableReason(reason) ? VIDEO_LEVEL_LANGUAGE_KEY : language;

  await upsertYoutubeCaption({
    youtubeVideoId,
    language: cacheLanguage,
    status: 'unavailable',
    unavailableReason: reason,
    isGenerated: false,
    text: null,
    segments: null,
    provider: 'supadata',
    sourceHash: null,
    costCents: PROVIDER_COST_CENTS_PER_CALL,
    fetchedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + ttlMs).toISOString()
  });
}
