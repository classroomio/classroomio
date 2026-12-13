import { createHash } from 'node:crypto';

import {
  getLiveMigrationTargets,
  getMigrationLessonBlocks,
  getMigrationSourceMaps,
  hasExerciseSubmissions,
  setImportedCourseSlug,
  upsertMigrationSourceMap
} from '@cio/db/queries/migration';
import type { TMigrationSourceKind, TMigrationSourceMap, TMigrationTargetKind } from '@cio/db/types';
import { ZExerciseCreate } from '@cio/utils/validation/exercise';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { createLessonBlock, updateLessonBlock, updateLessonBlockLocale } from '../block/block';
import { createCourse, updateCourse } from '../course/course';
import { createCourseSection, updateCourseSectionService } from '../course/section';
import { createExercise, replaceExerciseService } from '../exercise/exercise';
import { createLesson, updateLessonService } from '../lesson/lesson';
import { assignCourseTagsByName } from '../tag/assign-by-name';
import { sanitizeHtml, sanitizeOptionalHtml } from '../../utils/sanitize-html';
import type { TJoinTransaction } from '../../utils/join-transaction';

type TPackageCourse = TMigrationConvertedPackage['courses'][number];
type TPackageLesson = TPackageCourse['lessons'][number];
type TPackageBlock = TPackageLesson['blocks'][number];
type TPackageExercise = TPackageCourse['exercises'][number];

export type TMigrationItemCounts = { created: number; updated: number; unchanged: number };

export type TWriteMigrationCourseResult = {
  courseId: string;
  counts: TMigrationItemCounts;
  warnings: string[];
};

type TWriteContext = {
  organizationId: string;
  actorProfileId: string;
  sourceSystem: string;
  runId: string;
  join: TJoinTransaction;
  counts: TMigrationItemCounts;
  warnings: string[];
};

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
}

/** Hash of normalised input, so key order or whitespace around values never makes a re-run count as a change. */
export function hashMigrationContent(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

async function loadMaps(context: TWriteContext, sourceKind: TMigrationSourceKind, sourceIds: string[]) {
  const rows = await getMigrationSourceMaps(
    context.organizationId,
    { sourceSystem: context.sourceSystem, sourceKind, sourceIds },
    context.join.tx
  );

  return new Map<string, TMigrationSourceMap>(rows.map((row) => [row.sourceId, row]));
}

async function record(
  context: TWriteContext,
  item: {
    sourceKind: TMigrationSourceKind;
    sourceId: string;
    targetKind: TMigrationTargetKind;
    targetId: string;
    hash: string;
  }
) {
  await upsertMigrationSourceMap(
    context.organizationId,
    {
      sourceSystem: context.sourceSystem,
      sourceKind: item.sourceKind,
      sourceId: item.sourceId,
      targetKind: item.targetKind,
      targetId: item.targetId,
      contentHash: item.hash,
      runId: context.runId
    },
    context.join.tx
  );
}

/**
 * The map row of an item whose target still exists, or null after noting a deleted target as a warning.
 */
function liveTarget(context: TWriteContext, label: string, mapped: TMigrationSourceMap | undefined, live: Set<string>) {
  if (!mapped) return null;
  if (live.has(mapped.targetId)) return mapped;
  context.warnings.push(`${label} was deleted in ClassroomIO; it was created again`);

  return null;
}

function documentType(name: string) {
  return name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream';
}

function videoType(link: string) {
  const host = new URL(link).hostname.replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'youtu.be' || host.endsWith('.youtube.com')) return 'youtube';
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return 'vimeo';

  return 'generic';
}

/** Media are links only until media copy ships; files inside an archive cannot be shown yet. */
function mediaLink(media: { url?: string; archivePath?: string }) {
  return 'url' in media && media.url ? media.url : null;
}

