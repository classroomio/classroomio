import * as schema from '@db/schema';
import { and, db, eq, gt, sql, type DbOrTxClient, type TxClient } from '@db/drizzle';

const claim = schema.lessonVideoVoiceClaim;
const ref = schema.lessonVideoRef;

/**
 * Marks a video as getting its studio voice, so it is not deleted meanwhile. Waits for a deletion that has
 * started, and returns null when the video is gone.
 */
export async function claimLessonVideoVoice(
  lessonVideoRefId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  return dbClient.transaction(async (tx) => {
    const [video] = await tx.select({ id: ref.id }).from(ref).where(eq(ref.id, lessonVideoRefId)).for('key share');
    if (!video) return null;

    const [claimed] = await tx.insert(claim).values({ lessonVideoRefId }).returning({ id: claim.id });

    return claimed?.id ?? null;
  });
}

/** Shows that the request behind a claim is still at work. */
export async function refreshLessonVideoVoice(claimId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient
    .update(claim)
    .set({ startedAt: sql`now()` })
    .where(eq(claim.id, claimId));
}

export async function releaseLessonVideoVoice(claimId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.delete(claim).where(eq(claim.id, claimId));
}

/** Holds a video's row until the transaction ends, so no voice can be claimed for it. Returns false when it is gone. */
export async function lockLessonVideoRef(lessonVideoRefId: string, tx: TxClient): Promise<boolean> {
  const rows = await tx.select({ id: ref.id }).from(ref).where(eq(ref.id, lessonVideoRefId)).for('update');

  return rows.length > 0;
}

/** Whether a claim started or refreshed after `staleBefore` holds the video. An older one belongs to a request that died. */
export async function isLessonVideoVoiceClaimed(
  lessonVideoRefId: string,
  staleBefore: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const rows = await dbClient
    .select({ id: claim.id })
    .from(claim)
    .where(and(eq(claim.lessonVideoRefId, lessonVideoRefId), gt(claim.startedAt, staleBefore)))
    .limit(1);

  return rows.length > 0;
}
