import { createHash } from 'node:crypto';

import {
  getLiveMigrationTargets,
  getMigrationCourseOutline,
  getMigrationLessonBlockOrder,
  getMigrationLessonBlocks,
  getMigrationSourceMaps,
  hasExerciseSubmissions,
  setImportedCourseSlug,
  upsertMigrationSourceMap
} from '@cio/db/queries/migration';
import type { TMigrationSourceKind, TMigrationSourceMap, TMigrationTargetKind } from '@cio/db/types';
import { PREMIUM_QUESTION_TYPE_KEYS, QUESTION_TYPE_ID_TO_KEY } from '@cio/question-types';
import { ZExerciseCreate } from '@cio/utils/validation/exercise';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { createLessonBlock, updateLessonBlock, updateLessonBlockLocale } from '../block/block';
import { toDocumentBlockData } from '../block/document-block';
import { getCourseById, getCourseByIdForUpdate } from '@cio/db/queries/course';
import { updateExercise } from '@cio/db/queries/exercise';
import { createCourse, updateCourse } from '../course/course';
import { getAppendOrder } from '../course/root-order';
import { createCourseSection, updateCourseSectionService } from '../course/section';
import { createExercise, replaceExerciseService } from '../exercise/exercise';
import { assertNoPremiumQuestionTypes } from '../exercise/premium-guard';
import { createLesson, updateLessonService } from '../lesson/lesson';
import { assignCourseTagsByName } from '../tag/assign-by-name';
import { sanitizeHtml, sanitizeOptionalHtml } from '../../utils/sanitize-html';
import type { TJoinTransaction } from '../../utils/join-transaction';
import { migrationMediaKey, migrationVideoType, type TMigrationCourseMedia } from './media';

export type TPackageCourse = TMigrationConvertedPackage['courses'][number];
type TPackageLesson = TPackageCourse['lessons'][number];
type TPackageBlock = TPackageLesson['blocks'][number];
type TPackageExercise = TPackageCourse['exercises'][number];

export type TMigrationItemCounts = { created: number; updated: number; unchanged: number };

/** Content that should have imported but could not; it makes the run PARTIAL. */
export type TMigrationFailedItem = {
  kind: 'exercise' | 'question' | 'block';
  sourceId: string;
  title: string;
  reason: string;
};

export type TWriteMigrationCourseResult = {
  courseId: string;
  counts: TMigrationItemCounts;
  warnings: string[];
  failedItems: TMigrationFailedItem[];
};

type TWriteContext = {
  organizationId: string;
  actorProfileId: string;
  sourceSystem: string;
  runId: string;
  isPaidPlan: boolean;
  join: TJoinTransaction;
  counts: TMigrationItemCounts;
  warnings: string[];
  failedItems: TMigrationFailedItem[];
  /** Course, sections and lessons created in this run: their new children keep the source order. */
  createdParents: Set<string>;
  /** Block ids per lesson id, in source order. */
  blockIds: Map<string, string[]>;
  /** Remote media copied before the transaction, by migrationMediaKey. */
  media: TMigrationCourseMedia;
};

const PLACEHOLDER_ID = '00000000-0000-4000-8000-000000000000';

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

/** Content hashes the run stores and the dry run compares, so both agree on what changed. */
export const migrationHash = {
  course: ({ sections: _s, lessons: _l, exercises: _e, slug: _slug, ...fields }: TPackageCourse) =>
    hashMigrationContent(fields),
  section: (section: TPackageCourse['sections'][number]) => hashMigrationContent(section),
  lesson: ({ blocks: _blocks, released: _released, ...fields }: TPackageLesson) => hashMigrationContent(fields),
  block: (block: TPackageBlock) => hashMigrationContent(block),
  exercise: ({ released: _released, ...fields }: TPackageExercise) => hashMigrationContent(fields)
};

