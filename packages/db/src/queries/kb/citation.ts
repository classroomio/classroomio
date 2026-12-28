import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../drizzle';
import * as schema from '../../schema';
import { kbPageListSelect, type KbPageListRow } from './kb-page';

type TBlockLocale = (typeof schema.locale.enumValues)[number];

/** The source a synced page comes from, with the content hash its last sync recorded. */
export type KbPageSourceVersion = {
  provider: (typeof schema.kbSourceProvider.enumValues)[number];
  contentHash: string | null;
  flagLessons: boolean;
};

/**
 * A page's blocks as hashes, in page order, one hash over all of them, and for a synced page its source's content
 * hash.
 */
export type KbPageFingerprint = {
  contentHash: string;
  blockHashes: Record<string, string>;
  blockOrder: string[];
  source: KbPageSourceVersion | null;
  /**
   * The same hashes as fingerprints recorded before heading `data-toc-id`s were left out, so lessons cited then
   * are not reported as outdated when nothing changed.
   */
  legacy?: { contentHash: string; blockHashes: Record<string, string> };
};

export type KbPageCitationRow = {
  id: string;
  organizationId: string;
  kbPageId: string;
  lessonId: string;
  citedContentHash: string;
  citedBlockHashes: Record<string, string>;
  citedSourceHash: string | null;
  isRequired: boolean;
  anchorBlockId: string | null;
  sortOrder: number;
  note: string | null;
  citedAt: string;
};

/** What a teacher sets on a citation: required reading, the lesson heading it supports, its order and a note. */
export type KbPageCitationSettings = {
  isRequired?: boolean;
  anchorBlockId?: string | null;
  sortOrder?: number;
  note?: string | null;
};

export type KbPageCitingLessonRow = KbPageCitationRow & {
  lessonTitle: string;
  sectionId: string | null;
  courseId: string;
  courseTitle: string;
};

export type KbPageLessonCitationRow = KbPageCitationRow & {
  kbPageTitle: string;
  kbPageIcon: string | null;
};

export type KbPageAcademyCourseRow = {
  id: string;
  title: string;
  slug: string;
  lessonCount: number;
  citingLessonCount: number;
};

const citationSelect = {
  id: schema.kbPageCitation.id,
  organizationId: schema.kbPageCitation.organizationId,
  kbPageId: schema.kbPageCitation.kbPageId,
  lessonId: schema.kbPageCitation.lessonId,
  citedContentHash: schema.kbPageCitation.citedContentHash,
  citedBlockHashes: schema.kbPageCitation.citedBlockHashes,
  citedSourceHash: schema.kbPageCitation.citedSourceHash,
  isRequired: schema.kbPageCitation.isRequired,
  anchorBlockId: schema.kbPageCitation.anchorBlockId,
  sortOrder: schema.kbPageCitation.sortOrder,
  note: schema.kbPageCitation.note,
  citedAt: schema.kbPageCitation.citedAt
};

/**
 * Heading anchor ids are not content: older editors minted a fresh one on each save, and headings saved without one
 * get one later. Both `data-toc-id` and `id` are left out of the fingerprint.
 */
const HEADING_TOC_ID_PATTERN = '(<h[1-6][^>]*)\\s+data-toc-id="[^"]*"';
const HEADING_ID_PATTERN = '(<h[1-6][^>]*)\\s+id="[^"]*"';
const LEGACY_HEADING_ID_PATTERN = '(<h[1-6])\\s+id="[^"]*"';

function hashBlockList(blockHashes: string[]): string {
  return createHash('sha256').update(blockHashes.join(',')).digest('hex');
}

async function getKbPageSourceVersions(kbPageIds: string[]): Promise<Map<string, KbPageSourceVersion>> {
  const rows = await db
    .select({
      kbPageId: schema.kbPageSource.kbPageId,
      provider: schema.kbSource.provider,
      contentHash: schema.kbPageSource.contentHash,
      flagLessons: schema.kbSource.flagLessons
    })
    .from(schema.kbPageSource)
    .innerJoin(schema.kbSource, eq(schema.kbSource.id, schema.kbPageSource.sourceId))
    .where(and(inArray(schema.kbPageSource.kbPageId, kbPageIds), isNull(schema.kbPageSource.detachedAt)));

  return new Map(
    rows.map((row) => [
      row.kbPageId,
      { provider: row.provider, contentHash: row.contentHash, flagLessons: row.flagLessons }
    ])
  );
}

