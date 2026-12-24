import * as schema from '@db/schema';

import { sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import type { TCourseContentVolume } from '@cio/utils/functions/learning-path-course-rules';

export interface TCourseDurationInputs extends TCourseContentVolume {
  estimatedMinutes: number | null;
}

type TCourseDurationRow = {
  course_id: string;
  estimated_minutes: number | null;
  video_seconds: number | null;
  words: number | null;
  questions: number | null;
};

/**
 * What a duration estimate needs per course: the admin estimate, uploaded video seconds, words of
 * lesson text (one locale per block, English first) and exercise question count. Courses with no
 * content get zeros.
 */
export async function getCourseDurationInputs(
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, TCourseDurationInputs>> {
  const inputs = new Map<string, TCourseDurationInputs>();
  if (courseIds.length === 0) return inputs;

  try {
    const idList = sql.join(
      courseIds.map((courseId) => sql`${courseId}::uuid`),
      sql`, `
    );

    const rows = await dbClient.execute<TCourseDurationRow>(sql`
      WITH requested AS (
        SELECT c.id AS course_id, c.estimated_minutes
        FROM ${schema.course} c
        WHERE c.id IN (${idList})
      ),
      placed_blocks AS (
        SELECT DISTINCT l.course_id, b.id AS block_id, b.type, b.data
        FROM requested r
        JOIN ${schema.lesson} l ON l.course_id = r.course_id
        JOIN ${schema.blockPlacement} bp ON bp.lesson_id = l.id
        JOIN ${schema.block} b ON b.id = bp.block_id AND b.deleted_at IS NULL
      ),
      video AS (
        SELECT course_id, SUM(seconds) AS seconds FROM (
          SELECT pb.course_id, COALESCE(a.duration_seconds, 0) AS seconds
          FROM placed_blocks pb
          JOIN ${schema.asset} a ON a.id::text = pb.data->>'assetId'
          WHERE pb.type = 'video'
          UNION ALL
          SELECT pb.course_id, COALESCE(a.duration_seconds, 0) AS seconds
          FROM placed_blocks pb
          JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(pb.data->'tabs') = 'array' THEN pb.data->'tabs' ELSE '[]'::jsonb END
          ) AS tab ON tab->'media'->>'kind' = 'video'
          JOIN ${schema.asset} a ON a.id::text = tab->'media'->'data'->>'assetId'
          WHERE pb.type = 'tabs'
        ) video_sources GROUP BY course_id
      ),
      block_text AS (
        SELECT DISTINCT ON (pb.course_id, pb.block_id) pb.course_id,
          trim(regexp_replace(COALESCE(bl.content, ''), '<[^>]*>', ' ', 'g')) AS plain
        FROM placed_blocks pb
        JOIN ${schema.blockLocale} bl ON bl.block_id = pb.block_id
        ORDER BY pb.course_id, pb.block_id, (bl.locale = 'en') DESC, bl.locale
      ),
      text_words AS (
        SELECT course_id,
          SUM(CASE WHEN plain = '' THEN 0 ELSE array_length(regexp_split_to_array(plain, '\\s+'), 1) END) AS words
        FROM block_text
        GROUP BY course_id
      ),
      questions AS (
        SELECT ex.course_id, COUNT(q.id) AS questions
        FROM requested r
        JOIN ${schema.exercise} ex ON ex.course_id = r.course_id
        JOIN ${schema.question} q ON q.exercise_id = ex.id
        GROUP BY ex.course_id
      )
      SELECT r.course_id, r.estimated_minutes,
        COALESCE(v.seconds, 0)::int AS video_seconds,
        COALESCE(w.words, 0)::int AS words,
        COALESCE(q.questions, 0)::int AS questions
      FROM requested r
      LEFT JOIN video v ON v.course_id = r.course_id
      LEFT JOIN text_words w ON w.course_id = r.course_id
      LEFT JOIN questions q ON q.course_id = r.course_id
    `);

    for (const row of rows) {
      const videoSeconds = Number(row.video_seconds ?? 0);
      const words = Number(row.words ?? 0);
      const questions = Number(row.questions ?? 0);
      const durationInputs: TCourseDurationInputs = {
        estimatedMinutes: row.estimated_minutes,
        videoSeconds,
        words,
        questions
      };

      inputs.set(row.course_id, durationInputs);
    }

    return inputs;
  } catch (error) {
    console.error('getCourseDurationInputs error:', error);
    throw new Error(
      `Failed to get course duration inputs: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
