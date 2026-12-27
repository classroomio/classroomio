import * as schema from '@db/schema';
import { and, db, eq, lt, type DbOrTxClient } from '@db/drizzle';

const claim = schema.lessonVideoQuestionClaim;

export interface LessonVideoQuestionKey {
  profileId: string;
  lessonId: string;
  serviceVideoId: string;
  questionKey: string;
}

function claimRow(key: LessonVideoQuestionKey) {
  return and(
    eq(claim.profileId, key.profileId),
    eq(claim.lessonId, key.lessonId),
    eq(claim.serviceVideoId, key.serviceVideoId),
    eq(claim.questionKey, key.questionKey)
  );
}

/**
 * Marks a student's question as being answered. Returns the time that identifies the claim, or null while
 * another request holds one that started after `staleBefore`.
 */
export async function claimLessonVideoQuestion(
  key: LessonVideoQuestionKey,
  staleBefore: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  const startedAt = new Date().toISOString();
  const rows = await dbClient
    .insert(claim)
    .values({ ...key, startedAt })
    .onConflictDoUpdate({
      target: [claim.profileId, claim.lessonId, claim.serviceVideoId, claim.questionKey],
      set: { startedAt },
      setWhere: lt(claim.startedAt, staleBefore)
    })
    .returning({ profileId: claim.profileId });

  return rows.length > 0 ? startedAt : null;
}

export async function isLessonVideoQuestionClaimed(
  key: LessonVideoQuestionKey,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const rows = await dbClient.select({ profileId: claim.profileId }).from(claim).where(claimRow(key)).limit(1);

  return rows.length > 0;
}

/** Ends the claim that started at `startedAt`, and leaves a later one alone. */
export async function releaseLessonVideoQuestion(
  key: LessonVideoQuestionKey,
  startedAt: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient.delete(claim).where(and(claimRow(key), eq(claim.startedAt, startedAt)));
}
