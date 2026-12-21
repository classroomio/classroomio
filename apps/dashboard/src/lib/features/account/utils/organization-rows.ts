import dayjs from 'dayjs';

import type { AccountOrganizationList, AccountUsage } from './types';

export type OrganizationSortKey = 'name' | 'learners' | 'courses';

export type OrganizationRow = AccountOrganizationList[number] & {
  learnerCount: number;
  courseCount: number;
  lastActiveAt: string | null;
};

export type OrganizationSort = { key: OrganizationSortKey; direction: 1 | -1 };

export function buildOrganizationRows(
  organizations: AccountOrganizationList,
  usage: AccountUsage | null
): OrganizationRow[] {
  const usageByOrg = new Map((usage?.perOrganization ?? []).map((row) => [row.orgId, row]));

  return organizations.map((organization) => {
    const organizationUsage = usageByOrg.get(organization.id);

    return {
      ...organization,
      learnerCount: organizationUsage?.learnerCount ?? 0,
      courseCount: organizationUsage?.courseCount ?? 0,
      lastActiveAt: organizationUsage?.lastActiveAt ?? null
    };
  });
}

export function filterOrganizationRows(rows: OrganizationRow[], query: string): OrganizationRow[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return rows;

  return rows.filter(
    (row) => row.name.toLowerCase().includes(normalizedQuery) || row.siteName.toLowerCase().includes(normalizedQuery)
  );
}

export function sortOrganizationRows(rows: OrganizationRow[], sort: OrganizationSort): OrganizationRow[] {
  const sorted = [...rows];

  sorted.sort((left, right) => {
    if (left.isPrimary !== right.isPrimary) return left.isPrimary ? -1 : 1;

    if (sort.key === 'name') return left.name.localeCompare(right.name) * sort.direction;

    const leftValue = sort.key === 'learners' ? left.learnerCount : left.courseCount;
    const rightValue = sort.key === 'learners' ? right.learnerCount : right.courseCount;

    return (leftValue - rightValue) * sort.direction;
  });

  return sorted;
}

export function getOrganizationInitials(name: string): string {
  const words = name.split(':')[0].trim().split(/\s+/);
  const lastWord = words[words.length - 1] ?? '';

  return lastWord.slice(0, 2).toUpperCase();
}

export function getOrganizationHue(organizationId: string): number {
  let hash = 0;
  for (const character of organizationId) {
    hash = (hash * 31 + character.charCodeAt(0)) % 360;
  }

  return hash;
}

export function formatLastActive(lastActiveAt: string | null): string | null {
  return lastActiveAt ? dayjs(lastActiveAt).fromNow() : null;
}
