import * as schema from '@db/schema';
import { and, count, db, eq, gt, gte, inArray, isNotNull, isNull, lt, or, type DbOrTxClient } from '@db/drizzle';

const use = schema.lessonVideoUse;

export interface LessonVideoUsePeriod {
  accountRootId: string;
  accountOrgIds: string[];
  /** The start of the month. A video counts in the month it was started in. */
  since: Date;
  /** A place last renewed before this without a finished video belongs to a request that died. */
  staleBefore: Date;
}

function isHeld(staleBefore: Date) {
  return and(isNull(use.madeAt), gt(use.seenAt, staleBefore.toISOString()));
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
        or(isNotNull(use.madeAt), isHeld(staleBefore))
      )
    );

  return row?.total ?? 0;
}

/** The videos that are being made at this moment for some lessons or media library entries. */
export async function listVideosBeingMade(
  { organizationId, lessonIds, staleBefore }: { organizationId: string; lessonIds: string[]; staleBefore: Date },
  dbClient: DbOrTxClient = db
): Promise<{ lessonId: string; language: string }[]> {
  if (lessonIds.length === 0) return [];

  return dbClient
    .selectDistinct({ lessonId: use.lessonId, language: use.language })
    .from(use)
    .where(and(eq(use.organizationId, organizationId), inArray(use.lessonId, lessonIds), isHeld(staleBefore)));
}

/** Holds a place for a video that is about to be made. */
export async function insertLessonVideoUse(
  input: { accountRootId: string; organizationId: string; lessonId: string; language: string; startedAt: Date },
  dbClient: DbOrTxClient = db
): Promise<string> {
  const { accountRootId, organizationId, lessonId, language } = input;
  const startedAt = input.startedAt.toISOString();
  const [taken] = await dbClient
    .insert(use)
    .values({ accountOrgId: accountRootId, organizationId, lessonId, language, startedAt, seenAt: startedAt })
    .returning({ id: use.id });

  return taken.id;
}

/** Notes that the request which holds a place is still running. */
export async function renewLessonVideoUse(useId: string, seenAt: Date, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient
    .update(use)
    .set({ seenAt: seenAt.toISOString() })
    .where(and(eq(use.id, useId), isNull(use.madeAt)));
}

/** Uses a place up for the video it was held for, and gives back the ones requests that died left on that lesson. */
export async function finishLessonVideoUse(useId: string, madeAt: string, dbClient: DbOrTxClient = db): Promise<void> {
  const [made] = await dbClient.update(use).set({ madeAt }).where(eq(use.id, useId)).returning();
  if (!made) return;

  await dbClient
    .delete(use)
    .where(
      and(
        eq(use.organizationId, made.organizationId),
        eq(use.lessonId, made.lessonId),
        eq(use.language, made.language),
        lt(use.startedAt, made.startedAt),
        isNull(use.madeAt)
      )
    );
}

/** Gives a place back, unless a video was made with it. */
export async function releaseLessonVideoUse(useId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.delete(use).where(and(eq(use.id, useId), isNull(use.madeAt)));
}
