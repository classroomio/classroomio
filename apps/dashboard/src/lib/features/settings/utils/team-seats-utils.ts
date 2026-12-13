import type { ResourceUsage } from '@cio/utils/plans';

/**
 * Team seat usage for the Teams page. The listed team (admins, tutors and pending invites) is fresher than
 * the usage cached on the org at load, so its size wins once it has loaded.
 */
export function getTeamSeatUsage(
  cachedUsage: ResourceUsage | undefined,
  listedMemberCount: number
): ResourceUsage | null {
  if (!cachedUsage) return null;

  const used = listedMemberCount > 0 ? listedMemberCount : cachedUsage.used;

  return { used, limit: cachedUsage.limit };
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
