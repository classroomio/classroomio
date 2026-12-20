import type { OrgPerson, PeopleRoleFilter } from '@/feature/staff/types/staff';

const GROUP_PREVIEW = 5;

export type PeopleListRow =
  | { kind: 'heading'; key: string; label: string; total: number; first: boolean }
  | { kind: 'person'; key: string; person: OrgPerson; first: boolean; last: boolean }
  | { kind: 'more'; key: string; role: PeopleRoleFilter; total: number };

type PeopleGroup = {
  role: PeopleRoleFilter;
  label: string;
  pages: { items: OrgPerson[]; pagination: { total: number } }[] | undefined;
};

/** People as list rows, marked with whether each opens or closes its card. */
export function personRows(people: OrgPerson[], keyPrefix: string): PeopleListRow[] {
  return people.map((person, index) => ({
    kind: 'person',
    key: `${keyPrefix}-${person.memberId}`,
    person,
    first: index === 0,
    last: index === people.length - 1
  }));
}

/** Flattens role groups into list rows: a heading, the first few people, and a See all row when the role has more. */
export function peopleGroupRows(groups: PeopleGroup[]): PeopleListRow[] {
  const rows: PeopleListRow[] = [];

  for (const group of groups) {
    const firstPage = group.pages?.[0];
    if (!firstPage || firstPage.items.length === 0) continue;

    const total = firstPage.pagination.total;
    rows.push({ kind: 'heading', key: `heading-${group.role}`, label: group.label, total, first: rows.length === 0 });
    rows.push(...personRows(firstPage.items.slice(0, GROUP_PREVIEW), group.role));
    if (total > GROUP_PREVIEW) rows.push({ kind: 'more', key: `more-${group.role}`, role: group.role, total });
  }

  return rows;
}
