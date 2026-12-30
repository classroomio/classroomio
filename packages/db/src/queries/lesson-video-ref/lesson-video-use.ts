import * as schema from '@db/schema';
import { and, count, db, eq, gte, gt, inArray, isNotNull, isNull, or, type DbOrTxClient } from '@db/drizzle';

const use = schema.lessonVideoUse;

export interface LessonVideoUsePeriod {
  accountRootId: string;
  accountOrgIds: string[];
  /** The start of the month. A video counts in the month it was started in. */
  since: Date;
  /** A place taken before this without a finished video belongs to a request that died. */
  staleBefore: Date;
}

/** An account's new videos of a month, with the ones that are being made. */
export async function countLessonVideoUses(
  { accountRootId, accountOrgIds, since, staleBefore }: LessonVideoUsePeriod,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const [row] = await dbClient
    .select({ total: count() })
    .from(use)
    .where(
      and(
        or(eq(use.accountOrgId, accountRootId), inArray(use.organizationId, accountOrgIds)),
        gte(use.startedAt, since.toISOString()),
        or(isNotNull(use.madeAt), gt(use.startedAt, staleBefore.toISOString()))
      )
    );

  return row?.total ?? 0;
}

/** Holds a place for a video that is about to be made. */
export async function insertLessonVideoUse(
  input: { accountRootId: string; organizationId: string },
  dbClient: DbOrTxClient = db
): Promise<string> {
  const [taken] = await dbClient
    .insert(use)
    .values({ accountOrgId: input.accountRootId, organizationId: input.organizationId })
    .returning({ id: use.id });

  return taken.id;
}

/** Gives a place back, unless a video was made with it. */
export async function releaseLessonVideoUse(useId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.delete(use).where(and(eq(use.id, useId), isNull(use.madeAt)));
}