function toBlockInput(block: TPackageBlock): { type: string; data: Record<string, unknown>; content?: string } | null {
  switch (block.type) {
    case 'note':
      return { type: 'note', data: {}, content: block.html };
    case 'video': {
      const link = block.link ?? (block.media ? mediaLink(block.media) : null);
      return link ? { type: 'video', data: { type: videoType(link), link } } : null;
    }
    case 'document': {
      const link = mediaLink(block.media);
      return link
        ? { type: 'document', data: { type: documentType(block.name), name: block.name, link, key: '' } }
        : null;
    }
    case 'image': {
      const url = mediaLink(block.media);
      return url ? { type: 'image', data: { url, alt: block.alt, fit: block.fit } } : null;
    }
    case 'flashcards':
      return { type: 'flashcards', data: { cards: block.cards } };
  }
}

async function writeCourseRow(context: TWriteContext, course: TPackageCourse): Promise<string> {
  const { tx } = context.join;
  const { sections: _s, lessons: _l, exercises: _e, ...fields } = course;
  const hash = hashMigrationContent(fields);
  const mapped = (await loadMaps(context, 'course', [course.sourceId])).get(course.sourceId);
  const live = mapped
    ? await getLiveMigrationTargets(context.organizationId, { targetKind: 'course', targetIds: [mapped.targetId] }, tx)
    : new Set<string>();
  const existing = liveTarget(context, `Course "${course.title}"`, mapped, live);
  const bannerImage = course.bannerImage ? (mediaLink(course.bannerImage) ?? undefined) : undefined;
  const details = {
    ...(course.overview !== undefined ? { overview: sanitizeOptionalHtml(course.overview) ?? '' } : {}),
    ...(course.isPrivate !== undefined ? { isPrivate: course.isPrivate } : {})
  };

  let courseId: string;
  if (existing) {
    courseId = existing.targetId;
    if (existing.contentHash === hash) {
      context.counts.unchanged += 1;
    } else {
      await updateCourse(
        courseId,
        {
          title: course.title,
          description: sanitizeHtml(course.description),
          ...details,
          ...(bannerImage ? { bannerImage, logo: bannerImage } : {})
        },
        tx
      );
      context.counts.updated += 1;
    }
  } else {
    const created = await createCourse(
      context.actorProfileId,
      {
        title: course.title,
        description: course.description,
        organizationId: context.organizationId,
        type: 'SELF_PACED',
        bannerImage
      },
      'import',
      context.join
    );
    courseId = created.course.id;
    if (Object.keys(details).length > 0) await updateCourse(courseId, details, tx);
    if (course.slug) {
      const slug = await setImportedCourseSlug(courseId, course.slug, tx);
      if (slug !== course.slug) context.warnings.push(`Slug "${course.slug}" was taken; the course uses "${slug}"`);
    }
    context.counts.created += 1;
  }

  if (course.tags?.length) {
    await assignCourseTagsByName(
      context.organizationId,
      courseId,
      { tagNames: course.tags, mode: 'merge' },
      context.join
    );
  }
  await record(context, {
    sourceKind: 'course',
    sourceId: course.sourceId,
    targetKind: 'course',
    targetId: courseId,
    hash
  });

  return courseId;
}

async function writeSections(context: TWriteContext, courseId: string, course: TPackageCourse) {
  const { tx } = context.join;
  const maps = await loadMaps(
    context,
    'section',
    course.sections.map((section) => section.sourceId)
  );
  const live = await getLiveMigrationTargets(
    context.organizationId,
    { targetKind: 'course_section', targetIds: [...maps.values()].map((row) => row.targetId), courseId },
    tx
  );
  const ids = new Map<string, string>();

  for (const section of [...course.sections].sort((a, b) => a.order - b.order)) {
    const hash = hashMigrationContent(section);
    const existing = liveTarget(context, `Section "${section.title}"`, maps.get(section.sourceId), live);
    let sectionId: string;
    if (existing) {
      sectionId = existing.targetId;
      if (existing.contentHash === hash) {
        context.counts.unchanged += 1;
      } else {
        await updateCourseSectionService(sectionId, { title: section.title }, context.join);
        context.counts.updated += 1;
      }
    } else {
      const created = await createCourseSection(
        courseId,
        { title: section.title, courseId, order: section.order },
        'import',
        context.join
      );
      sectionId = created.id;
      context.counts.created += 1;
    }
    ids.set(section.sourceId, sectionId);
    await record(context, {
      sourceKind: 'section',
      sourceId: section.sourceId,
      targetKind: 'course_section',
      targetId: sectionId,
      hash
    });
  }

  return ids;
}

