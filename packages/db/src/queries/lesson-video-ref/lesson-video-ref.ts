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

export async function getLessonVideoRefByHash(
  input: LessonVideoRefKey,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient.select().from(schema.lessonVideoRef).where(refKeyCondition(input)).limit(1);

  return row ?? null;
}

/** The newest pointer for a lesson, whatever its content hash, so a read needs no hash from the caller. */
export async function getLatestLessonVideoRef(
  input: { organizationId: string; lessonId: string; language: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.lessonId, input.lessonId),
        eq(schema.lessonVideoRef.language, input.language)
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
      usageReceipt: input.usageReceipt,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [
        schema.lessonVideoRef.organizationId,
        schema.lessonVideoRef.lessonId,
        schema.lessonVideoRef.contentHash,
        schema.lessonVideoRef.language
      ],
      set: {
        courseId: input.courseId,
        serviceVideoId: input.serviceVideoId,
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
