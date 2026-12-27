import * as schema from '@db/schema';
import { and, db, desc, eq, sql, type DbOrTxClient, type TxClient } from '@db/drizzle';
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
  /** When the service made this generation. Left out when its usage could not be verified. */
  generatedAt?: string;
  theme?: string;
  voiceEnabled?: boolean;
  /** The regeneration attempt that made this video. */
  regenerationKey?: string;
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
 * the teacher published even while a newer draft sits above it. Without a `language` it is the newest in any.
 */
export async function getLatestLessonVideoRef(
  input: { organizationId: string; lessonId: string; language?: string; status?: TLessonVideoRefStatus },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.lessonId, input.lessonId),
        input.language ? eq(schema.lessonVideoRef.language, input.language) : undefined,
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

/**
 * Saves the pointer to a finished video. Saving a video again keeps its status, unless the service made it
 * anew under the same id: a later generation starts as a draft.
 */
export async function saveLessonVideoRef(
  input: SaveLessonVideoRefInput,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef> {
  const now = new Date().toISOString();
  const settings = {
    ...(input.theme ? { theme: input.theme } : {}),
    ...(input.voiceEnabled === undefined ? {} : { voiceEnabled: input.voiceEnabled })
  };

  return dbClient.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(schema.lessonVideoRef)
      .values({
        organizationId: input.organizationId,
        courseId: input.courseId,
        lessonId: input.lessonId,
        serviceVideoId: input.serviceVideoId,
        contentHash: input.contentHash,
        language: input.language,
        status: 'draft',
        ...settings,
        regenerationKey: input.regenerationKey,
        generatedAt: input.generatedAt,
        createdAt: now,
        updatedAt: now
      })
      .onConflictDoNothing({
        target: [schema.lessonVideoRef.organizationId, schema.lessonVideoRef.serviceVideoId]
      })
      .returning();
    if (inserted) return inserted;

    const [stored] = await tx
      .select()
      .from(schema.lessonVideoRef)
      .where(
        and(
          eq(schema.lessonVideoRef.organizationId, input.organizationId),
          eq(schema.lessonVideoRef.serviceVideoId, input.serviceVideoId)
        )
      )
      .for('update');
    if (!stored) throw new Error('Failed to save lesson video reference');

    const storedTime = stored.generatedAt ? Date.parse(stored.generatedAt) : null;
    const incomingTime = input.generatedAt ? Date.parse(input.generatedAt) : null;
    const isLater = incomingTime !== null && (storedTime === null || incomingTime > storedTime);
    const isNewGeneration = isLater && storedTime !== null;
    const [updated] = await tx
      .update(schema.lessonVideoRef)
      .set({
        courseId: input.courseId,
        updatedAt: now,
        ...(isLater ? { generatedAt: input.generatedAt } : {}),
        ...(isNewGeneration ? { status: 'draft', createdAt: now, ...settings } : {})
      })
      .where(eq(schema.lessonVideoRef.id, stored.id))
      .returning();
    if (!updated) throw new Error('Failed to save lesson video reference');

    return updated;
  });
}

/**
 * Saves the ClassroomIO-owned settings of a lesson's video: the look and whether the service
 * narrates. They live on the pointer row and apply to the next generation. Without a `serviceVideoId`
 * they are saved on the lesson's newest video.
 */
export async function updateLessonVideoRefSettings(
  input: {
    organizationId: string;
    lessonId: string;
    language: string;
    serviceVideoId?: string;
    theme?: string;
    voiceEnabled?: boolean;
  },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const { organizationId, lessonId, language, serviceVideoId } = input;
  const target = serviceVideoId
    ? await getLessonVideoRefByServiceVideoId({ organizationId, serviceVideoId }, dbClient)
    : await getLatestLessonVideoRef({ organizationId, lessonId, language }, dbClient);

  if (!target) return null;

  const updatedAt = new Date().toISOString();
  const [row] = await dbClient
    .update(schema.lessonVideoRef)
    .set({
      ...(input.theme ? { theme: input.theme } : {}),
      ...(input.voiceEnabled === undefined ? {} : { voiceEnabled: input.voiceEnabled }),
      updatedAt
    })
    .where(eq(schema.lessonVideoRef.id, target.id))
    .returning();

  return row ?? null;
}

/**
 * Runs a change to which video of a lesson is public, one at a time for each lesson and language. The pointers
 * keep their old state when it fails.
 */
export async function changePublishedLessonVideo<T>(
  input: { lessonId: string; language: string },
  change: (tx: TxClient) => Promise<T>
): Promise<T> {
  const lockKey = `lesson_video_published:${input.lessonId}:${input.language}`;

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);

    return change(tx);
  });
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
  const updatedAt = new Date().toISOString();
  const [row] = await dbClient
    .update(schema.lessonVideoRef)
    .set({ status: input.status, updatedAt })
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