/**
 * Fingerprints each page from its placed blocks: type, data and the text in `locale`. Pages with no blocks get the
 * hash of an empty list.
 */
export async function getKbPageFingerprints(
  kbPageIds: string[],
  locale: TBlockLocale
): Promise<Map<string, KbPageFingerprint>> {
  const fingerprints = new Map<string, KbPageFingerprint>();
  if (kbPageIds.length === 0) return fingerprints;

  try {
    const rows = await db
      .select({
        kbPageId: schema.blockPlacement.kbPageId,
        blockId: schema.block.id,
        hash: sql<string>`md5(${schema.block.type} || ':' || ${schema.block.data}::text || ':' || regexp_replace(regexp_replace(coalesce(${schema.blockLocale.content}, ''), ${HEADING_TOC_ID_PATTERN}, '\\1', 'g'), ${HEADING_ID_PATTERN}, '\\1', 'g'))`,
        legacyHash: sql<string>`md5(${schema.block.type} || ':' || ${schema.block.data}::text || ':' || regexp_replace(coalesce(${schema.blockLocale.content}, ''), ${LEGACY_HEADING_ID_PATTERN}, '\\1', 'g'))`
      })
      .from(schema.blockPlacement)
      .innerJoin(schema.block, eq(schema.blockPlacement.blockId, schema.block.id))
      .leftJoin(
        schema.blockLocale,
        and(eq(schema.blockLocale.blockId, schema.block.id), eq(schema.blockLocale.locale, locale))
      )
      .where(and(inArray(schema.blockPlacement.kbPageId, kbPageIds), isNull(schema.block.deletedAt)))
      .orderBy(asc(schema.blockPlacement.kbPageId), sql`${schema.blockPlacement.position} collate "C"`);

    const grouped = new Map<string, Array<{ blockId: string; hash: string; legacyHash: string }>>();
    for (const row of rows) {
      if (!row.kbPageId) continue;

      const list = grouped.get(row.kbPageId) ?? [];
      list.push({ blockId: row.blockId, hash: row.hash, legacyHash: row.legacyHash });
      grouped.set(row.kbPageId, list);
    }

    const sources = await getKbPageSourceVersions(kbPageIds);

    for (const kbPageId of kbPageIds) {
      const blocks = grouped.get(kbPageId) ?? [];
      const blockHashes = Object.fromEntries(blocks.map((block) => [block.blockId, block.hash]));
      const contentHash = hashBlockList(blocks.map((block) => block.hash));
      const blockOrder = blocks.map((block) => block.blockId);
      const legacyBlockHashes = Object.fromEntries(blocks.map((block) => [block.blockId, block.legacyHash]));
      const legacyContentHash = hashBlockList(blocks.map((block) => block.legacyHash));
      const legacy = { contentHash: legacyContentHash, blockHashes: legacyBlockHashes };
      const source = sources.get(kbPageId) ?? null;

      fingerprints.set(kbPageId, { contentHash, blockHashes, blockOrder, source, legacy });
    }

    return fingerprints;
  } catch (error) {
    console.error('getKbPageFingerprints error:', error);
    throw new Error('Failed to read page versions');
  }
}

/** Records that a lesson was written from a page, or moves an existing citation to the page's current version. */
export async function upsertKbPageCitation(values: {
  organizationId: string;
  kbPageId: string;
  lessonId: string;
  citedBy: string;
  fingerprint: KbPageFingerprint;
  settings?: KbPageCitationSettings;
}): Promise<KbPageCitationRow> {
  try {
    const now = new Date().toISOString();
    const settings = values.settings ?? {};
    const [row] = await db
      .insert(schema.kbPageCitation)
      .values({
        organizationId: values.organizationId,
        kbPageId: values.kbPageId,
        lessonId: values.lessonId,
        citedBy: values.citedBy,
        citedContentHash: values.fingerprint.contentHash,
        citedBlockHashes: values.fingerprint.blockHashes,
        citedSourceHash: values.fingerprint.source?.contentHash ?? null,
        citedAt: now,
        ...settings
      })
      .onConflictDoUpdate({
        target: [schema.kbPageCitation.lessonId, schema.kbPageCitation.kbPageId],
        set: {
          citedContentHash: values.fingerprint.contentHash,
          citedBlockHashes: values.fingerprint.blockHashes,
          citedSourceHash: values.fingerprint.source?.contentHash ?? null,
          citedAt: now,
          ...settings
        }
      })
      .returning(citationSelect);

    return row;
  } catch (error) {
    console.error('upsertKbPageCitation error:', error);
    throw new Error('Failed to cite page');
  }
}

