import * as z from 'zod';
import { WEBHOOK_RETENTION_DAYS } from '@cio/utils/constants/webhook';

export const ZRetentionCompactPayload = z.object({
  /** Override default retention windows (in days). Optional. */
  windowDays: z
    .object({
      mediaJob: z.number().int().positive().optional(),
      jobStep: z.number().int().positive().optional(),
      deadLetterJob: z.number().int().positive().optional()
    })
    .optional()
});
export type TRetentionCompactPayload = z.infer<typeof ZRetentionCompactPayload>;

/**
 * Tiered thinning of lesson content version history. Milestone snapshots
 * (`manual`, `publish`) and the newest snapshot of each lesson language are
 * never pruned; autosave snapshots are kept at decreasing resolution as they age
 * so history stays useful without storing a full document copy per edit forever.
 */
export const ZLessonVersionRetentionPayload = z
  .object({
    /** Keep every autosave snapshot newer than this. */
    keepAllHours: z.number().int().positive().default(24),
    /** Between `keepAllHours` and here, keep the last snapshot of each hour. */
    hourlyDays: z.number().int().positive().default(7),
    /** Between `hourlyDays` and here, keep the last snapshot of each day. */
    dailyDays: z.number().int().positive().default(30),
    /** Hard cap on autosave snapshots per lesson language, regardless of age. */
    maxAutoPerLanguage: z.number().int().positive().default(50),
    /** Keep a block removed from every lesson restorable for this many days before purging it. */
    deletedBlockDays: z.number().int().positive().default(30),
    /** Keep every lesson revision newer than this many days. */
    revisionKeepAllDays: z.number().int().positive().default(2),
    /** Between `revisionKeepAllDays` and here, keep the last revision of each day. */
    revisionDailyDays: z.number().int().positive().default(30)
  })
  // The tiers must widen as they age. The pruning predicate tests the hourly
  // window before the daily one, so overlapping windows silently apply hourly
  // resolution to the range the operator meant to thin to daily.
  .refine((windows) => windows.keepAllHours <= windows.hourlyDays * 24, {
    message: 'keepAllHours must not exceed hourlyDays',
    path: ['keepAllHours']
  })
  .refine((windows) => windows.hourlyDays <= windows.dailyDays, {
    message: 'hourlyDays must not exceed dailyDays',
    path: ['hourlyDays']
  })
  .refine((windows) => windows.revisionKeepAllDays <= windows.revisionDailyDays, {
    message: 'revisionKeepAllDays must not exceed revisionDailyDays',
    path: ['revisionKeepAllDays']
  });
export type TLessonVersionRetentionPayload = z.infer<typeof ZLessonVersionRetentionPayload>;

export const ZDeadLetterCleanupPayload = z.object({
  olderThanDays: z.number().int().positive().default(180)
});
export type TDeadLetterCleanupPayload = z.infer<typeof ZDeadLetterCleanupPayload>;

/**
 * Start a lesson-video media job for an asset, retrying (with backoff) while
 * the organization is at `MAX_CONCURRENT_MEDIA_JOBS_PER_ORG`. This is how a
 * bulk upload (e.g. the dashboard Media Manager's 5-at-once picker) gets
 * admitted one at a time instead of the 2nd-5th upload's processing being
 * dropped outright: each upload enqueues one of these immediately, and
 * whichever ones don't win the organization's single concurrent slot keep
 * retrying until an earlier one finishes and frees it.
 */
export const ZAdmitMediaJobPayload = z.object({
  organizationId: z.string().min(1),
  assetId: z.string().min(1),
  storageKey: z.string().min(1),
  triggeredByProfileId: z.string().min(1),
  withTranscription: z.boolean().optional(),
  kind: z.enum(['pipeline', 'transcription']).default('pipeline')
});
export type TAdmitMediaJobInput = z.input<typeof ZAdmitMediaJobPayload>;
export type TAdmitMediaJobPayload = z.infer<typeof ZAdmitMediaJobPayload>;