async function writeBlocks(context: TWriteContext, lesson: TPackageLesson, lessonId: string) {
  const keys = lesson.blocks.map((block, index) => block.sourceId ?? `${lesson.sourceId}#${index}`);
  const maps = await loadMaps(context, 'block', keys);
  const live = await getMigrationLessonBlocks(
    context.organizationId,
    lessonId,
    [...maps.values()].map((row) => row.targetId),
    context.join.tx
  );
  const actor = { actorProfileId: context.actorProfileId, source: 'api' as const, join: context.join };

  for (const [index, block] of lesson.blocks.entries()) {
    const key = keys[index]!;
    const input = toBlockInput(block);
    if (!input) {
      context.warnings.push(
        `Lesson "${lesson.title}": a ${block.type} file inside the archive was skipped (not supported yet)`
      );
      continue;
    }

    const hash = hashMigrationContent(block);
    const mapped = maps.get(key);
    const current = mapped ? live.get(mapped.targetId) : undefined;
    let blockId: string;
    if (mapped && current?.type === input.type) {
      blockId = mapped.targetId;
      if (mapped.contentHash === hash) {
        context.counts.unchanged += 1;
      } else if (input.type === 'note') {
        await updateLessonBlockLocale(
          lessonId,
          blockId,
          'en',
          { content: input.content ?? '', expectedVersion: current.version },
          actor
        );
        context.counts.updated += 1;
      } else {
        await updateLessonBlock(lessonId, blockId, { data: input.data, expectedVersion: current.version }, actor);
        context.counts.updated += 1;
      }
    } else {
      if (mapped) context.warnings.push(`Lesson "${lesson.title}": a changed or deleted block was added again`);
      const created = await createLessonBlock(lessonId, input as Parameters<typeof createLessonBlock>[1], actor);
      blockId = created.id;
      context.counts.created += 1;
    }
    await record(context, { sourceKind: 'block', sourceId: key, targetKind: 'block', targetId: blockId, hash });
  }
}

async function writeLessons(
  context: TWriteContext,
  courseId: string,
  course: TPackageCourse,
  sectionIds: Map<string, string>
) {
  const maps = await loadMaps(
    context,
    'lesson',
    course.lessons.map((lesson) => lesson.sourceId)
  );
  const live = await getLiveMigrationTargets(
    context.organizationId,
    { targetKind: 'lesson', targetIds: [...maps.values()].map((row) => row.targetId), courseId },
    context.join.tx
  );
  const ids = new Map<string, string>();

  for (const lesson of course.lessons) {
    const { blocks: _blocks, ...fields } = lesson;
    const hash = hashMigrationContent(fields);
    const existing = liveTarget(context, `Lesson "${lesson.title}"`, maps.get(lesson.sourceId), live);
    let lessonId: string;
    if (existing) {
      lessonId = existing.targetId;
      if (existing.contentHash === hash) {
        context.counts.unchanged += 1;
      } else {
        await updateLessonService(lessonId, { title: lesson.title }, { join: context.join });
        context.counts.updated += 1;
      }
    } else {
      const created = await createLesson(
        courseId,
        {
          title: lesson.title,
          courseId,
          order: lesson.order,
          ...(lesson.sectionSourceId ? { sectionId: sectionIds.get(lesson.sectionSourceId) } : {})
        },
        { createdVia: 'import', actorProfileId: context.actorProfileId, source: 'api', join: context.join }
      );
      lessonId = created.id;
      context.counts.created += 1;
    }
    ids.set(lesson.sourceId, lessonId);
    await record(context, {
      sourceKind: 'lesson',
      sourceId: lesson.sourceId,
      targetKind: 'lesson',
      targetId: lessonId,
      hash
    });
    await writeBlocks(context, lesson, lessonId);
  }

  return ids;
}

