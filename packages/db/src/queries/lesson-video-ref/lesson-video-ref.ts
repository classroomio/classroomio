import * as schema from '@db/schema';
import { and, db, desc, eq, inArray, sql, type DbOrTxClient } from '@db/drizzle';
import type { TLessonVideoRef, TLessonVideoRefStatus } from '@db/types';

import { finishLessonVideoUse } from './lesson-video-use';

export type LessonVideoRefKey = {
  organizationId: string;
  /** The lesson the video belongs to, or the media library entry. */
  lessonId: string;
  contentHash: string;
  language: string;
};

export type SaveLessonVideoRefInput = LessonVideoRefKey & {
  /** Null for a video that belongs to a media library entry. */
  courseId: string | null;
  serviceVideoId: string;
  copiedFrom?: { serviceVideoId: string; version: string };
  /** When the service made this generation. Left out when its usage could not be verified. */
  generatedAt?: string;
  theme?: string;
  voiceEnabled?: boolean;
  /** The regeneration attempt that made this video. */
  regenerationKey?: string;
  /** The place held in the monthly limit. It is used up when this saves a new video, and left alone otherwise. */
  useId?: string;
};

function refKeyCondition(input: LessonVideoRefKey) {
  return and(
    eq(schema.lessonVideoRef.organizationId, input.organizationId),
    eq(schema.lessonVideoRef.ownerId, input.lessonId),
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

/** The video one regeneration attempt made, so a repeat of the attempt is answered with it. */
export async function getLessonVideoRefByRegenerationKey(
  input: { organizationId: string; lessonId: string; language: string; regenerationKey: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.ownerId, input.lessonId),
        eq(schema.lessonVideoRef.language, input.language),
        eq(schema.lessonVideoRef.regenerationKey, input.regenerationKey)
      )
    )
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
        eq(schema.lessonVideoRef.ownerId, input.lessonId),
        input.language ? eq(schema.lessonVideoRef.language, input.language) : undefined,
        input.status ? eq(schema.lessonVideoRef.status, input.status) : undefined
      )
    )
    .orderBy(desc(schema.lessonVideoRef.createdAt))
    .limit(1);

  return row ?? null;
}

/** The library's copy of a video as it was at `version`. */
export async function getLessonVideoCopy(
  input: { organizationId: string; serviceVideoId: string; version: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.copiedFromVideoId, input.serviceVideoId),
        eq(schema.lessonVideoRef.copiedFromVersion, input.version)
      )
    )
    .limit(1);

  return row ?? null;
}

