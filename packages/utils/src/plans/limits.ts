import { PLAN } from './constants';
import { getPlanEntitlements, OFFERED_PLAN_ORDER } from './entitlements';

/**
 * Org-scoped resources that carry a per-plan limit and are surfaced to the
 * dashboard. Extend this tuple (plus the entitlements table) to add a new limited resource.
 */
export const PLAN_LIMIT_RESOURCES = [
  'students',
  'teamMembers',
  'academies',
  'templates',
  'courses',
  'aiTokens',
  'storageBytes',
  'transcriptionMinutes',
  'lessonVideos',
  'lessonVideoAnswers',
  'lessonVideoFollowUps'
] as const;
export type PlanLimitResource = (typeof PLAN_LIMIT_RESOURCES)[number];

export function getPlanLimit(resource: PlanLimitResource, planName: string | null | undefined): number {
  return getPlanEntitlements(planName)[resource];
}

/** The cheapest plan on offer that includes any of `resource`, or null when no offered plan does. */
export function getLowestPlanWithLimit(resource: PlanLimitResource): string | null {
  return OFFERED_PLAN_ORDER.find((planName) => getPlanLimit(resource, planName) > 0) ?? null;
}

/** JSON-safe usage record carried in the account payload. `limit: null` = unlimited. */
export type ResourceUsage = { used: number; limit: number | null };
export type OrgUsageLimits = Partial<Record<PlanLimitResource, ResourceUsage>>;

/** Build a usage record, converting a non-JSON-safe Infinity limit to null. */
export function toResourceUsage(used: number, planLimit: number): ResourceUsage {
  return { used, limit: Number.isFinite(planLimit) ? planLimit : null };
}

export function isResourceLimitReached(usage: ResourceUsage | undefined): boolean {
  if (!usage || usage.limit === null) return false;

  return usage.used >= usage.limit;
}

/** Whole-number share of `limit` that `used` fills, capped at 100. No limit is 0%; a zero limit is full. */
export function usagePercent(used: number, limit: number | null | undefined): number {
  if (limit == null || !Number.isFinite(limit)) return 0;
  if (limit <= 0) return 100;

  return Math.min(100, Math.round((used / limit) * 100));
}

export function resourceLimitRemaining(usage: ResourceUsage | undefined): number | null {
  if (!usage || usage.limit === null) return null;

  return Math.max(0, usage.limit - usage.used);
}

const STORAGE_UNITS = [
  { label: 'TB', bytes: 1024 ** 4 },
  { label: 'GB', bytes: 1024 ** 3 },
  { label: 'MB', bytes: 1024 ** 2 },
  { label: 'KB', bytes: 1024 }
] as const;

/**
 * Formats a byte count for plan limits and usage, e.g. 25 GB, 1 TB, 1.5 GB or 340 MB. Uses 1024-based units to
 * match how the storage limits are defined.
 */
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const unit = STORAGE_UNITS.find((candidate) => bytes >= candidate.bytes);
  if (!unit) return `${Math.round(bytes)} B`;

  const value = Math.round((bytes / unit.bytes) * 10) / 10;

  return `${value} ${unit.label}`;
}
