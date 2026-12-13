import type { ResourceUsage } from '@cio/utils/plans';

/**
 * Team seat usage for the Teams page: the server's count, which includes pending invitations and counts each person
 * once across the account. Null when the org carries no usage.
 */
export function getTeamSeatUsage(cachedUsage: ResourceUsage | undefined): ResourceUsage | null {
  if (!cachedUsage) return null;

  return { used: cachedUsage.used, limit: cachedUsage.limit };
}

export function hasFreeTeamSeat(usage: ResourceUsage): boolean {
  return usage.limit === null || usage.used < usage.limit;
}

/**
 * Seats still free on a limited plan, never below zero; null on an unlimited plan.
 */
export function getRemainingTeamSeats(usage: ResourceUsage): number | null {
  if (usage.limit === null) return null;

  return Math.max(0, usage.limit - usage.used);
}
