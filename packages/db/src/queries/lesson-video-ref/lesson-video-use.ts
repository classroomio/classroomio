import * as schema from '@db/schema';
import { and, count, db, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql, type DbOrTxClient } from '@db/drizzle';

const use = schema.lessonVideoUse;
const charge = schema.lessonVideoCharge;
const voiceClaim = schema.lessonVideoVoiceClaim;

export interface LessonVideoUsePeriod {
  accountRootId: string;
  accountOrgIds: string[];
  /** The start of the month. A video counts in the month it was started in. Left out, every video counts. */
  since?: Date;
  /** A place last renewed before this without a finished video belongs to a request that died. */
  staleBefore: Date;
}

function isHeld(staleBefore: Date) {
  return and(isNull(use.madeAt), isNull(use.failedAt), gt(use.seenAt, staleBefore.toISOString()));
}

/** An account's new videos of a month, or of all time, with the ones that are being made. */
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
        since ? gte(use.startedAt, since.toISOString()) : undefined,
        or(isNotNull(use.madeAt), isHeld(staleBefore))
      )
    );

  return row?.total ?? 0;
}

/**
 * What an account's videos will still take from its credits: the ones it is having made or voiced right now, as expected,
 * and the finished ones that are not charged yet, with the voice at `voiceUnits` for 1,000 characters. One statement
 * reads them all, so a video that finishes meanwhile is counted once.
 */
export async function sumReservedUnits(
  {
    accountRootId,
    accountOrgIds,
    staleBefore,
    voiceStaleBefore
  }: Omit<LessonVideoUsePeriod, 'since'> & { voiceStaleBefore: Date },
  voiceUnits: number,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const tokens = sql`CASE WHEN ${charge.chargedAt} IS NULL THEN ${charge.promptTokens} + ${charge.completionTokens} ELSE 0 END`;
  const characters = sql`GREATEST(${charge.voiceCharacters} - ${charge.chargedVoiceCharacters}, 0)`;
  const owed = dbClient
    .select({ total: sql`COALESCE(SUM(${tokens} + CEIL(${characters} * ${voiceUnits}::numeric / 1000)), 0)` })
    .from(charge)
    .where(
      and(
        inArray(charge.organizationId, accountOrgIds),
        or(isNull(charge.chargedAt), gt(charge.voiceCharacters, charge.chargedVoiceCharacters))
      )
    );
  const beingVoiced = dbClient
    .select({ total: sql`COALESCE(SUM(${voiceClaim.expectedUnits}), 0)` })
    .from(voiceClaim)
    .innerJoin(schema.lessonVideoRef, eq(schema.lessonVideoRef.id, voiceClaim.lessonVideoRefId))
    .where(
      and(
        inArray(schema.lessonVideoRef.organizationId, accountOrgIds),
        gt(voiceClaim.startedAt, voiceStaleBefore.toISOString())
      )
    );
  const [row] = await dbClient
    .select({ total: sql<number>`COALESCE(SUM(${use.expectedUnits}), 0) + (${beingVoiced}) + (${owed})` })
    .from(use)
    .where(
      and(or(eq(use.accountOrgId, accountRootId), inArray(use.organizationId, accountOrgIds)), isHeld(staleBefore))
    );

  return Number(row?.total ?? 0);
}

/** The trial videos one person has made in any account, deleted ones included, with the ones that are being made. */
export async function countTrialVideosOfUser(
  { userId, staleBefore }: { userId: string; staleBefore: Date },
  dbClient: DbOrTxClient = db
): Promise<number> {
  const [row] = await dbClient
    .select({ total: count() })
    .from(use)
    .where(and(eq(use.userId, userId), eq(use.isTrial, true), or(isNotNull(use.madeAt), isHeld(staleBefore))));

  return row?.total ?? 0;
}

/**
 * The trial videos the service was asked for, or is about to be, whatever came of them. Of an account, or of one person
 * in any account.
 */
export async function countTrialTries(
  scope: { accountRootId: string; accountOrgIds: string[] } | { userId: string },
  staleBefore: Date,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const isInScope =
    'userId' in scope
      ? eq(use.userId, scope.userId)
      : or(eq(use.accountOrgId, scope.accountRootId), inArray(use.organizationId, scope.accountOrgIds));
  const [row] = await dbClient
    .select({ total: count() })
    .from(use)
    .where(and(isInScope, eq(use.isTrial, true), or(isNotNull(use.askedAt), isHeld(staleBefore))));

  return row?.total ?? 0;
}

/** Notes that the service is asked for a trial video, or with null that it was not after all. */
export async function setTrialTry(useId: string, askedAt: Date | null, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient
    .update(use)
    .set({ askedAt: askedAt?.toISOString() ?? null })
    .where(eq(use.id, useId));
}

/** Whether a person's email address is verified. */
export async function hasVerifiedEmail(userId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  const [person] = await dbClient
    .select({ emailVerified: schema.user.emailVerified })
    .from(schema.user)
    .where(eq(schema.user.id, userId));

  return person?.emailVerified ?? false;
}

/** Makes requests of one person take turns, in whichever account they are. */
export async function lockTrialUser(userId: string, dbClient: DbOrTxClient): Promise<void> {
  await dbClient
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .for('no key update');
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
  input: {
    accountRootId: string;
    organizationId: string;
    userId: string;
    isTrial: boolean;
    lessonId: string;
    language: string;
    expectedUnits: number;
    startedAt: Date;
  },
  dbClient: DbOrTxClient = db
): Promise<string> {
  const { accountRootId, organizationId, userId, isTrial, lessonId, language, expectedUnits } = input;
  const startedAt = input.startedAt.toISOString();
  const [taken] = await dbClient
    .insert(use)
    .values({
      accountOrgId: accountRootId,
      organizationId,
      userId,
      isTrial,
      lessonId,
      language,
      expectedUnits,
      startedAt,
      seenAt: startedAt
    })
    .returning({ id: use.id });

  return taken.id;
}

/**
 * Notes that the request which holds a place is still running.
 * @returns false when the place was not renewed for too long. It may have gone to another request, so it stays lost.
 */
export async function renewLessonVideoUse(
  useId: string,
  { seenAt, staleBefore }: { seenAt: Date; staleBefore: Date },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const renewed = await dbClient
    .update(use)
    .set({ seenAt: seenAt.toISOString() })
    .where(and(eq(use.id, useId), isHeld(staleBefore)))
    .returning({ id: use.id });

  return renewed.length > 0;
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
        isNull(use.madeAt),
        isNull(use.askedAt)
      )
    );
}

/** Gives a place back, unless a video was made with it. A trial video the service was asked for stays as a try. */
export async function releaseLessonVideoUse(useId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.delete(use).where(and(eq(use.id, useId), isNull(use.madeAt), isNull(use.askedAt)));
  await dbClient
    .update(use)
    .set({ failedAt: new Date().toISOString() })
    .where(and(eq(use.id, useId), isNull(use.madeAt)));
}
