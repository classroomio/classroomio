import * as schema from '@db/schema';
import { and, db, eq, gt, isNull, lt, or, sql, type DbOrTxClient, type TxClient } from '@db/drizzle';

const claim = schema.lessonVideoVoiceClaim;
const ref = schema.lessonVideoRef;

/**
 * Marks a video as getting its studio voice, so it is not deleted meanwhile. Returns null when the video is gone,
 * or when its deletion started after `deletionStaleBefore`.
 */
export async function claimLessonVideoVoice(
  lessonVideoRefId: string,
  deletionStaleBefore: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  return dbClient.transaction(async (tx) => {
    const isKept = or(isNull(ref.deletingAt), lt(ref.deletingAt, deletionStaleBefore));
    const [video] = await tx
      .select({ id: ref.id })
      .from(ref)
      .where(and(eq(ref.id, lessonVideoRefId), isKept))
      .for('key share');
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

/** Whether a claim started or refreshed after `staleBefore` holds the video. An older one belongs to a request that died. */
async function isVoiceClaimed(lessonVideoRefId: string, staleBefore: string, tx: TxClient): Promise<boolean> {
  const rows = await tx
    .select({ id: claim.id })
    .from(claim)
    .where(and(eq(claim.lessonVideoRefId, lessonVideoRefId), gt(claim.startedAt, staleBefore)))
    .limit(1);

  return rows.length > 0;
}

/**
 * Marks a video as being deleted, so no voice is claimed for it from now on. Answers `voicing` and marks nothing
 * while a voice claim newer than `claimStaleBefore` holds it.
 */
export async function startLessonVideoDeletion(
  lessonVideoRefId: string,
  claimStaleBefore: string,
  dbClient: DbOrTxClient = db
): Promise<'started' | 'voicing' | 'missing'> {
  return dbClient.transaction(async (tx) => {
    const [video] = await tx.select({ id: ref.id }).from(ref).where(eq(ref.id, lessonVideoRefId)).for('update');
    if (!video) return 'missing';

    const isBeingVoiced = await isVoiceClaimed(lessonVideoRefId, claimStaleBefore, tx);
    if (isBeingVoiced) return 'voicing';

    await tx
      .update(ref)
      .set({ deletingAt: sql`now()` })
      .where(eq(ref.id, lessonVideoRefId));

    return 'started';
  });
}

/** Lets a video that could not be deleted get a voice again. */
export async function cancelLessonVideoDeletion(lessonVideoRefId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.update(ref).set({ deletingAt: null }).where(eq(ref.id, lessonVideoRefId));
}
