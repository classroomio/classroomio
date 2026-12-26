import * as schema from '@db/schema';
import { and, desc, eq, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TLessonVideoRef, TLessonVideoRefStatus } from '@db/types';

export type LessonVideoRefKey = {
  organizationId: string;
  lessonId: string;
  contentHash: string;
  language: string;
};

export type SaveLessonVideoRefInput = LessonVideoRefKey & {
  courseId: string;
  serviceVideoId: string;
  usageReceipt: Record<string, unknown> | null;
  theme?: string;
  voiceEnabled?: boolean;
};

export type LessonVideoRefMetering = {
  signature: string;
  tokens: number;
  ttsCharacters: number;
  meteredAt: string;
};

function refKeyCondition(input: LessonVideoRefKey) {
  return and(
    eq(schema.lessonVideoRef.organizationId, input.organizationId),
    eq(schema.lessonVideoRef.lessonId, input.lessonId),
    eq(schema.lessonVideoRef.contentHash, input.contentHash),
    eq(schema.lessonVideoRef.language, input.language)
  );
}

/**
 * The newest video generated from one text. A regeneration of unchanged text keeps the older
 * pointer, so the hash alone no longer identifies a single row.
 */
export async function getLessonVideoRefByHash(
  input: LessonVideoRefKey,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(refKeyCondition(input))
    .orderBy(desc(schema.lessonVideoRef.createdAt))
    .limit(1);

  return row ?? null;
}

/**
 * The newest pointer for a lesson, whatever its content hash, so a read needs no hash from the
 * caller. `status` narrows it to the newest pointer in that state: a student sees the last video
 * the teacher published even while a newer draft sits above it.
 */
export async function getLatestLessonVideoRef(
  input: { organizationId: string; lessonId: string; language: string; status?: TLessonVideoRefStatus },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.lessonId, input.lessonId),
        eq(schema.lessonVideoRef.language, input.language),
        input.status ? eq(schema.lessonVideoRef.status, input.status) : undefined
      )
    )
    .orderBy(desc(schema.lessonVideoRef.createdAt))
    .limit(1);

  return row ?? null;
}

export async function getLessonVideoRefByServiceVideoId(
  input: { organizationId: string; serviceVideoId: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.serviceVideoId, input.serviceVideoId)
      )
    )
    .limit(1);

  return row ?? null;
}

export async function saveLessonVideoRef(
  input: SaveLessonVideoRefInput,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef> {
  const now = new Date().toISOString();
  const [row] = await dbClient
    .insert(schema.lessonVideoRef)
    .values({
      organizationId: input.organizationId,
      courseId: input.courseId,
      lessonId: input.lessonId,
      serviceVideoId: input.serviceVideoId,
      contentHash: input.contentHash,
      language: input.language,
      status: 'draft',
      ...(input.theme ? { theme: input.theme } : {}),
      ...(input.voiceEnabled === undefined ? {} : { voiceEnabled: input.voiceEnabled }),
      usageReceipt: input.usageReceipt,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [schema.lessonVideoRef.organizationId, schema.lessonVideoRef.serviceVideoId],
      set: {
        courseId: input.courseId,
        // A repeated `done` for a receipt already recorded must not wipe its metering marker,
        // or the same generation would be charged again.
        usageReceipt: sql`CASE
          WHEN ${schema.lessonVideoRef.usageReceipt}->>'signature' IS NOT DISTINCT FROM excluded.usage_receipt->>'signature'
          THEN ${schema.lessonVideoRef.usageReceipt}
          ELSE excluded.usage_receipt
        END`,
        updatedAt: now
      }
    })
    .returning();

  if (!row) {
    throw new Error('Failed to save lesson video reference');
  }

  return row;
}

/**
 * Records that one signed receipt was metered, and only for the caller that gets there first:
 * the claim is keyed on the receipt's signature, so a re-delivered `done` is a no-op while a
 * genuinely new generation (a new signature) is still chargeable.
 */
export async function claimLessonVideoRefMetering(
  input: { organizationId: string; serviceVideoId: string; metering: LessonVideoRefMetering },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const meteringJson = JSON.stringify(input.metering);

  const [row] = await dbClient
    .update(schema.lessonVideoRef)
    .set({
      usageReceipt: sql`jsonb_set(COALESCE(${schema.lessonVideoRef.usageReceipt}, '{}'::jsonb), '{metering}', ${meteringJson}::jsonb)`,
      updatedAt: new Date().toISOString()
    })
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.serviceVideoId, input.serviceVideoId),
        sql`${schema.lessonVideoRef.usageReceipt}->>'signature' = ${input.metering.signature}`,
        sql`${schema.lessonVideoRef.usageReceipt}->'metering' IS NULL`
      )
    )
    .returning();

  return row ?? null;
}

