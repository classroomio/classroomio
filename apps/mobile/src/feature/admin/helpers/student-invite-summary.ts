import type { StudentImportRow } from '@/feature/admin/types/admin';

/** Counts the rows a student invite left out: addresses already in the org or on the team, and those over the plan limit. */
export function studentInviteSummary(rows: StudentImportRow[]) {
  const skipped = rows.filter((row) => row.status === 'already_member' || row.status === 'is_staff').length;
  const overLimit = rows.filter((row) => row.status === 'over_seat_limit').length;

  return { skipped, overLimit };
}