/** Moves citations to the page's current version, so they no longer count as written from an earlier one. */
export async function rebaseKbPageCitations(citationIds: string[], fingerprint: KbPageFingerprint): Promise<void> {
  if (citationIds.length === 0) return;

  const citedAt = new Date().toISOString();
  const citedSourceHash = fingerprint.source?.contentHash ?? null;

  try {
    await db
      .update(schema.kbPageCitation)
      .set({
        citedContentHash: fingerprint.contentHash,
        citedBlockHashes: fingerprint.blockHashes,
        citedSourceHash,
        citedAt
      })
      .where(inArray(schema.kbPageCitation.id, citationIds));
  } catch (error) {
    console.error('rebaseKbPageCitations error:', error);
    throw new Error('Failed to update citations');
  }
}

/** Changes a citation's settings. Returns null when the citation is not on the lesson. */
export async function updateKbPageCitationSettings(
  citationId: string,
  lessonId: string,
  settings: KbPageCitationSettings
): Promise<KbPageCitationRow | null> {
  try {
    const [row] = await db
      .update(schema.kbPageCitation)
      .set(settings)
      .where(and(eq(schema.kbPageCitation.id, citationId), eq(schema.kbPageCitation.lessonId, lessonId)))
      .returning(citationSelect);

    return row ?? null;
  } catch (error) {
    console.error('updateKbPageCitationSettings error:', error);
    throw new Error('Failed to update citation');
  }
}

export async function deleteKbPageCitation(citationId: string, lessonId: string): Promise<boolean> {
  try {
    const rows = await db
      .delete(schema.kbPageCitation)
      .where(and(eq(schema.kbPageCitation.id, citationId), eq(schema.kbPageCitation.lessonId, lessonId)))
      .returning({ id: schema.kbPageCitation.id });

    return rows.length > 0;
  } catch (error) {
    console.error('deleteKbPageCitation error:', error);
    throw new Error('Failed to remove citation');
  }
}

