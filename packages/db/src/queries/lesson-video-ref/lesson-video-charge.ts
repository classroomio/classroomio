import * as schema from '@db/schema';
import {
  and,
  asc,
  db,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type DbOrTxClient,
  type TxClient
} from '@db/drizzle';
import type { TLessonVideoCharge } from '@db/types';

const charge = schema.lessonVideoCharge;

const MAX_OWED_AT_ONCE = 20;

export interface LessonVideoGenerationUsage {
  organizationId: string;
  /** Null for a video that belongs to a media library entry, which `lessonId` then names. */
  courseId: string | null;
  lessonId: string;
  userId: string;
  serviceVideoId: string;
  generatedAt: string;
  promptTokens: number;
  completionTokens: number;
  voiceCharacters: number;
}

/**
 * Notes what a generation used, to be charged once. A replay reports the same model usage, or none after an
 * edit, and returns the generation it repeats. Returns null when nothing was ever used.
 */
export async function noteLessonVideoGeneration(
  usage: LessonVideoGenerationUsage,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoCharge | null> {
  const voiceCharacters = sql`GREATEST(${charge.voiceCharacters}, ${usage.voiceCharacters})`;

  if (usage.promptTokens + usage.completionTokens === 0) {
    const [latest] = await dbClient
      .select({ id: charge.id })
      .from(charge)
      .where(and(eq(charge.organizationId, usage.organizationId), eq(charge.serviceVideoId, usage.serviceVideoId)))
      .orderBy(desc(charge.generatedAt))
      .limit(1);

    if (latest) {
      const [repeated] = await dbClient
        .update(charge)
        .set({ voiceCharacters })
        .where(eq(charge.id, latest.id))
        .returning();

      return repeated ?? null;
    }

    if (usage.voiceCharacters === 0) return null;
  }

  const [noted] = await dbClient
    .insert(charge)
    .values(usage)
    .onConflictDoUpdate({
      target: [charge.organizationId, charge.serviceVideoId, charge.promptTokens, charge.completionTokens],
      set: { voiceCharacters }
    })
    .returning();

  return noted ?? null;
}

/** Whether the studio voice of a video has been noted, charged or not. */
export async function hasLessonVideoVoiceCharge(
  input: { organizationId: string; serviceVideoId: string },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const [row] = await dbClient
    .select({ id: charge.id })
    .from(charge)
    .where(
      and(
        eq(charge.organizationId, input.organizationId),
        eq(charge.serviceVideoId, input.serviceVideoId),
        gt(charge.voiceCharacters, 0)
      )
    )
    .limit(1);

  return Boolean(row);
}

/** Reads a charge and holds its row until the transaction ends. */
export async function lockLessonVideoCharge(id: string, tx: TxClient): Promise<TLessonVideoCharge | null> {
  const [row] = await tx.select().from(charge).where(eq(charge.id, id)).for('update');

  return row ?? null;
}

export async function markLessonVideoCharged(
  input: { id: string; voiceCharacters: number },
  tx: TxClient
): Promise<void> {
  const chargedAt = new Date().toISOString();
  await tx
    .update(charge)
    .set({ chargedAt, chargedVoiceCharacters: input.voiceCharacters })
    .where(eq(charge.id, input.id));
}

/** Drops the fully charged generations of a deleted video, so the same video made again is a new one. */
export async function forgetSettledLessonVideoCharges(
  input: { organizationId: string; serviceVideoId: string },
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient
    .delete(charge)
    .where(
      and(
        eq(charge.organizationId, input.organizationId),
        eq(charge.serviceVideoId, input.serviceVideoId),
        isNotNull(charge.chargedAt),
        lte(charge.voiceCharacters, charge.chargedVoiceCharacters)
      )
    );
}

/** The units an account's generations still owe, the voice at `voiceUnits` for 1,000 characters. */
export async function sumOwedLessonVideoUnits(
  organizationIds: string[],
  voiceUnits: number,
  dbClient: DbOrTxClient = db
): Promise<number> {
  const tokens = sql`CASE WHEN ${charge.chargedAt} IS NULL THEN ${charge.promptTokens} + ${charge.completionTokens} ELSE 0 END`;
  const characters = sql`GREATEST(${charge.voiceCharacters} - ${charge.chargedVoiceCharacters}, 0)`;
  const [row] = await dbClient
    .select({ total: sql<number>`COALESCE(SUM(${tokens} + CEIL(${characters} * ${voiceUnits}::numeric / 1000)), 0)` })
    .from(charge)
    .where(
      and(
        inArray(charge.organizationId, organizationIds),
        or(isNull(charge.chargedAt), gt(charge.voiceCharacters, charge.chargedVoiceCharacters))
      )
    );

  return Number(row?.total ?? 0);
}

/** An organization's generations that are not fully charged, oldest first, whether or not the video still exists. */
export async function listOwedLessonVideoCharges(
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<{ id: string }[]> {
  return dbClient
    .select({ id: charge.id })
    .from(charge)
    .where(
      and(
        eq(charge.organizationId, organizationId),
        or(isNull(charge.chargedAt), gt(charge.voiceCharacters, charge.chargedVoiceCharacters))
      )
    )
    .orderBy(asc(charge.createdAt))
    .limit(MAX_OWED_AT_ONCE);
}