/** Retention windows for diagnostic events and replaced package versions. */
export const ZScormRetentionPayload = z.object({
  unpinnedVersionDays: z.number().int().positive().default(30),
  eventOlderThanDays: z.number().int().positive().default(90)
});
export type TScormRetentionPayload = z.infer<typeof ZScormRetentionPayload>;

/**
 * Aggregation of raw analytics page events into the daily rollup tables.
 * Without `daysAgo` it rolls up yesterday and today so far; with it, only that
 * one UTC day (`0` is today).
 */
export const ZAnalyticsDailyRollupPayload = z.object({
  daysAgo: z.number().int().nonnegative().optional()
});
export type TAnalyticsDailyRollupPayload = z.infer<typeof ZAnalyticsDailyRollupPayload>;

/**
 * Sweep `media_job` rows that are still `queued` / `running` but haven't been
 * touched in `staleAfterMinutes`. Rows whose BullMQ job is gone are marked
 * `failed` so the active-job guard stops blocking new runs. Rows still waiting
 * for a worker longer than `waitingAlertAfterMinutes`, or held by one longer
 * than `activeAlertAfterMinutes`, raise an alert.
 */
export const ZMediaJobReapPayload = z.object({
  staleAfterMinutes: z.number().int().positive().default(30),
  waitingAlertAfterMinutes: z.number().int().positive().default(60),
  activeAlertAfterMinutes: z.number().int().positive().default(240)
});
export type TMediaJobReapPayload = z.infer<typeof ZMediaJobReapPayload>;

const ZBucketKey = z.object({ bucket: z.string().min(1), key: z.string().min(1) });
const ZBucketPrefix = z.object({ bucket: z.string().min(1), prefix: z.string().min(1) });

/**
 * Purge every object backing a deleted asset from object storage. The asset
 * DB row (and its cascaded usages/jobs/transcript rows) is already gone by the
 * time this runs, so the producer captures the concrete keys/prefixes up front
 * and passes them here. Deletion is idempotent — missing objects are fine.
 */
export const ZAssetStorageCleanupPayload = z.object({
  assetId: z.string().min(1),
  organizationId: z.string().min(1),
  /** Whole object trees to sweep (e.g. HLS `{assetId}/`, `thumbnails/{assetId}/`). */
  prefixes: z.array(ZBucketPrefix).default([]),
  /** Individual objects (e.g. raw upload, transcript VTT). */
  keys: z.array(ZBucketKey).default([])
});
export type TAssetStorageCleanupPayload = z.infer<typeof ZAssetStorageCleanupPayload>;

/**
 * Nightly repair of `organizationmember.last_active_at`. Page-event ingest keeps
 * the column warm in real time, so this only has to catch what that path misses:
 * dropped batches and lesson completions, which never flow through page events.
 * A few days of overlap costs little and covers a worker outage.
 */
export const ZMemberActivityReconcilePayload = z.object({
  lookbackDays: z.number().int().positive().default(3)
});
export type TMemberActivityReconcilePayload = z.infer<typeof ZMemberActivityReconcilePayload>;

/**
 * Re-align a person's course roles with the role they now hold in an organization. Carries
 * no role: the worker re-reads it, so the job never acts on stale input.
 */
export const ZCourseRoleReconcilePayload = z.object({
  organizationId: z.string().min(1),
  profileId: z.string().min(1)
});
export type TCourseRoleReconcilePayload = z.infer<typeof ZCourseRoleReconcilePayload>;

/**
 * Daily reminder for Early Adopter purchases that are paid but still not connected to an organization.
 */
export const ZEarlyAdopterClaimReminderPayload = z.object({
  remindAfterDays: z.number().int().positive().default(3),
  batchSize: z.number().int().positive().max(500).default(100)
});
export type TEarlyAdopterClaimReminderPayload = z.infer<typeof ZEarlyAdopterClaimReminderPayload>;

export const ZWebhookRetentionPayload = z.object({
  olderThanDays: z.number().int().positive().default(WEBHOOK_RETENTION_DAYS)
});
export type TWebhookRetentionPayload = z.infer<typeof ZWebhookRetentionPayload>;
