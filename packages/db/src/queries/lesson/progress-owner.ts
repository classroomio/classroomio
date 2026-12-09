import * as schema from '@db/schema';

import { and, eq, isNull, or, type SQL } from 'drizzle-orm';

/** Whose progress a row is: an enrollment, or a profile with no enrollment (an org admin previewing). */
export type TProgressOwner = { profileId: string; groupMemberId: string | null };

type ProgressTable = typeof schema.lessonCompletion | typeof schema.lessonVideoProgress;

/**
 * Rows owned by this enrollment, plus legacy rows of the profile written before rows carried an enrollment.
 * Without an enrollment, only the profile's rows that have none.
 */
export function progressOwnerSql(table: ProgressTable, owner: TProgressOwner): SQL {
  const legacyRow = and(isNull(table.groupMemberId), eq(table.profileId, owner.profileId))!;

  return owner.groupMemberId ? or(eq(table.groupMemberId, owner.groupMemberId), legacyRow)! : legacyRow;
}
