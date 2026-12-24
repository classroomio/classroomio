import dayjs from 'dayjs';
import { ROLE } from '@cio/utils/constants';
import { getPathCourseDueState } from '@cio/utils/functions/learning-path-course-rules';
import { t } from '$lib/utils/functions/translations';
import type {
  LearningPathMemberItem,
  ListPathMembersRequestQuery,
  PathEnrollmentRule,
  PathMemberDueTone,
  PathMemberSource,
  PathMemberSourceKind,
  PathMemberSourceLabel,
  PathMembersListOptions
} from './types';
export const DEFAULT_PATH_PEOPLE_PAGE_SIZE = 20;

/** Role filter value that means "every role" and so sends no roleId to the API. */
export const ALL_ROLES_FILTER = 'all';

/** The API reads pagination and filters from the query string, so numbers go over the wire as strings. */
export function toPathMembersRequestQuery(options: PathMembersListOptions): ListPathMembersRequestQuery {
  const { page, limit, status, roleId, search, overdue, source, ruleId } = options;

  return {
    page: String(page),
    limit: String(limit),
    ...(status ? { status } : {}),
    ...(roleId === undefined ? {} : { roleId: String(roleId) }),
    ...(search ? { search } : {}),
    ...(overdue ? { overdue: 'true' } : {}),
    ...(source ? { source } : {}),
    ...(ruleId ? { ruleId } : {})
  };
}

export function formatPathShortDate(value: string | null | undefined): string {
  if (!value) return '—';

  const date = dayjs(value);
  if (!date.isValid()) return '—';

  return date.format('MMM D, YYYY');
}

export function isPathStudentMember(member: LearningPathMemberItem): boolean {
  return member.roleId === ROLE.STUDENT;
}

export function getPathMemberProgressPercent(member: LearningPathMemberItem): number | null {
  if (!isPathStudentMember(member)) {
    return null;
  }

  return member.progressPercent ?? 0;
}

export function getPathMemberDisplayEmail(member: Pick<LearningPathMemberItem, 'email' | 'profileEmail'>): string {
  return member.profileEmail ?? member.email ?? '';
}

export function obscurePathMemberEmail(email: string | null | undefined): string {
  if (!email) return '';

  const [username, domain] = email.split('@');
  if (!username || !domain) return email;

  if (username.length <= 2) {
    return `${username.charAt(0)}*@${domain}`;
  }

  const obscuredUsername = username.charAt(0) + '*'.repeat(username.length - 2) + username.charAt(username.length - 1);

  return `${obscuredUsername}@${domain}`;
}

/** Row clicks on interactive descendants must not trigger row navigation. */
export function shouldIgnoreRowNavigation(event: Event): boolean {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;

  return Boolean(target.closest('button, a, [data-slot="dropdown-menu-trigger"], [data-slot="dropdown-menu-content"]'));
}

export function getPathCourseStatusLabel(status: string): string {
  if (status === 'COMPLETED') return t.get('learningPath.analytics.member.status.completed');
  if (status === 'IN_PROGRESS') return t.get('learningPath.analytics.member.status.in_progress');
  if (status === 'LOCKED') return t.get('learningPath.analytics.member.status.locked');

  return t.get('learningPath.analytics.member.status.not_started');
}

/**
 * Formats a completion ratio like course score badges (`8/10`).
 * Guards both ends: no total → `—`; no completed count → `—/total`.
 */
export function formatCompletionRatio(completed: number | null | undefined, total: number | null | undefined): string {
  if (total === null || total === undefined || Number.isNaN(total) || total <= 0) return '—';
  if (completed === null || completed === undefined || Number.isNaN(completed)) return `—/${total}`;

  return `${completed}/${total}`;
}

/** Splits bulk-pasted emails (comma or newline separated) into clean lowercase addresses. */
export function parseInviteEmails(csv: string): string[] {
  return csv
    .split(/[\n,]+/)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/** Enrolment-source filter value that means "any source" and so sends no source or ruleId to the API. */
export const ALL_SOURCES_FILTER = 'all';

const RULE_SOURCE_FILTER_PREFIX = 'rule:';

export const PATH_MEMBER_SOURCE_KINDS: readonly PathMemberSourceKind[] = [
  'DIRECT',
  'INVITE_LINK',
  'SELF_ENROLL',
  'RULE'
];

function isPathMemberSourceKind(value: string): value is PathMemberSourceKind {
  return (PATH_MEMBER_SOURCE_KINDS as readonly string[]).includes(value);
}

/** Filter value that narrows the members list to the people one group enrolled. */
export function toRuleSourceFilterValue(ruleId: string): string {
  return `${RULE_SOURCE_FILTER_PREFIX}${ruleId}`;
}

/** Maps an enrolment-source filter value to the members query: a source kind, one group, or nothing. */
export function toPathMemberSourceQuery(value: string): Pick<PathMembersListOptions, 'source' | 'ruleId'> {
  if (value.startsWith(RULE_SOURCE_FILTER_PREFIX)) {
    const ruleId = value.slice(RULE_SOURCE_FILTER_PREFIX.length);

    return ruleId ? { ruleId } : {};
  }

  return isPathMemberSourceKind(value) ? { source: value } : {};
}

export function getPathMemberSourceLabel(
  source: Pick<PathMemberSource, 'source' | 'ruleKind' | 'cohortName'>
): PathMemberSourceLabel {
  if (source.source === 'DIRECT') return { key: 'learningPath.people.source.direct' };
  if (source.source === 'INVITE_LINK') return { key: 'learningPath.people.source.invite_link' };
  if (source.source === 'SELF_ENROLL') return { key: 'learningPath.people.source.self_enroll' };
  if (source.ruleKind === 'ALL_LEARNERS') return { key: 'learningPath.people.source.all_learners' };
  if (source.cohortName) return { key: 'learningPath.people.source.cohort', values: { name: source.cohortName } };

  return { key: 'learningPath.people.source.cohort_unnamed' };
}

/** One label per distinct way in, in the order the sources were given. */
export function getPathMemberSourceLabels(
  sources: ReadonlyArray<Pick<PathMemberSource, 'source' | 'ruleKind' | 'cohortName'>>
): PathMemberSourceLabel[] {
  const seen = new Set<string>();
  const labels: PathMemberSourceLabel[] = [];

  for (const source of sources) {
    const label = getPathMemberSourceLabel(source);
    const identity = `${label.key}:${label.values?.name ?? ''}`;
    if (seen.has(identity)) continue;

    seen.add(identity);
    labels.push(label);
  }

  return labels;
}

/** Group label as the source filter shows it: "Cohort: name" or "All learners". */
export function getPathRuleSourceLabel(rule: Pick<PathEnrollmentRule, 'kind' | 'cohortName'>): PathMemberSourceLabel {
  return getPathMemberSourceLabel({ source: 'RULE', ruleKind: rule.kind, cohortName: rule.cohortName });
}

/** True when a group holds the member, so the API refuses to remove them directly. */
export function isPathMemberHeldByGroup(member: Pick<LearningPathMemberItem, 'sources'>): boolean {
  return (member.sources ?? []).some((source) => source.source === 'RULE');
}

/** Urgency of a member's next due date; that date only covers courses whose requirement is not met yet. */
export function getPathMemberDueTone(nextDueAt: string | null | undefined, now: Date = new Date()): PathMemberDueTone {
  const dueState = getPathCourseDueState(nextDueAt ?? null, false, now);

  return dueState.state === 'met' ? 'none' : dueState.state;
}
