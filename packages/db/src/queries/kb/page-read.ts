import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';

export type KbPageReadRow = {
  kbPageId: string;
  maxProgress: number;
  openedAt: string;
  completedAt: string | null;
};

const kbPageReadSelect = {
  kbPageId: schema.kbPageRead.kbPageId,
  maxProgress: schema.kbPageRead.maxProgress,
  openedAt: schema.kbPageRead.openedAt,
  completedAt: schema.kbPageRead.completedAt
};

/** A cited page learners of the lesson may open: a published, shared workspace page that is not in the trash. */
const citedKbPageReadableByLearners = and(
  isNull(schema.kbPage.deletedAt),
  eq(schema.kbPage.origin, 'organization'),
  eq(schema.kbPage.isTemplate, false),
  eq(schema.kbPage.status, 'published'),
  ne(schema.kbPage.visibility, 'private')
);

/** Ids of the pages a lesson cites that its learners may open. */
export async function listLearnerReadableCitedKbPageIds(lessonId: string): Promise<Set<string>> {
  try {
    const rows = await db
      .select({ kbPageId: schema.kbPageCitation.kbPageId })
      .from(schema.kbPageCitation)
      .innerJoin(schema.kbPage, eq(schema.kbPageCitation.kbPageId, schema.kbPage.id))
      .where(and(eq(schema.kbPageCitation.lessonId, lessonId), citedKbPageReadableByLearners));

    return new Set(rows.map((row) => row.kbPageId));
  } catch (error) {
    console.error('listLearnerReadableCitedKbPageIds error:', error);
    throw new Error('Failed to list cited pages');
  }
}

/** Required pages of the lesson, readable by its learners, that the learner has not read to the end. */
export async function listUnreadRequiredKbPageIds(lessonId: string, profileId: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ kbPageId: schema.kbPageCitation.kbPageId })
      .from(schema.kbPageCitation)
      .innerJoin(schema.kbPage, eq(schema.kbPageCitation.kbPageId, schema.kbPage.id))
      .leftJoin(
        schema.kbPageRead,
        and(eq(schema.kbPageRead.kbPageId, schema.kbPageCitation.kbPageId), eq(schema.kbPageRead.profileId, profileId))
      )
      .where(
        and(
          eq(schema.kbPageCitation.lessonId, lessonId),
          eq(schema.kbPageCitation.isRequired, true),
          citedKbPageReadableByLearners,
          isNull(schema.kbPageRead.completedAt)
        )
      );

    return rows.map((row) => row.kbPageId);
  } catch (error) {
    console.error('listUnreadRequiredKbPageIds error:', error);
    throw new Error('Failed to check required reading');
  }
}

/** The learner's reads of the given pages, keyed by page id. */
export async function getKbPageReads(profileId: string, kbPageIds: string[]): Promise<Map<string, KbPageReadRow>> {
  if (kbPageIds.length === 0) return new Map();

  try {
    const rows = await db
      .select(kbPageReadSelect)
      .from(schema.kbPageRead)
      .where(and(eq(schema.kbPageRead.profileId, profileId), inArray(schema.kbPageRead.kbPageId, kbPageIds)));

    return new Map(rows.map((row) => [row.kbPageId, row]));
  } catch (error) {
    console.error('getKbPageReads error:', error);
    throw new Error('Failed to read reading progress');
  }
}

/**
 * Records how far a learner read a page in one statement. The first call opens the read. A read completes once the
 * learner reaches the end at least `minSecondsOpen` after opening it, and stays complete when the page changes later.
 */
export async function recordKbPageReadProgress(values: {
  organizationId: string;
  kbPageId: string;
  profileId: string;
  lessonId: string;
  progress: number;
  reachedEnd: boolean;
  minSecondsOpen: number;
  contentHash: string;
}): Promise<KbPageReadRow> {
  try {
    const completesNow = sql`${values.reachedEnd}::boolean and ${schema.kbPageRead.openedAt} <= now() - make_interval(secs => ${values.minSecondsOpen}::double precision)`;
    const [row] = await db
      .insert(schema.kbPageRead)
      .values({
        organizationId: values.organizationId,
        kbPageId: values.kbPageId,
        profileId: values.profileId,
        lessonId: values.lessonId,
        maxProgress: values.reachedEnd ? 100 : values.progress,
        openedAt: sql`now()`,
        updatedAt: sql`now()`
      })
      .onConflictDoUpdate({
        target: [schema.kbPageRead.kbPageId, schema.kbPageRead.profileId],
        set: {
          maxProgress: sql`greatest(${schema.kbPageRead.maxProgress}, ${values.reachedEnd ? 100 : values.progress}::smallint)`,
          completedAt: sql`coalesce(${schema.kbPageRead.completedAt}, case when ${completesNow} then now() end)`,
          readContentHash: sql`case when ${schema.kbPageRead.completedAt} is null and ${completesNow} then ${values.contentHash}::varchar else ${schema.kbPageRead.readContentHash} end`,
          lessonId: values.lessonId,
          updatedAt: sql`now()`
        }
      })
      .returning(kbPageReadSelect);

    return row;
  } catch (error) {
    console.error('recordKbPageReadProgress error:', error);
    throw new Error('Failed to record reading progress');
  }
}
