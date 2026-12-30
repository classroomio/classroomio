import * as schema from '@db/schema';
import {
  and,
  countDistinct,
  db,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type DbOrTxClient
} from '@db/drizzle';

const use = schema.lessonVideoUse;

export interface LessonVideoUsePeriod {
  accountRootId: string;
  accountOrgIds: string[];
  /** The start of the month. A video counts in the month it was started in. */
  since: Date;
  /** A place taken before this without a finished video belongs to a request that died. */
  staleBefore: Date;
}

/**
 * An account's new videos of a month, with the ones that are being made. Repeats of one running request are one video.
 * `exceptRequestKey` leaves out the places that request already holds.
 */
export async function countLessonVideoUses(
  { accountRootId, accountOrgIds, since, staleBefore }: LessonVideoUsePeriod,
  dbClient: DbOrTxClient = db,
  exceptRequestKey?: string
): Promise<number> {
  const isMade = isNotNull(use.madeAt);
  const isHeldByAnother = exceptRequestKey
    ? or(isNull(use.requestKey), ne(use.requestKey, exceptRequestKey))
    : undefined;
  const isHeld = and(gt(use.startedAt, staleBefore.toISOString()), isHeldByAnother);
  const video = sql`case when ${isMade} then ${use.id}::text else coalesce(${use.requestKey}, ${use.id}::text) end`;
  const [row] = await dbClient
    .select({ total: countDistinct(video) })
    .from(use)
    .where(
      and(
        or(eq(use.accountOrgId, accountRootId), inArray(use.organizationId, accountOrgIds)),
        gte(use.startedAt, since.toISOString()),
        or(isMade, isHeld)
      )
    );

  return row?.total ?? 0;
}

/** Holds a place for a video that is about to be made. */
export async function insertLessonVideoUse(
  input: { accountRootId: string; organizationId: string; requestKey: string; startedAt: Date },
  dbClient: DbOrTxClient = db
): Promise<string> {
  const [taken] = await dbClient
    .insert(use)
    .values({
      accountOrgId: input.accountRootId,
      organizationId: input.organizationId,
      requestKey: input.requestKey,
      startedAt: input.startedAt.toISOString()
    })
    .returning({ id: use.id });

  return taken.id;
}

/**
 * Uses a place up for the video it was held for, and gives back older places of the same request, such as one from
 * before a crash. A repeat that started later gives its own place back.
 */
export async function finishLessonVideoUse(useId: string, madeAt: string, dbClient: DbOrTxClient = db): Promise<void> {
  const [made] = await dbClient.update(use).set({ madeAt }).where(eq(use.id, useId)).returning();
  if (!made?.requestKey) return;

  await dbClient
    .delete(use)
    .where(
      and(
        eq(use.accountOrgId, made.accountOrgId),
        eq(use.requestKey, made.requestKey),
        lt(use.startedAt, made.startedAt),
        isNull(use.madeAt)
      )
    );
}

/** Gives a place back, unless a video was made with it. */
export async function releaseLessonVideoUse(useId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.delete(use).where(and(eq(use.id, useId), isNull(use.madeAt)));
}