export async function getKbPageCitationForLesson(
  citationId: string,
  lessonId: string
): Promise<KbPageCitationRow | null> {
  try {
    const [row] = await db
      .select(citationSelect)
      .from(schema.kbPageCitation)
      .where(and(eq(schema.kbPageCitation.id, citationId), eq(schema.kbPageCitation.lessonId, lessonId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getKbPageCitationForLesson error:', error);
    throw new Error('Failed to get citation');
  }
}

/** The pages a lesson cites that are not in the trash, in the teacher's order and then oldest first. */
export async function listKbPageCitationsForLesson(lessonId: string): Promise<KbPageLessonCitationRow[]> {
  try {
    return await db
      .select({ ...citationSelect, kbPageTitle: schema.kbPage.title, kbPageIcon: schema.kbPage.icon })
      .from(schema.kbPageCitation)
      .innerJoin(schema.kbPage, eq(schema.kbPageCitation.kbPageId, schema.kbPage.id))
      .where(and(eq(schema.kbPageCitation.lessonId, lessonId), isNull(schema.kbPage.deletedAt)))
      .orderBy(asc(schema.kbPageCitation.sortOrder), asc(schema.kbPageCitation.createdAt));
  } catch (error) {
    console.error('listKbPageCitationsForLesson error:', error);
    throw new Error('Failed to list cited pages');
  }
}

/** Lessons in active courses of the page's organization that cite the page. Callers filter by course access. */
export async function listKbPageCitingLessons(
  organizationId: string,
  kbPageId: string
): Promise<KbPageCitingLessonRow[]> {
  try {
    return await db
      .select({
        ...citationSelect,
        lessonTitle: schema.lesson.title,
        sectionId: schema.lesson.sectionId,
        courseId: schema.course.id,
        courseTitle: schema.course.title
      })
      .from(schema.kbPageCitation)
      .innerJoin(schema.lesson, eq(schema.kbPageCitation.lessonId, schema.lesson.id))
      .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(
        and(
          eq(schema.kbPageCitation.kbPageId, kbPageId),
          eq(schema.group.organizationId, organizationId),
          eq(schema.course.status, 'ACTIVE')
        )
      )
      .orderBy(asc(schema.course.title), asc(schema.lesson.order));
  } catch (error) {
    console.error('listKbPageCitingLessons error:', error);
    throw new Error('Failed to list lessons that cite the page');
  }
}

/** Every citation from an active course to a live workspace page in the organization. */
export async function listKbPageCitationsForOrganization(organizationId: string): Promise<KbPageCitationRow[]> {
  try {
    return await db
      .select(citationSelect)
      .from(schema.kbPageCitation)
      .innerJoin(schema.kbPage, eq(schema.kbPageCitation.kbPageId, schema.kbPage.id))
      .innerJoin(schema.lesson, eq(schema.kbPageCitation.lessonId, schema.lesson.id))
      .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
      .where(
        and(
          eq(schema.kbPageCitation.organizationId, organizationId),
          isNull(schema.kbPage.deletedAt),
          eq(schema.course.status, 'ACTIVE')
        )
      );
  } catch (error) {
    console.error('listKbPageCitationsForOrganization error:', error);
    throw new Error('Failed to list citations');
  }
}

/** Live workspace pages of the organization with the given ids, in the list shape. */
export async function listKbPagesByIds(organizationId: string, kbPageIds: string[]): Promise<KbPageListRow[]> {
  if (kbPageIds.length === 0) return [];

  try {
    return await db
      .select(kbPageListSelect)
      .from(schema.kbPage)
      .innerJoin(schema.profile, eq(schema.kbPage.ownerId, schema.profile.id))
      .leftJoin(schema.course, eq(schema.kbPage.courseId, schema.course.id))
      .leftJoin(schema.lesson, eq(schema.kbPage.lessonId, schema.lesson.id))
      .leftJoin(schema.kbSpace, eq(schema.kbPage.spaceId, schema.kbSpace.id))
      .where(
        and(
          eq(schema.kbPage.organizationId, organizationId),
          inArray(schema.kbPage.id, kbPageIds),
          isNull(schema.kbPage.deletedAt)
        )
      );
  } catch (error) {
    console.error('listKbPagesByIds error:', error);
    throw new Error('Failed to list pages');
  }
}

/**
 * Courses listed on the organization's academy that have a lesson citing the page: active, published, not private,
 * not a template and not limited to learning paths. Most citing lessons first.
 */
export async function listAcademyCoursesCitingKbPage(
  organizationId: string,
  kbPageId: string,
  limit = 1
): Promise<KbPageAcademyCourseRow[]> {
  try {
    const citingLessonCount = sql<number>`count(distinct ${schema.kbPageCitation.lessonId})::int`;
    const lessonCount = sql<number>`(select count(*)::int from ${schema.lesson} as all_lessons where all_lessons.course_id = ${schema.course.id})`;

    const rows = await db
      .select({
        id: schema.course.id,
        title: schema.course.title,
        slug: schema.course.slug,
        lessonCount,
        citingLessonCount
      })
      .from(schema.kbPageCitation)
      .innerJoin(schema.lesson, eq(schema.kbPageCitation.lessonId, schema.lesson.id))
      .innerJoin(schema.course, eq(schema.lesson.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(
        and(
          eq(schema.kbPageCitation.kbPageId, kbPageId),
          eq(schema.group.organizationId, organizationId),
          eq(schema.course.status, 'ACTIVE'),
          eq(schema.course.isPublished, true),
          eq(schema.course.isPrivate, false),
          eq(schema.course.isTemplate, false),
          eq(schema.course.enrollOnlyInLearningPath, false),
          isNotNull(schema.course.slug)
        )
      )
      .groupBy(schema.course.id)
      .orderBy(desc(citingLessonCount), asc(schema.course.title))
      .limit(limit);

    return rows.map((row) => ({ ...row, slug: row.slug ?? '' }));
  } catch (error) {
    console.error('listAcademyCoursesCitingKbPage error:', error);
    throw new Error('Failed to list courses that cite the page');
  }
}
