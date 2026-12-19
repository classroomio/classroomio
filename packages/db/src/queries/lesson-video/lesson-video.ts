import * as schema from '@db/schema';
import { and, desc, eq, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TLessonVideo, TLessonVideoClip, TNewLessonVideoClip } from '@db/types';

export type SaveLessonVideoInput = {
  organizationId: string;
  courseId: string;
  lessonId: string;
  contentHash: string;
  language: string;
  scriptVersion: string;
  title: string;
  script: Record<string, unknown>[];
  llmProvider: string | null;
  llmModel: string | null;
  ttsProvider: string | null;
  ttsModel: string | null;
  narrationCharacters: number;
  costUnits: number;
  createdBy: string | null;
};

export async function getLessonVideoByHash(
  input: { organizationId: string; contentHash: string; language: string; scriptVersion: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideo | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideo)
    .where(
      and(
        eq(schema.lessonVideo.organizationId, input.organizationId),
        eq(schema.lessonVideo.contentHash, input.contentHash),
        eq(schema.lessonVideo.language, input.language),
        eq(schema.lessonVideo.scriptVersion, input.scriptVersion),
        eq(schema.lessonVideo.status, 'ready')
      )
    )
    .limit(1);

  return row ?? null;
}

export async function getLessonVideoById(
  lessonVideoId: string,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideo | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideo)
    .where(eq(schema.lessonVideo.id, lessonVideoId))
    .limit(1);

  return row ?? null;
}

/** The newest ready script for a lesson in one language, so readers do not need the content hash. */
export async function getLatestLessonVideoForLesson(
  input: { organizationId: string; lessonId: string; language: string },
  dbClient: DbOrTxClient = db
): Promise<TLessonVideo | null> {
  const [row] = await dbClient
    .select()
    .from(schema.lessonVideo)
    .where(
      and(
        eq(schema.lessonVideo.organizationId, input.organizationId),
        eq(schema.lessonVideo.lessonId, input.lessonId),
        eq(schema.lessonVideo.language, input.language),
        eq(schema.lessonVideo.status, 'ready')
      )
    )
    .orderBy(desc(schema.lessonVideo.createdAt))
    .limit(1);

  return row ?? null;
}

export async function saveLessonVideo(input: SaveLessonVideoInput, dbClient: DbOrTxClient = db): Promise<TLessonVideo> {
  const now = new Date().toISOString();
  const [row] = await dbClient
    .insert(schema.lessonVideo)
    .values({
      organizationId: input.organizationId,
      courseId: input.courseId,
      lessonId: input.lessonId,
      contentHash: input.contentHash,
      language: input.language,
      scriptVersion: input.scriptVersion,
      status: 'ready',
      title: input.title,
      script: input.script,
      llmProvider: input.llmProvider,
      llmModel: input.llmModel,
      ttsProvider: input.ttsProvider,
      ttsModel: input.ttsModel,
      narrationCharacters: input.narrationCharacters,
      costUnits: input.costUnits,
      createdBy: input.createdBy,
      error: null,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [
        schema.lessonVideo.organizationId,
        schema.lessonVideo.contentHash,
        schema.lessonVideo.language,
        schema.lessonVideo.scriptVersion
      ],
      set: {
        status: 'ready',
        title: input.title,
        script: input.script,
        llmProvider: input.llmProvider,
        llmModel: input.llmModel,
        ttsProvider: input.ttsProvider,
        ttsModel: input.ttsModel,
        narrationCharacters: input.narrationCharacters,
        costUnits: input.costUnits,
        error: null,
        updatedAt: now
      }
    })
    .returning();

  if (!row) {
    throw new Error('Failed to save lesson video');
  }

  return row;
}

export async function listLessonVideoClips(
  lessonVideoId: string,
  dbClient: DbOrTxClient = db
): Promise<TLessonVideoClip[]> {
  return dbClient
    .select()
    .from(schema.lessonVideoClip)
    .where(eq(schema.lessonVideoClip.lessonVideoId, lessonVideoId))
    .orderBy(schema.lessonVideoClip.segmentIndex);
}

export async function saveLessonVideoClips(
  lessonVideoId: string,
  clips: Omit<TNewLessonVideoClip, 'lessonVideoId' | 'createdAt'>[],
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (clips.length === 0) return;

  const now = new Date().toISOString();

  await dbClient
    .insert(schema.lessonVideoClip)
    .values(clips.map((clip) => ({ ...clip, lessonVideoId, createdAt: now })))
    .onConflictDoUpdate({
      target: [schema.lessonVideoClip.lessonVideoId, schema.lessonVideoClip.segmentIndex],
      set: {
        text: sql`excluded.text`,
        mimeType: sql`excluded.mime_type`,
        audioBase64: sql`excluded.audio_base64`,
        words: sql`excluded.words`,
        durationMs: sql`excluded.duration_ms`
      }
    });
}
