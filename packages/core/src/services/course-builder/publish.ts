import type { LearningPackage } from '@cio/course-builder';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import type { TCreatedVia } from '@cio/utils/constants/created-via';
import type { TCourseImportDraftPayloadWithBlocks } from '@cio/utils/validation';
import { and, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';

import { loadBlocksForLessons } from '../block/block-view';
import { discardHtmlPage } from '../block/html-page';
import { reorderCourseContent } from '../course/content';
import { createCourse, deleteCourse } from '../course/course';
import {
  createCourseImportDraftService,
  publishCourseImportDraftToExistingCourseService
} from '../course-import/course-import';
import { listExercises } from '../exercise/exercise';
import { listLessons } from '../lesson/lesson';
import { toCourseImportDraft } from './export';
import type { TPageThemeStyle } from './html-pages';

export interface PublishPackageCourseInput {
  organizationId: string;
  profileId: string;
  pkg: LearningPackage;
  courseKey: string;
  /** Makes the draft idempotent: publishing the same course again reuses its draft. */
  idempotencyKey: string;
  /** The channel the course records as `created_via`. */
  createdVia: TCreatedVia;
  /** A course an earlier attempt already created; its content is replaced instead of creating another course. */
  existingCourseId?: string | null;
  /**
   * Called once the course exists, before it is filled, so a retry can pass it back as `existingCourseId`. When it
   * throws, the new course is deleted.
   */
  onCourseCreated?: (courseId: string) => Promise<void>;
  /** The look its pages are compiled with; the default theme when absent. */
  theme?: TPageThemeStyle;
}

export interface PublishedPackageCourse {
  courseId: string;
  courseImportDraftId: string;
  sections: number;
  lessons: number;
  exercises: number;
  warnings: unknown[];
}

/**
 * The import numbers a section's exercises apart from its lessons, while the outline sorts both together, so each
 * section check would show after the section's first lesson. Puts every section's exercises after its lessons.
 */
async function moveChecksAfterLessons(courseId: string): Promise<void> {
  const [lessons, exercises] = await Promise.all([listLessons(courseId), listExercises(courseId)]);
  const byOrder = (left: { order: unknown }, right: { order: unknown }) => Number(left.order) - Number(right.order);
  const sectionIds = [...new Set(lessons.map((lesson) => lesson.sectionId).filter((id): id is string => !!id))];
  const items = sectionIds.flatMap((sectionId) => {
    const sectionLessons = lessons.filter((lesson) => lesson.sectionId === sectionId).sort(byOrder);
    const sectionExercises = exercises.filter((exercise) => exercise.sectionId === sectionId).sort(byOrder);

    return [
      ...sectionLessons.map((lesson, index) => ({
        id: lesson.id,
        type: 'LESSON' as const,
        sectionId,
        order: index + 1
      })),
      ...sectionExercises.map((exercise, index) => ({
        id: exercise.id,
        type: 'EXERCISE' as const,
        sectionId,
        order: sectionLessons.length + index + 1
      }))
    ];
  });
  if (items.length) await reorderCourseContent(courseId, { items });
}

/** The HTML page assets a course's lessons show; in a course the builder created, its practice pages. */
async function courseHtmlPages(courseId: string): Promise<string[]> {
  const lessons = await listLessons(courseId);
  const blocks = await loadBlocksForLessons(lessons.map((lesson) => lesson.id));

  return [...blocks.values()]
    .flat()
    .flatMap((block) => (block.type === 'html' && typeof block.data.assetId === 'string' ? [block.data.assetId] : []));
}

/**
 * The assets a block placed in a lesson, or an attachment to a lesson or another target, still uses. A lesson can attach
 * any block of its organisation, so a course's page may show in other courses too. Lessons of `exceptCourseId` do not
 * count.
 */
async function assetsInUse(assetIds: string[], exceptCourseId?: string): Promise<Set<string>> {
  const blockAssetId = sql<string>`${schema.block.data} ->> 'assetId'`;
  const outsideCourse = exceptCourseId ? sql`${schema.lesson.courseId} is distinct from ${exceptCourseId}` : undefined;
  const [placed, attached] = await Promise.all([
    db
      .selectDistinct({ assetId: blockAssetId })
      .from(schema.block)
      .innerJoin(schema.blockPlacement, eq(schema.blockPlacement.blockId, schema.block.id))
      .innerJoin(schema.lesson, eq(schema.lesson.id, schema.blockPlacement.lessonId))
      .where(and(inArray(blockAssetId, assetIds), outsideCourse)),
    db
      .selectDistinct({ assetId: schema.assetUsage.assetId })
      .from(schema.assetUsage)
      .leftJoin(schema.lesson, sql`${schema.lesson.id}::text = ${schema.assetUsage.targetId}`)
      .where(
        and(
          inArray(schema.assetUsage.assetId, assetIds),
          or(ne(schema.assetUsage.targetType, 'lesson'), and(isNotNull(schema.lesson.id), outsideCourse))
        )
      )
  ]);

  return new Set([...placed, ...attached].map((row) => row.assetId));
}

/**
 * Deletes the HTML page assets nothing uses any more, logging any that cannot be deleted rather than failing the
 * caller. Pages the lessons of `givenUpCourseId` use are deleted unless something outside that course uses them too.
 */
async function discardHtmlPages(organizationId: string, assetIds: string[], givenUpCourseId?: string): Promise<void> {
  const unique = [...new Set(assetIds)];
  if (!unique.length) return;
  const inUse = await assetsInUse(unique, givenUpCourseId).catch((error) => {
    console.error('course-builder.html_page_discard_failed', { assetIds: unique, error: String(error) });
    return new Set(unique);
  });
  await Promise.all(
    unique
      .filter((assetId) => !inUse.has(assetId))
      .map((assetId) =>
        discardHtmlPage(assetId, organizationId).catch((error) =>
          console.error('course-builder.html_page_discard_failed', { assetId, error: String(error) })
        )
      )
  );
}

/**
 * Deletes a course a build created and gave up on, with the practice pages stored for it that no other course uses.
 */
export async function discardBuiltCourse(organizationId: string, courseId: string): Promise<void> {
  await discardHtmlPages(organizationId, await courseHtmlPages(courseId), courseId);
  await deleteCourse(courseId);
}

export interface PublishImportDraftInput {
  organizationId: string;
  profileId: string;
  draft: TCourseImportDraftPayloadWithBlocks;
  sourceArtifacts: Array<{ type: 'website'; label: string }>;
  idempotencyKey: string;
  createdVia: TCreatedVia;
  existingCourseId?: string | null;
  onCourseCreated?: (courseId: string) => Promise<void>;
}

/**
 * Saves a course import draft (`sourceType: 'website'`), creates the course unless `existingCourseId` is given, and
 * fills it from the draft. An existing course's content is replaced by the draft's, so a retry after a partial import
 * leaves no duplicates, and the HTML pages it showed that no lesson still shows are deleted with it. When filling
 * fails, a new course's pages are deleted, since the caller deletes that course; an existing course keeps every page
 * a lesson of its still shows, old or new, because the replace is not one transaction and a retry replaces them. The
 * course stays unpublished.
 */
export async function publishImportDraft(input: PublishImportDraftInput) {
  const saved = await createCourseImportDraftService(input.organizationId, input.profileId, {
    sourceType: 'website',
    idempotencyKey: input.idempotencyKey,
    draft: input.draft,
    sourceArtifacts: input.sourceArtifacts
  });

  let courseId = input.existingCourseId ?? null;
  if (!courseId) {
    const { course } = await createCourse(
      input.profileId,
      {
        title: input.draft.course.title,
        description: input.draft.course.description,
        type: 'SELF_PACED',
        organizationId: input.organizationId
      },
      input.createdVia
    );
    courseId = course.id;
    try {
      await input.onCourseCreated?.(courseId);
    } catch (error) {
      await deleteCourse(courseId);
      throw error;
    }
  }

  const previousPages = input.existingCourseId ? await courseHtmlPages(courseId) : [];
  try {
    await publishCourseImportDraftToExistingCourseService(input.organizationId, saved.id, {
      courseId,
      syncMode: input.existingCourseId ? 'replace' : 'merge'
    });
  } catch (error) {
    const pages = await courseHtmlPages(courseId).catch(() => []);
    await discardHtmlPages(
      input.organizationId,
      pages.filter((assetId) => !previousPages.includes(assetId)),
      input.existingCourseId ? undefined : courseId
    );
    await discardHtmlPages(input.organizationId, previousPages);
    throw error;
  }
  await discardHtmlPages(input.organizationId, previousPages);

  return { courseId, courseImportDraftId: saved.id };
}

/**
 * Creates one course of a learning package in an organisation, unpublished: saves its course import draft, creates the
 * course, fills it from the draft, then moves each section check after its section's lessons.
 */
export async function publishPackageCourse(input: PublishPackageCourseInput): Promise<PublishedPackageCourse> {
  const draft = toCourseImportDraft(input.pkg, input.courseKey, input.theme);
  const sourceArtifacts = input.pkg.report.sources.map((source) => ({ type: 'website' as const, label: source.url }));
  const { courseId, courseImportDraftId } = await publishImportDraft({
    organizationId: input.organizationId,
    profileId: input.profileId,
    draft,
    sourceArtifacts,
    idempotencyKey: input.idempotencyKey,
    createdVia: input.createdVia,
    existingCourseId: input.existingCourseId,
    onCourseCreated: input.onCourseCreated
  });
  await moveChecksAfterLessons(courseId);

  return {
    courseId,
    courseImportDraftId,
    sections: draft.sections.length,
    lessons: draft.lessons.length,
    exercises: draft.exercises?.length ?? 0,
    warnings: draft.warnings
  };
}
