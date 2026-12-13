import { ROLE } from '@cio/utils/constants';
import type { TeamMemberRoleFilter, TeamMemberStatusTab } from './types';

const ACTIVE_NOW_WINDOW_MS = 5 * 60 * 1000;

export const TEAM_MEMBER_STATUS_TABS: TeamMemberStatusTab[] = ['all', 'active', 'pending'];

interface FilterableTeamMember {
  email: string;
  fullname: string;
  roleId: number;
  profileId?: string | null;
}

/** A member is pending until someone signs in and accepts the invite, which links their profile. */
export function isPendingTeamMember(member: { profileId?: string | null }): boolean {
  return !member.profileId;
}

export function matchesTeamMemberStatus(member: FilterableTeamMember, tab: TeamMemberStatusTab): boolean {
  if (tab === 'active') return !isPendingTeamMember(member);
  if (tab === 'pending') return isPendingTeamMember(member);

  return true;
}

function matchesTeamMemberRole(member: FilterableTeamMember, role: TeamMemberRoleFilter): boolean {
  if (role === 'admin') return member.roleId === ROLE.ADMIN;
  if (role === 'tutor') return member.roleId !== ROLE.ADMIN;

  return true;
}

function matchesTeamMemberSearch(member: FilterableTeamMember, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;

  return member.email.toLowerCase().includes(needle) || member.fullname.toLowerCase().includes(needle);
}

export function filterTeamMembers<Member extends FilterableTeamMember>(
  members: Member[],
  filters: { search: string; role: TeamMemberRoleFilter; tab: TeamMemberStatusTab }
): Member[] {
  return members.filter(
    (member) =>
      matchesTeamMemberStatus(member, filters.tab) &&
      matchesTeamMemberRole(member, filters.role) &&
      matchesTeamMemberSearch(member, filters.search)
  );
}

export function countTeamMembersByStatus(members: FilterableTeamMember[]): Record<TeamMemberStatusTab, number> {
  const pending = members.filter(isPendingTeamMember).length;

  return { all: members.length, active: members.length - pending, pending };
}

/** True when the timestamp falls within the last few minutes of `now`. */
export function isActiveNow(timestamp: string | null | undefined, now = Date.now()): boolean {
  if (!timestamp) return false;

  const parsed = new Date(timestamp).getTime();

  return !Number.isNaN(parsed) && now - parsed < ACTIVE_NOW_WINDOW_MS;
}

export function getTeamMemberInitials(member: { fullname: string; email: string }): string {
  const source = member.fullname.trim() || member.email;

  return source.substring(0, 2).toUpperCase();
}

export function sortCurrentUserFirst<Member extends { profileId?: string | null }>(
  members: Member[],
  currentProfileId: string | undefined
): Member[] {
  const currentUser = members.filter((member) => member.profileId === currentProfileId);
  const others = members.filter((member) => member.profileId !== currentProfileId);

  return [...currentUser, ...others];
}

const RELATIVE_AGE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['week', 7 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000]
];

/** Localized "3 days ago" style age of `timestamp` relative to `now`; null when the timestamp is missing or invalid. */
export function formatRelativeAge(timestamp: string | null | undefined, now: number, locale: string): string | null {
  if (!timestamp) return null;

  const parsed = new Date(timestamp).getTime();
  if (Number.isNaN(parsed)) return null;

  const elapsedMs = Math.max(0, now - parsed);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const matchedUnit = RELATIVE_AGE_UNITS.find(([, unitMs]) => elapsedMs >= unitMs);

  if (!matchedUnit) return formatter.format(0, 'minute');

  const [unit, unitMs] = matchedUnit;

  return formatter.format(-Math.floor(elapsedMs / unitMs), unit);
}