function toExerciseInput(
  exercise: TPackageExercise,
  courseId: string,
  sectionIds: Map<string, string>,
  lessonIds: Map<string, string>
) {
  return ZExerciseCreate.safeParse({
    title: exercise.title,
    description: exercise.description,
    courseId,
    order: exercise.order,
    ...(exercise.lessonSourceId ? { lessonId: lessonIds.get(exercise.lessonSourceId) } : {}),
    ...(exercise.sectionSourceId ? { sectionId: sectionIds.get(exercise.sectionSourceId) } : {}),
    questions: exercise.questions.map(({ sourceId: _sourceId, ...question }) => question)
  });
}

async function writeExercises(
  context: TWriteContext,
  courseId: string,
  course: TPackageCourse,
  sectionIds: Map<string, string>,
  lessonIds: Map<string, string>
) {
  const { tx } = context.join;
  const maps = await loadMaps(
    context,
    'exercise',
    course.exercises.map((exercise) => exercise.sourceId)
  );
  const live = await getLiveMigrationTargets(
    context.organizationId,
    { targetKind: 'exercise', targetIds: [...maps.values()].map((row) => row.targetId), courseId },
    tx
  );

  for (const exercise of course.exercises) {
    const hash = hashMigrationContent(exercise);
    const parsed = toExerciseInput(exercise, courseId, sectionIds, lessonIds);
    if (!parsed.success) {
      context.warnings.push(
        `Exercise "${exercise.title}" was skipped: ${parsed.error.issues[0]?.message ?? 'invalid'}`
      );
      continue;
    }

    const existing = liveTarget(context, `Exercise "${exercise.title}"`, maps.get(exercise.sourceId), live);
    let saved: { id: string; questions?: Array<{ id?: number | null }> };
    if (existing && existing.contentHash === hash) {
      context.counts.unchanged += 1;
      continue;
    }
    if (existing) {
      if (await hasExerciseSubmissions(existing.targetId, tx)) {
        context.warnings.push(`Exercise "${exercise.title}" has submissions, so its changes were not applied`);
        continue;
      }
      const { title, description, questions } = parsed.data;
      saved = await replaceExerciseService(existing.targetId, { title, description, questions }, context.join);
      context.counts.updated += 1;
    } else {
      saved = await createExercise(parsed.data, 'import', context.join);
      context.counts.created += 1;
    }

    await record(context, {
      sourceKind: 'exercise',
      sourceId: exercise.sourceId,
      targetKind: 'exercise',
      targetId: saved.id,
      hash
    });
    for (const [index, question] of exercise.questions.entries()) {
      const questionId = saved.questions?.[index]?.id;
      if (questionId == null) continue;
      await record(context, {
        sourceKind: 'question',
        sourceId: question.sourceId,
        targetKind: 'question',
        targetId: String(questionId),
        hash: hashMigrationContent(question)
      });
    }
  }
}

/**
 * Writes one course of a package inside the caller's transaction, with its source-map rows. A mapped item whose
 * content hash is unchanged is left alone; nothing is ever deleted. The course stays unpublished.
 */
export async function writeMigrationCourse(input: {
  organizationId: string;
  actorProfileId: string;
  sourceSystem: string;
  runId: string;
  course: TPackageCourse;
  join: TJoinTransaction;
}): Promise<TWriteMigrationCourseResult> {
  const context: TWriteContext = { ...input, counts: { created: 0, updated: 0, unchanged: 0 }, warnings: [] };

  const courseId = await writeCourseRow(context, input.course);
  const sectionIds = await writeSections(context, courseId, input.course);
  const lessonIds = await writeLessons(context, courseId, input.course, sectionIds);
  await writeExercises(context, courseId, input.course, sectionIds, lessonIds);

  return { courseId, counts: context.counts, warnings: context.warnings };
}