/** Clears the claim of one signature only, so a late release cannot reopen another charge. */
export async function releaseLessonVideoRefMetering(
  input: { organizationId: string; serviceVideoId: string; signature: string },
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient
    .update(schema.lessonVideoRef)
    .set({
      usageReceipt: sql`COALESCE(${schema.lessonVideoRef.usageReceipt}, '{}'::jsonb) - 'metering'`,
      updatedAt: new Date().toISOString()
    })
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.serviceVideoId, input.serviceVideoId),
        sql`${schema.lessonVideoRef.usageReceipt}->'metering'->>'signature' = ${input.signature}`
      )
    );
}

/**
 * Saves the ClassroomIO-owned settings of a lesson's video: the look and whether the service
 * narrates. They live on the pointer row and apply to the next generation.
 */
export async function updateLessonVideoRefSettings(
  input: {
    organizationId: string;
    lessonId: string;
    language: string;
    theme?: string;
    voiceEnabled?: boolean;
  },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const latest = await getLatestLessonVideoRef(
    { organizationId: input.organizationId, lessonId: input.lessonId, language: input.language },
    dbClient
  );

  if (!latest) return null;

  const [row] = await dbClient
    .update(schema.lessonVideoRef)
    .set({
      ...(input.theme ? { theme: input.theme } : {}),
      ...(input.voiceEnabled === undefined ? {} : { voiceEnabled: input.voiceEnabled }),
      updatedAt: new Date().toISOString()
    })
    .where(eq(schema.lessonVideoRef.id, latest.id))
    .returning();

  return row ?? null;
}

/** Every published pointer for a lesson and language, so publishing one can retire the rest. */
export async function listPublishedLessonVideoRefs(
  input: { organizationId: string; lessonId: string; language: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef[]> {
  return dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.lessonId, input.lessonId),
        eq(schema.lessonVideoRef.language, input.language),
        eq(schema.lessonVideoRef.status, 'published')
      )
    );
}

export async function setLessonVideoRefStatus(
  input: { organizationId: string; serviceVideoId: string; status: TLessonVideoRefStatus },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .update(schema.lessonVideoRef)
    .set({ status: input.status, updatedAt: new Date().toISOString() })
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.serviceVideoId, input.serviceVideoId)
      )
    )
    .returning();

  return row ?? null;
}

export async function deleteLessonVideoRef(
  input: { organizationId: string; serviceVideoId: string },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const rows = await dbClient
    .delete(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.serviceVideoId, input.serviceVideoId)
      )
    )
    .returning({ id: schema.lessonVideoRef.id });

  return rows.length > 0;
}

/** Unmetered pointers, so a receipt that was saved but never charged is retried on the next read. */
export async function listUnmeteredLessonVideoRefs(
  input: { organizationId: string; lessonId: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef[]> {
  return dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.lessonId, input.lessonId),
        sql`${schema.lessonVideoRef.usageReceipt}->'metering' IS NULL`,
        sql`${schema.lessonVideoRef.usageReceipt}->'receipt' IS NOT NULL`
      )
    )
    .orderBy(desc(schema.lessonVideoRef.createdAt))
    .limit(5);
}

export const lessonVideoRefIsMetered = (ref: TLessonVideoRef | null): boolean =>
  Boolean(ref?.usageReceipt && (ref.usageReceipt as { metering?: unknown }).metering);
