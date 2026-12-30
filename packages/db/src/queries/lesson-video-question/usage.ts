import * as schema from '@db/schema';
import { and, db, eq, isNull, sql, type DbOrTxClient } from '@db/drizzle';

export type LessonVideoQuestionUse = 'answers' | 'unanswered' | 'videos';
export type LessonVideoQuestionLimitScope = 'student' | 'organization';

export interface LessonVideoQuestionLimitReached {
  scope: LessonVideoQuestionLimitScope;
  use: LessonVideoQuestionUse;
}

const usage = schema.lessonVideoQuestionUsage;

export interface LessonVideoQuestionUsageKey {
  organizationId: string;
  /** The organization at the top of the account. The account's shared count is kept under it. */
  accountRootId: string;
  /** Null counts against the account alone. */
  profileId: string | null;
  /** The first day of the month, as `YYYY-MM-DD`. */
  periodStart: string;
}

/** What one student has used, or the whole account when `profileId` is null. */
export async function getLessonVideoQuestionUsage(
  key: LessonVideoQuestionUsageKey,
  dbClient: DbOrTxClient = db
): Promise<Record<LessonVideoQuestionUse, number>> {
  const [row] = await dbClient
    .select({ answers: usage.answers, unanswered: usage.unanswered, videos: usage.videos })
    .from(usage)
    .where(usageRow(key))
    .limit(1);

  return row ?? { answers: 0, unanswered: 0, videos: 0 };
}

function ownerOf({ organizationId, accountRootId, profileId }: LessonVideoQuestionUsageKey) {
  return { organizationId: profileId ? organizationId : accountRootId, profileId };
}

function usageRow(key: LessonVideoQuestionUsageKey) {
  return and(
    eq(usage.organizationId, ownerOf(key).organizationId),
    key.profileId ? eq(usage.profileId, key.profileId) : isNull(usage.profileId),
    eq(usage.periodStart, key.periodStart)
  );
}

async function takeOne(
  key: LessonVideoQuestionUsageKey,
  use: LessonVideoQuestionUse,
  limit: number,
  dbClient: DbOrTxClient
): Promise<boolean> {
  if (limit < 1) return false;

  const column = usage[use];
  const values = { ...ownerOf(key), periodStart: key.periodStart, [use]: 1 };
  const set = { [use]: sql`${column} + 1` };
  const setWhere = sql`${column} < ${limit}`;
  const conflict = key.profileId
    ? {
        target: [usage.organizationId, usage.profileId, usage.periodStart],
        targetWhere: sql`${usage.profileId} IS NOT NULL`
      }
    : { target: [usage.organizationId, usage.periodStart], targetWhere: sql`${usage.profileId} IS NULL` };

  const rows = await dbClient
    .insert(usage)
    .values(values)
    .onConflictDoUpdate({ ...conflict, set, setWhere })
    .returning({ id: usage.id });

  return rows.length > 0;
}

class LimitReached extends Error {
  constructor(readonly reached: LessonVideoQuestionLimitReached) {
    super('Monthly limit reached');
  }
}

/**
 * Counts one of each use for the student and for the account, or counts nothing. Returns the limit
 * that is used up, or null when everything was counted.
 */
export async function takeLessonVideoQuestionUses(
  key: LessonVideoQuestionUsageKey,
  uses: LessonVideoQuestionUse[],
  limits: Record<LessonVideoQuestionUse, Record<LessonVideoQuestionLimitScope, number>>
): Promise<LessonVideoQuestionLimitReached | null> {
  const organizationKey = { ...key, profileId: null };

  try {
    await db.transaction(async (tx) => {
      for (const use of key.profileId ? uses : []) {
        const isCounted = await takeOne(key, use, limits[use].student, tx);
        if (!isCounted) throw new LimitReached({ scope: 'student', use });
      }

      for (const use of uses) {
        const isCounted = await takeOne(organizationKey, use, limits[use].organization, tx);
        if (!isCounted) throw new LimitReached({ scope: 'organization', use });
      }
    });

    return null;
  } catch (error) {
    if (error instanceof LimitReached) return error.reached;

    throw error;
  }
}

/** Gives back uses that were counted for a call that did not spend them. */
export async function giveBackLessonVideoQuestionUses(
  key: LessonVideoQuestionUsageKey,
  uses: LessonVideoQuestionUse[],
  dbClient: DbOrTxClient = db
): Promise<void> {
  const set = Object.fromEntries(uses.map((use) => [use, sql`GREATEST(${usage[use]} - 1, 0)`]));

  await dbClient.transaction(async (tx) => {
    if (key.profileId) await tx.update(usage).set(set).where(usageRow(key));

    await tx
      .update(usage)
      .set(set)
      .where(usageRow({ ...key, profileId: null }));
  });
}
