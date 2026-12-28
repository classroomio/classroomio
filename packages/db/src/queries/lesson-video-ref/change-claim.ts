import * as schema from '@db/schema';
import { and, db, eq, lt, sql, type DbOrTxClient } from '@db/drizzle';

const claim = schema.lessonVideoChangeClaim;
const stored = schema.lessonVideoStoredLesson;

export type LessonVideoChange = { organizationId: string; lessonId: string; language: string; claimId: string };

function claimRow({ lessonId, language, claimId }: LessonVideoChange) {
  return and(eq(claim.lessonId, lessonId), eq(claim.language, language), eq(claim.claimId, claimId));
}

/**
 * Marks a lesson's videos in one language as being published, unpublished or deleted. Returns the claim's id, or
 * null while another request holds one that is not older than `timeoutMs`.
 */
export async function claimLessonVideoChange(
  input: { lessonId: string; language: string },
  timeoutMs: number,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  const [claimed] = await dbClient
    .insert(claim)
    .values({ lessonId: input.lessonId, language: input.language })
    .onConflictDoUpdate({
      target: [claim.lessonId, claim.language],
      set: { claimId: sql`gen_random_uuid()`, startedAt: sql`now()` },
      setWhere: lt(claim.startedAt, sql`now() - ${timeoutMs} * interval '1 millisecond'`)
    })
    .returning({ claimId: claim.claimId });

  return claimed?.claimId ?? null;
}

/**
 * Starts a claim's time again. Returns null when it was taken over already, and otherwise the number of the change
 * the caller makes next. It is the database's clock in microseconds, or one more than the lesson's last number when
 * the clock is not past that. In a transaction it also keeps the claim from being taken over until the transaction ends.
 */
export async function renewLessonVideoChange(
  change: LessonVideoChange,
  dbClient: DbOrTxClient = db
): Promise<number | null> {
  const { organizationId, lessonId } = change;
  const clock = sql`(extract(epoch from clock_timestamp()) * 1000000)::bigint`;

  return dbClient.transaction(async (tx) => {
    const renewed = await tx
      .update(claim)
      .set({ startedAt: sql`now()` })
      .where(claimRow(change))
      .returning({ claimId: claim.claimId });
    if (renewed.length === 0) return null;

    const [numbered] = await tx
      .insert(stored)
      .values({ organizationId, lessonId, lastChange: clock })
      .onConflictDoUpdate({
        target: [stored.organizationId, stored.lessonId],
        set: { lastChange: sql`greatest(${stored.lastChange} + 1, ${clock})` }
      })
      .returning({ lastChange: stored.lastChange });

    return numbered.lastChange;
  });
}

/** Ends a claim, and leaves a later one alone. */
export async function releaseLessonVideoChange(change: LessonVideoChange, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.delete(claim).where(claimRow(change));
}