/** The video of each media library entry that students see, or its newest when none is public. */
export async function listLibraryVideoRefs(
  input: { organizationId: string; assetIds: string[] },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef[]> {
  if (input.assetIds.length === 0) return [];

  return dbClient
    .selectDistinctOn([schema.lessonVideoRef.ownerId])
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        inArray(schema.lessonVideoRef.assetId, input.assetIds)
      )
    )
    .orderBy(
      schema.lessonVideoRef.ownerId,
      desc(eq(schema.lessonVideoRef.status, 'published')),
      desc(schema.lessonVideoRef.createdAt)
    );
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
    const countNewVideo = async () => {
      if (input.useId) await finishLessonVideoUse(input.useId, now, tx);
    };

    await noteStoredLessonVideos(input, tx);

    const [inserted] = await tx
      .insert(schema.lessonVideoRef)
      .values({
        organizationId: input.organizationId,
        courseId: input.courseId,
        lessonId: input.courseId ? input.lessonId : null,
        assetId: input.courseId ? null : input.lessonId,
        copiedFromVideoId: input.copiedFrom?.serviceVideoId,
        copiedFromVersion: input.copiedFrom?.version,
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
    if (inserted) {
      await countNewVideo();

      return inserted;
    }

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
    if (isNewGeneration) await countNewVideo();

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

/** A lesson's videos in one language, newest first. `status` narrows them to one state. */
export async function listLessonVideoRefs(
  input: { organizationId: string; lessonId: string; language: string; status?: TLessonVideoRefStatus },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoRef[]> {
  return dbClient
    .select()
    .from(schema.lessonVideoRef)
    .where(
      and(
        eq(schema.lessonVideoRef.organizationId, input.organizationId),
        eq(schema.lessonVideoRef.ownerId, input.lessonId),
        eq(schema.lessonVideoRef.language, input.language),
        input.status ? eq(schema.lessonVideoRef.status, input.status) : undefined
      )
    )
    .orderBy(desc(schema.lessonVideoRef.createdAt));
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

export type StoredLessonVideos = { organizationId: string; lessonId: string };

function isDeleted() {
  return sql`((lesson.id IS NULL AND assets.id IS NULL) OR course.status = 'DELETED') IS TRUE`;
}

/**
 * Notes since when a lesson with videos in the service is deleted, or its course is, or a library entry is, and takes
 * the note back from one that is there again.
 */
export async function noteDeletedLessonsWithVideos(dbClient: DbOrTxClient = db): Promise<void> {
  await dbClient.execute(sql`
    UPDATE lesson_video_stored_lesson AS noted
    SET missing_since = CASE WHEN found.is_deleted THEN now() END
    FROM (
      SELECT stored.organization_id, stored.lesson_id, ${isDeleted()} AS is_deleted
      FROM lesson_video_stored_lesson AS stored
      LEFT JOIN lesson ON lesson.id = stored.lesson_id
      LEFT JOIN course ON course.id = lesson.course_id
      LEFT JOIN assets ON assets.id = stored.lesson_id
      WHERE ${isDeleted()} = (stored.missing_since IS NULL)
      FOR UPDATE OF stored SKIP LOCKED
    ) AS found
    WHERE noted.organization_id = found.organization_id AND noted.lesson_id = found.lesson_id
  `);
}

/**
 * Takes lessons that have been deleted for `keepMs` while the service still has their videos. A lesson that was taken
 * comes back after `retryAfterMs`, unless it was forgotten by then. One whose video was getting a voice within
 * `voiceTimeoutMs` is left for later, so a voice that was paid for is still charged.
 */
export async function takeDeletedLessonsWithVideos(
  input: { keepMs: number; retryAfterMs: number; voiceTimeoutMs: number; limit: number },
  dbClient: DbOrTxClient = db
): Promise<StoredLessonVideos[]> {
  const rows = await dbClient.execute<{ organization_id: string; lesson_id: string }>(sql`
    UPDATE lesson_video_stored_lesson AS taken SET tried_at = now()
    FROM (
      SELECT stored.organization_id, stored.lesson_id
      FROM lesson_video_stored_lesson AS stored
      WHERE stored.missing_since < now() - ${input.keepMs} * interval '1 millisecond'
        AND (stored.tried_at IS NULL OR stored.tried_at < now() - ${input.retryAfterMs} * interval '1 millisecond')
        AND (stored.voiced_at IS NULL OR stored.voiced_at < now() - ${input.voiceTimeoutMs} * interval '1 millisecond')
      ORDER BY stored.tried_at NULLS FIRST
      LIMIT ${input.limit}
      FOR UPDATE OF stored SKIP LOCKED
    ) AS due
    WHERE taken.organization_id = due.organization_id AND taken.lesson_id = due.lesson_id
    RETURNING taken.organization_id, taken.lesson_id
  `);

  return rows.map((row) => ({ organizationId: row.organization_id, lessonId: row.lesson_id }));
}

/** Whether a lesson is deleted at this moment, or its course is, or a library entry is. */
export async function isLessonDeleted(lessonId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  const [found] = await dbClient.execute<{ is_deleted: boolean }>(sql`
    SELECT ${isDeleted()} AS is_deleted
    FROM (SELECT ${lessonId}::uuid AS lesson_id) AS stored
    LEFT JOIN lesson ON lesson.id = stored.lesson_id
    LEFT JOIN course ON course.id = lesson.course_id
    LEFT JOIN assets ON assets.id = stored.lesson_id
  `);

  return found?.is_deleted === true;
}

/** Notes that the service has, or is about to have, videos of this lesson or library entry. */
export async function noteStoredLessonVideos(
  { organizationId, lessonId }: StoredLessonVideos,
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient.insert(schema.lessonVideoStoredLesson).values({ organizationId, lessonId }).onConflictDoNothing();
}

/** Notes that the service has no videos of this lesson any more. */
export async function forgetStoredLessonVideos(
  { organizationId, lessonId }: StoredLessonVideos,
  dbClient: DbOrTxClient = db
): Promise<void> {
  const stored = schema.lessonVideoStoredLesson;
  await dbClient.delete(stored).where(and(eq(stored.organizationId, organizationId), eq(stored.lessonId, lessonId)));
}