/** A block is matched by its sourceId; one without falls back to its position in the lesson. */
export function migrationBlockKey(lesson: TPackageLesson, block: TPackageBlock, index: number) {
  return block.sourceId ?? `${lesson.sourceId}#${index}`;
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

/** A file from the upload has no link to fall back to. */
function mediaLink(media: { url?: string; archivePath?: string }) {
  return 'url' in media && media.url ? media.url : null;
}

function resolvedMedia(
  media: TMigrationCourseMedia | undefined,
  ref: { url?: string; archivePath?: string; kind: string; sha256?: string } | undefined
) {
  const key = ref ? migrationMediaKey(ref) : null;

  return key ? media?.get(key) : undefined;
}

/** A remote file that should have been copied but stays a link; its hash differs so a later run retries it. */
function isLinkFallback(
  media: TMigrationCourseMedia,
  ref: { url?: string; archivePath?: string; kind: string; sha256?: string } | undefined
) {
  if (!ref?.url || resolvedMedia(media, ref)) return false;

  return !(ref.kind === 'video' && migrationVideoType(ref.url) !== 'generic');
}

export function toBlockInput(
  block: TPackageBlock,
  media?: TMigrationCourseMedia
): { type: string; data: Record<string, unknown>; content?: string } | null {
  switch (block.type) {
    case 'note':
      return { type: 'note', data: {}, content: block.html };
    case 'video': {
      const copied = resolvedMedia(media, block.media);
      if (copied && copied.kind !== 'image') {
        return {
          type: 'video',
          data: { type: 'upload', link: '', key: copied.asset.storageKey ?? '', assetId: copied.asset.id }
        };
      }
      const link = block.link ?? (block.media ? mediaLink(block.media) : null);
      return link ? { type: 'video', data: { type: migrationVideoType(link), link } } : null;
    }
    case 'document': {
      const copied = resolvedMedia(media, block.media);
      if (copied && copied.kind !== 'image') {
        return { type: 'document', data: { ...toDocumentBlockData(copied.asset, block.name), name: block.name } };
      }
      const link = mediaLink(block.media);
      return link
        ? { type: 'document', data: { type: documentType(block.name), name: block.name, link, key: '' } }
        : null;
    }
    case 'image': {
      const copied = resolvedMedia(media, block.media);
      const url = copied?.kind === 'image' ? copied.url : mediaLink(block.media);
      return url ? { type: 'image', data: { url, alt: block.alt, fit: block.fit } } : null;
    }
    case 'flashcards':
      return { type: 'flashcards', data: { cards: block.cards } };
  }
}

async function writeCourseRow(context: TWriteContext, course: TPackageCourse): Promise<string> {
  const { tx } = context.join;
  const bannerFallback = isLinkFallback(context.media, course.bannerImage);
  const hash = bannerFallback
    ? hashMigrationContent({ course: migrationHash.course(course), linkFallback: true })
    : migrationHash.course(course);
  const mapped = (await loadMaps(context, 'course', [course.sourceId])).get(course.sourceId);
  const live = mapped
    ? await getLiveMigrationTargets(context.organizationId, { targetKind: 'course', targetIds: [mapped.targetId] }, tx)
    : new Set<string>();
  const existing = liveTarget(context, `Course "${course.title}"`, mapped, live);
  const copiedBanner = resolvedMedia(context.media, course.bannerImage);
  const bannerImage =
    copiedBanner?.kind === 'image'
      ? copiedBanner.url
      : course.bannerImage
        ? (mediaLink(course.bannerImage) ?? undefined)
        : undefined;
  const details = {
    ...(course.overview !== undefined ? { overview: sanitizeOptionalHtml(course.overview) ?? '' } : {}),
    ...(course.isPrivate !== undefined ? { isPrivate: course.isPrivate } : {})
  };

  let courseId: string;
  if (existing) {
    courseId = existing.targetId;
    if (course.slug) {
      const [row] = await getCourseById(courseId, tx);
      if (row && row.slug !== course.slug) {
        context.warnings.push(`Slug "${course.slug}" was not applied; re-runs keep the course at "${row.slug}"`);
      }
    }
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
    context.createdParents.add(courseId);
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
    const hash = migrationHash.section(section);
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
      const order = context.createdParents.has(courseId)
        ? section.order
        : await getAppendOrder(courseId, { kind: 'section' }, tx);
      const created = await createCourseSection(
        courseId,
        { title: section.title, courseId, order },
        'import',
        context.join
      );
      sectionId = created.id;
      context.createdParents.add(sectionId);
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
  const keys = lesson.blocks.map((block, index) => migrationBlockKey(lesson, block, index));
  const maps = await loadMaps(context, 'block', keys);
  const live = await getMigrationLessonBlocks(
    context.organizationId,
    lessonId,
    [...maps.values()].map((row) => row.targetId),
    context.join.tx
  );
  const actor = { actorProfileId: context.actorProfileId, source: 'api' as const, join: context.join };
  const order: string[] = [];
  context.blockIds.set(lessonId, order);

  for (const [index, block] of lesson.blocks.entries()) {
    const key = keys[index]!;
    const input = toBlockInput(block, context.media);
    if (!input) {
      context.failedItems.push({
        kind: 'block',
        sourceId: key,
        title: lesson.title,
        reason: `${block.type === 'image' ? 'An' : 'A'} ${block.type} file from the upload could not be copied`
      });
      continue;
    }

    const ref = 'media' in block ? block.media : undefined;
    const hash = isLinkFallback(context.media, ref)
      ? hashMigrationContent({ block: migrationHash.block(block), linkFallback: true })
      : migrationHash.block(block);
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
    order.push(blockId);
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
    const hash = migrationHash.lesson(lesson);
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
      const sectionId = lesson.sectionSourceId ? sectionIds.get(lesson.sectionSourceId) : undefined;
      const order = context.createdParents.has(sectionId ?? courseId)
        ? lesson.order
        : await getAppendOrder(courseId, { kind: 'item', sectionId }, context.join.tx);
      const created = await createLesson(
        courseId,
        {
          title: lesson.title,
          courseId,
          order,
          ...(sectionId ? { sectionId } : {}),
          ...(lesson.released === false ? { isUnlocked: false } : {})
        },
        { createdVia: 'import', actorProfileId: context.actorProfileId, source: 'api', join: context.join }
      );
      lessonId = created.id;
      context.createdParents.add(lessonId);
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
  placement: { sectionId?: string; lessonId?: string }
) {
  return ZExerciseCreate.safeParse({
    title: exercise.title,
    description: exercise.description,
    courseId,
    order: exercise.order,
    ...(exercise.lessonSourceId ? { lessonId: placement.lessonId } : {}),
    ...(exercise.sectionSourceId ? { sectionId: placement.sectionId } : {}),
    questions: exercise.questions.map(({ sourceId: _sourceId, ...question }) => question)
  });
}

/**
 * Why this exercise cannot be imported, or null when it can. The dry run uses it too, so the plan lists the same
 * failures the run will report.
 */
export function checkMigrationExercise(exercise: TPackageExercise, isPaidPlan: boolean): string | null {
  const parsed = toExerciseInput(exercise, PLACEHOLDER_ID, { sectionId: PLACEHOLDER_ID, lessonId: PLACEHOLDER_ID });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? 'The exercise is not valid';

  try {
    assertNoPremiumQuestionTypes(
      exercise.questions.map((question) => question.questionTypeId),
      isPaidPlan
    );
  } catch (error) {
    return error instanceof Error ? error.message : 'The exercise uses question types this plan does not allow';
  }

  return null;
}

/**
 * On a plan without premium question types an exercise comes in without them: each dropped question is a failed
 * item, and a warning says the exercise's scoring may differ. The dry run and the run use it alike.
 */
export function withAllowedQuestions(exercise: TPackageExercise, isPaidPlan: boolean) {
  const premium = (question: TPackageExercise['questions'][number]) => {
    const key = question.questionTypeId == null ? undefined : QUESTION_TYPE_ID_TO_KEY[question.questionTypeId];
    return Boolean(key && PREMIUM_QUESTION_TYPE_KEYS.has(key));
  };
  const blocked = isPaidPlan ? [] : exercise.questions.filter(premium);
  if (blocked.length === 0) return { exercise, failedItems: [] as TMigrationFailedItem[], warning: null };

  let reason = 'This plan does not allow this question type';
  try {
    assertNoPremiumQuestionTypes(
      blocked.map((question) => question.questionTypeId),
      false
    );
  } catch (error) {
    if (error instanceof Error) reason = error.message;
  }

  return {
    exercise: { ...exercise, questions: exercise.questions.filter((question) => !premium(question)) },
    failedItems: blocked.map((question) => ({
      kind: 'question' as const,
      sourceId: question.sourceId,
      title: question.question.slice(0, 120),
      reason
    })),
    warning: `Exercise "${exercise.title}" came in without ${blocked.length} question(s) this plan does not allow, so its scoring may differ from the source`
  };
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
  const ids = new Map<string, string>();
  let courseIsLive: boolean | undefined;

  for (const sourceExercise of course.exercises) {
    const allowed = withAllowedQuestions(sourceExercise, context.isPaidPlan);
    const exercise = allowed.exercise;
    context.failedItems.push(...allowed.failedItems);
    if (allowed.warning) context.warnings.push(allowed.warning);
    const hash = migrationHash.exercise(exercise);
    const existing = liveTarget(context, `Exercise "${exercise.title}"`, maps.get(exercise.sourceId), live);
    if (existing) ids.set(exercise.sourceId, existing.targetId);
    if (existing && existing.contentHash === hash) {
      context.counts.unchanged += 1;
      continue;
    }

    const problem = checkMigrationExercise(exercise, context.isPaidPlan);
    if (problem) {
      context.failedItems.push({
        kind: 'exercise',
        sourceId: exercise.sourceId,
        title: exercise.title,
        reason: problem
      });
      continue;
    }

    const placement = {
      sectionId: exercise.sectionSourceId ? sectionIds.get(exercise.sectionSourceId) : undefined,
      lessonId: exercise.lessonSourceId ? lessonIds.get(exercise.lessonSourceId) : undefined
    };
    const parsed = toExerciseInput(exercise, courseId, placement);
    if (!parsed.success) {
      context.failedItems.push({
        kind: 'exercise',
        sourceId: exercise.sourceId,
        title: exercise.title,
        reason: parsed.error.issues[0]?.message ?? 'The exercise is not valid'
      });
      continue;
    }

    let saved: { id: string; questions?: Array<{ id?: number | null }> };
    if (existing) {
      courseIsLive ??= Boolean((await getCourseByIdForUpdate(courseId, tx))[0]?.isPublished);
      if (courseIsLive) {
        context.warnings.push(`Exercise "${exercise.title}" not updated because the course is live; edit it by hand`);
        continue;
      }
      if (await hasExerciseSubmissions(existing.targetId, tx)) {
        context.warnings.push(`Exercise "${exercise.title}" has submissions, so its changes were not applied`);
        continue;
      }
      const { title, description, questions } = parsed.data;
      saved = await replaceExerciseService(existing.targetId, { title, description, questions }, context.join);
      context.counts.updated += 1;
    } else {
      const parentId = placement.lessonId ?? placement.sectionId ?? courseId;
      const order = context.createdParents.has(parentId)
        ? parsed.data.order
        : await getAppendOrder(courseId, { kind: 'item', ...placement }, tx);
      saved = await createExercise({ ...parsed.data, order }, 'import', context.join);
      if (exercise.released === false) await updateExercise(saved.id, { isUnlocked: false }, tx);
      ids.set(exercise.sourceId, saved.id);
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

  return ids;
}

/** Whether these ids, listed in source order, appear in a different order in ClassroomIO. */
function outOfOrder(idsInSourceOrder: Array<string | undefined>, position: Map<string, number>) {
  const positions = idsInSourceOrder.flatMap((id) => (id && position.has(id) ? [position.get(id)!] : []));

  return positions.some((value, index) => index > 0 && value < positions[index - 1]!);
}

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);

  return groups;
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

/**
 * Re-runs update content but never move it, so after writing, warn wherever ClassroomIO's order or placement
 * differs from the source.
 */
async function warnAboutOrder(
  context: TWriteContext,
  courseId: string,
  course: TPackageCourse,
  ids: { sections: Map<string, string>; lessons: Map<string, string>; exercises: Map<string, string> }
) {
  const outline = await getMigrationCourseOutline(context.organizationId, courseId, context.join.tx);
  const orderOf = (rows: Array<{ id: string; order: number | null }>) =>
    new Map(rows.map((row) => [row.id, row.order ?? 0]));
  const note = (what: string) =>
    context.warnings.push(`${what} are in a different order than in the source; re-runs never change order`);
  const sectionTitle = new Map(course.sections.map((section) => [section.sourceId, section.title]));
  const lessonTitle = new Map(course.lessons.map((lesson) => [lesson.sourceId, lesson.title]));

  const rootOrder = orderOf([
    ...outline.sections,
    ...outline.lessons.filter((row) => !row.sectionId),
    ...outline.exercises.filter((row) => !row.sectionId && !row.lessonId)
  ]);
  const rootIds = [
    ...course.sections.map((section) => ({ order: section.order, id: ids.sections.get(section.sourceId) })),
    ...course.lessons
      .filter((lesson) => !lesson.sectionSourceId)
      .map((lesson) => ({ order: lesson.order, id: ids.lessons.get(lesson.sourceId) })),
    ...course.exercises
      .filter((exercise) => !exercise.sectionSourceId && !exercise.lessonSourceId)
      .map((exercise) => ({ order: exercise.order, id: ids.exercises.get(exercise.sourceId) }))
  ]
    .sort(byOrder)
    .map((entry) => entry.id);
  if (outOfOrder(rootIds, rootOrder)) note(`Top-level items of "${course.title}"`);

  const lessonRows = new Map(outline.lessons.map((row) => [row.id, row]));
  const lessonOrder = orderOf(outline.lessons);
  for (const [sectionSourceId, lessons] of groupBy(course.lessons, (lesson) => lesson.sectionSourceId ?? '')) {
    const lessonIds = [...lessons].sort(byOrder).map((lesson) => ids.lessons.get(lesson.sourceId));
    if (sectionSourceId && outOfOrder(lessonIds, lessonOrder))
      note(`Lessons in "${sectionTitle.get(sectionSourceId)}"`);
    for (const lesson of lessons) {
      const row = lessonRows.get(ids.lessons.get(lesson.sourceId) ?? '');
      const expected = lesson.sectionSourceId ? (ids.sections.get(lesson.sectionSourceId) ?? null) : null;
      if (row && row.sectionId !== expected) {
        context.warnings.push(
          `Lesson "${lesson.title}" is in a different section than in the source; re-runs never move content`
        );
      }
    }
  }

  const exerciseRows = new Map(outline.exercises.map((row) => [row.id, row]));
  const exerciseOrder = orderOf(outline.exercises);
  const parentOf = (exercise: TPackageExercise) => exercise.lessonSourceId ?? exercise.sectionSourceId ?? '';
  for (const [parent, exercises] of groupBy(course.exercises, parentOf)) {
    const exerciseIds = [...exercises].sort(byOrder).map((exercise) => ids.exercises.get(exercise.sourceId));
    if (parent && outOfOrder(exerciseIds, exerciseOrder)) {
      note(`Exercises in "${lessonTitle.get(parent) ?? sectionTitle.get(parent)}"`);
    }
    for (const exercise of exercises) {
      const row = exerciseRows.get(ids.exercises.get(exercise.sourceId) ?? '');
      if (!row) continue;
      const moved = exercise.lessonSourceId
        ? row.lessonId !== (ids.lessons.get(exercise.lessonSourceId) ?? null)
        : row.sectionId !== (exercise.sectionSourceId ? (ids.sections.get(exercise.sectionSourceId) ?? null) : null);
      if (moved) {
        context.warnings.push(
          `Exercise "${exercise.title}" is in a different place than in the source; re-runs never move content`
        );
      }
    }
  }

  for (const lesson of course.lessons) {
    const lessonId = ids.lessons.get(lesson.sourceId);
    const blockIds = lessonId ? context.blockIds.get(lessonId) : undefined;
    if (!lessonId || !blockIds || blockIds.length < 2) continue;
    const current = await getMigrationLessonBlockOrder(context.organizationId, lessonId, context.join.tx);
    if (outOfOrder(blockIds, new Map(current.map((id, index) => [id, index])))) note(`Blocks in "${lesson.title}"`);
  }
}

/**
 * Writes one course of a package inside the caller's transaction, with its source-map rows. A mapped item whose
 * content hash is unchanged is left alone; nothing is ever deleted or moved. New items keep the source order when
 * their parent was created in this run, and otherwise go after everything already in their parent. Items with
 * `released: false` are created held back; a run never changes an existing item's release. The course stays
 * unpublished.
 */
export async function writeMigrationCourse(input: {
  organizationId: string;
  actorProfileId: string;
  sourceSystem: string;
  runId: string;
  isPaidPlan: boolean;
  course: TPackageCourse;
  join: TJoinTransaction;
  /** From copyMigrationCourseMedia, run before the transaction. */
  media: { media: TMigrationCourseMedia; warnings: string[] };
}): Promise<TWriteMigrationCourseResult> {
  const { media, ...rest } = input;
  const context: TWriteContext = {
    ...rest,
    media: media.media,
    counts: { created: 0, updated: 0, unchanged: 0 },
    warnings: [...media.warnings],
    failedItems: [],
    createdParents: new Set(),
    blockIds: new Map()
  };

  const courseId = await writeCourseRow(context, input.course);
  for (const copied of context.media.values()) {
    if (copied.kind === 'image') continue;
    for (const sourceId of copied.sourceIds) {
      await record(context, {
        sourceKind: 'media',
        sourceId,
        targetKind: 'asset',
        targetId: copied.asset.id,
        hash: copied.asset.checksum ?? copied.asset.id
      });
    }
  }
  const sections = await writeSections(context, courseId, input.course);
  const lessons = await writeLessons(context, courseId, input.course, sections);
  const exercises = await writeExercises(context, courseId, input.course, sections, lessons);
  await warnAboutOrder(context, courseId, input.course, { sections, lessons, exercises });

  return { courseId, counts: context.counts, warnings: context.warnings, failedItems: context.failedItems };
}
