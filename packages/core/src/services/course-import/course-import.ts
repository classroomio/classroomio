import { AppError, ErrorCodes } from '@cio/utils/errors';
import { updateCourse } from '@cio/core/services/course/course';
import { resolveCourseUrl, resolveUnsplashBannerImage } from '@cio/core/services/course/landing-page';
import { reorderCourseContent, updateCourseContent } from '@cio/core/services/course/content';
import { DEFAULT_CONTENT_GROUPING } from '@cio/core/services/course/utils';
import {
  createExercise,
  deleteExerciseService,
  getExercise,
  listExercises,
  replaceExerciseService
} from '../exercise/exercise';
import {
  createCourseSection,
  deleteCourseSectionService,
  listCourseSections,
  updateCourseSectionService
} from '@cio/core/services/course/section';
import { createLessonBlock } from '../block/block';
import { createHtmlPage, discardHtmlPage } from '../block/html-page';
import type { THtmlPage } from '@cio/utils/validation/block';
import { loadBlocksForLessons } from '../block/block-view';
import { applyLegacyLessonContent, noteContentByLocale } from '../block/legacy-content';
import { createLesson, listLessons, updateLessonService, deleteLessonService } from '../lesson/lesson';
import { upsertLessonLanguageService } from '@cio/core/services/lesson-language';
import {
  createCourseImportDraft,
  getCourseImportDraftById,
  getCourseImportDraftByIdempotencyKey,
  updateCourseImportDraft
} from '@cio/db/queries/course-import';
import { getActivitiesByCourseId, updateActivity } from '@cio/db/queries/activity';
import { ZLessonVideoItem } from '@cio/utils/validation/lesson';
import { getCourseById, isCourseSlugTaken, updateCourseSlug } from '@cio/db/queries/course';
import { getOrganizationById } from '@cio/db/queries/organization';
import { getCourseTagsForOrganization } from '@cio/db/queries/tag';
import type {
  TCourse,
  TCourseActivity,
  TCourseImportDraft,
  TLessonLanguage,
  TLocale,
  TOrganization
} from '@cio/db/types';
import {
  type TCourseImportDraftCreate,
  type TCourseImportDraftPayload,
  type TCourseImportDraftPayloadWithBlocks,
  type TCourseImportDraftPublishToCourse,
  type TCourseImportDraftExercise,
  type TCourseImportDraftHtmlPage,
  getDraftRootEntries,
  ZCourseImportDraftPayload,
  ZCourseImportDraftPayloadWithBlocks,
  ZCourseImportWarning
} from '@cio/utils/validation/course-import';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { assignCourseTagsByName } from '../tag/tag';
import { generateSlug } from '@cio/utils/functions';
import { ZodError } from 'zod';

type DraftSummary = {
  sectionCount: number;
  lessonCount: number;
  exerciseCount: number;
  activityCount: number;
  localeCount: number;
  warningCount: number;
};

type CourseStructureSnapshot = {
  courseId: string;
  draft: TCourseImportDraftPayload;
};

type PublishDraftResult = {
  courseId: string;
  courseUrl: string;
  bannerImageUrl: string | null;
  tagNames: string[];
  createdSections: number;
  createdLessons: number;
  createdExercises: number;
  localeCount: number;
};

type PublishDraftToExistingCourseResult = PublishDraftResult & {
  updatedSections: number;
  updatedLessons: number;
  updatedExercises: number;
  updatedActivities: number;
  createdLessonLanguages: number;
  updatedLessonLanguages: number;
  deletedSections: number;
  deletedLessons: number;
  deletedExercises: number;
  deletedLessonLanguages: number;
  untouchedSections: number;
  untouchedLessons: number;
  untouchedExercises: number;
  untouchedActivities: number;
};

function buildDraftSummary(draft: TCourseImportDraftPayload): DraftSummary {
  return {
    sectionCount: draft.sections.length,
    lessonCount: draft.lessons.length,
    exerciseCount: draft.exercises?.length ?? 0,
    activityCount: draft.activities?.length ?? 0,
    localeCount: new Set(draft.lessonLanguages.map((item) => item.locale)).size,
    warningCount: draft.warnings.length
  };
}

async function resolvePublishBannerImage(
  title: string,
  overrides: Pick<TCourseImportDraftPublishToCourse, 'bannerImageQuery' | 'bannerImageUrl' | 'generateBannerImage'>
) {
  if (overrides.bannerImageUrl) {
    return overrides.bannerImageUrl;
  }

  if (!overrides.generateBannerImage && !overrides.bannerImageQuery) {
    return null;
  }

  try {
    return await resolveUnsplashBannerImage(title, overrides.bannerImageQuery);
  } catch (error) {
    console.error('resolvePublishBannerImage error:', error);
    return null;
  }
}

async function maybeApplyCourseBannerImage(courseId: string, imageUrl: string | null) {
  if (!imageUrl) {
    return null;
  }

  await updateCourse(courseId, {
    bannerImage: imageUrl
  });

  return imageUrl;
}

function normalizeDraftTagNames(tagNames: string[]) {
  return Array.from(new Map(tagNames.map((tag) => [tag.trim().toLowerCase(), tag.trim()])).values()).filter(Boolean);
}

function parseStoredDraft(record: TCourseImportDraft): TCourseImportDraftPayloadWithBlocks {
  return ZCourseImportDraftPayloadWithBlocks.parse(record.draft);
}

async function assertCourseBelongsToOrganization(orgId: string, courseId: string) {
  const courseOrgId = await getCourseOrganizationId(courseId);

  if (!courseOrgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (courseOrgId !== orgId) {
    throw new AppError('Invalid permissions', ErrorCodes.UNAUTHORIZED, 403);
  }
}

async function getCourseRecord(orgId: string, courseId: string): Promise<TCourse> {
  await assertCourseBelongsToOrganization(orgId, courseId);

  const [course] = await getCourseById(courseId);
  if (!course) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  return course;
}

/**
 * Course order for each top-level draft entry, keyed `kind:externalId`. Throws when the draft's top-level orders are invalid.
 */
function getDraftRootOrders(draft: TCourseImportDraftPayload) {
  const rootEntries = getDraftRootEntries(draft);
  if (!rootEntries) {
    throw new AppError(
      'Draft top-level orders must be a contiguous 1-based sequence',
      ErrorCodes.VALIDATION_ERROR,
      400
    );
  }

  return new Map(rootEntries.map((entry) => [`${entry.kind}:${entry.externalId}`, entry.order]));
}

type DraftContentIds = {
  sectionIdMap: Map<string, string>;
  lessonIdMap: Map<string, string>;
  exerciseIdMap: Map<string, string>;
};

/**
 * Writes every top-level draft entry's position in one validated reorder. Replace mode runs it after its
 * writes and deletions so positions shifted along the way end where the draft puts them.
 */
async function applyDraftRootOrders(courseId: string, draft: TCourseImportDraftPayload, ids: DraftContentIds) {
  const rootEntries = getDraftRootEntries(draft) ?? [];
  const sections = rootEntries
    .filter((entry) => entry.kind === 'section')
    .map((entry) => ({ id: ids.sectionIdMap.get(entry.externalId)!, order: entry.order }));
  const items = rootEntries
    .filter((entry) => entry.kind !== 'section')
    .map((entry) => {
      const id =
        entry.kind === 'lesson' ? ids.lessonIdMap.get(entry.externalId) : ids.exerciseIdMap.get(entry.externalId);
      const type = entry.kind === 'lesson' ? ('LESSON' as const) : ('EXERCISE' as const);

      return { id: id!, type, sectionId: null, order: entry.order };
    });
  if (sections.length === 0 && items.length === 0) return;

  await reorderCourseContent(courseId, {
    ...(sections.length > 0 ? { sections } : {}),
    ...(items.length > 0 ? { items } : {})
  });
}

type MergeRootPlacement = {
  sectionIds: Set<string>;
  lessons: Array<{ id: string; sectionId: string | null }>;
  exercises: Array<{ id: string; sectionId: string | null; lessonId: string | null }>;
};

/**
 * Top-level positions, keyed `kind:externalId`, for the draft entries merge mode adds to the top level or moves
 * there, numbered after `lastRootOrder` in the draft's own order.
 */
function allocateMergeRootOrders(
  draft: TCourseImportDraftPayload,
  lastRootOrder: number,
  existing: MergeRootPlacement
) {
  const lessonsById = new Map(existing.lessons.map((lesson) => [lesson.id, lesson]));
  const exercisesById = new Map(existing.exercises.map((exercise) => [exercise.id, exercise]));
  const needsPosition = (kind: string, externalId: string) => {
    if (kind === 'section') return !existing.sectionIds.has(externalId);

    if (kind === 'lesson') {
      const lesson = lessonsById.get(externalId);
      return !lesson || Boolean(lesson.sectionId);
    }

    const exercise = exercisesById.get(externalId);
    return !exercise || Boolean(exercise.sectionId || exercise.lessonId);
  };

  const orders = new Map<string, number>();
  for (const entry of getDraftRootEntries(draft) ?? []) {
    if (!needsPosition(entry.kind, entry.externalId)) continue;

    orders.set(`${entry.kind}:${entry.externalId}`, lastRootOrder + orders.size + 1);
  }

  return orders;
}

function isRootDraftExercise(exercise: TCourseImportDraftExercise) {
  return !exercise.sectionExternalId && !exercise.lessonExternalId;
}

/**
 * Resolves draft activity references against the target course. Drafts never
 * create activities, so every reference must already live in that course.
 */
async function resolveDraftActivities(
  courseId: string,
  activities: TCourseImportDraftPayload['activities']
): Promise<Map<string, TCourseActivity>> {
  const byId = new Map<string, TCourseActivity>();

  for (const activity of await getActivitiesByCourseId(courseId)) {
    byId.set(activity.id, activity);
  }

  for (const reference of activities ?? []) {
    if (!byId.has(reference.existingActivityId)) {
      throw new AppError(
        `Activity "${reference.existingActivityId}" does not belong to this course`,
        ErrorCodes.VALIDATION_ERROR,
        400
      );
    }
  }

  return byId;
}

function inferDraftLocale(languages: { locale: TLocale }[]): TLocale {
  const locale = languages[0]?.locale;
  return (locale ?? 'en') as TLocale;
}

function buildExercisePublishPayload(
  exercise: TCourseImportDraftExercise,
  lessonIdMap: Map<string, string>,
  sectionIdMap: Map<string, string>,
  order = exercise.order
) {
  const lessonId = exercise.lessonExternalId ? lessonIdMap.get(exercise.lessonExternalId) : undefined;
  if (exercise.lessonExternalId && !lessonId) {
    throw new AppError(`Exercise "${exercise.title}" references an unknown lesson`, ErrorCodes.VALIDATION_ERROR, 400);
  }

  const sectionId = exercise.sectionExternalId ? sectionIdMap.get(exercise.sectionExternalId) : undefined;
  if (exercise.sectionExternalId && !sectionId) {
    throw new AppError(`Exercise "${exercise.title}" references an unknown section`, ErrorCodes.VALIDATION_ERROR, 400);
  }

  return {
    title: exercise.title,
    description: exercise.description,
    lessonId: lessonId ?? '',
    sectionId: sectionId ?? '',
    order,
    dueBy: exercise.dueBy,
    questions: exercise.questions?.map((question) => ({
      question: question.question,
      questionTypeId: question.questionTypeId,
      points: question.points,
      order: question.order,
      settings: question.settings,
      options: question.options?.map((option) => ({
        label: option.label,
        isCorrect: option.isCorrect,
        settings: option.settings
      }))
    }))
  };
}

type SnapshotRootKind = 'section' | 'lesson' | 'exercise' | 'activity';

type SnapshotExercise = Awaited<ReturnType<typeof getExercise>>;

const ROOT_KIND_RANK: Record<SnapshotRootKind, number> = { section: 0, lesson: 1, exercise: 2, activity: 3 };

/**
 * Numbers top-level entries 1..n by stored order, breaking ties the way the mixed-outline migration does.
 */
function rankRootEntries(entries: { kind: SnapshotRootKind; id: string; order: number | null }[]) {
  const sorted = [...entries].sort(
    (left, right) =>
      Number(left.order ?? 0) - Number(right.order ?? 0) ||
      ROOT_KIND_RANK[left.kind] - ROOT_KIND_RANK[right.kind] ||
      left.id.localeCompare(right.id)
  );

  return new Map(sorted.map((entry, index) => [`${entry.kind}:${entry.id}`, index + 1]));
}

async function listSnapshotExercises(courseId: string): Promise<SnapshotExercise[]> {
  const exercises = await listExercises(courseId);
  const detailedExercises = await Promise.all(exercises.map((exercise) => getExercise(exercise.id)));

  return detailedExercises.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
}

function buildDraftExercisesSnapshot(
  exercises: SnapshotExercise[],
  isRootExercise: (exercise: SnapshotExercise) => boolean,
  rootOrders: Map<string, number>,
  sectionItemOrders: Map<string, number>
): TCourseImportDraftPayload['exercises'] {
  const exerciseOrderCounters = new Map<string, number>();

  return exercises.map((exercise) => {
    const isRoot = isRootExercise(exercise);
    const groupKey = exercise.lessonId ?? exercise.sectionId ?? '';
    const nextOrder = (exerciseOrderCounters.get(groupKey) ?? 0) + 1;
    const sharedOrder = isRoot ? undefined : sectionItemOrders.get(`exercise:${exercise.id}`);
    if (!isRoot && sharedOrder === undefined) exerciseOrderCounters.set(groupKey, nextOrder);

    const order = isRoot ? rootOrders.get(`exercise:${exercise.id}`)! : (sharedOrder ?? nextOrder);

    return {
      externalId: exercise.id,
      lessonExternalId: exercise.lessonId ?? undefined,
      sectionExternalId: isRoot || exercise.lessonId ? undefined : (exercise.sectionId ?? undefined),
      title: exercise.title,
      description: exercise.description ?? undefined,
      order,
      dueBy: exercise.dueBy ?? undefined,
      questions:
        exercise.questions && exercise.questions.length > 0
          ? exercise.questions.map((question) => ({
              question: question.title,
              questionTypeId: question.questionTypeId,
              points: question.points,
              order: question.order,
              settings: question.settings,
              options:
                question.options.length > 0
                  ? question.options.map((option) => ({
                      label: option.label ?? '',
                      isCorrect: option.isCorrect,
                      settings: option.settings
                    }))
                  : undefined
            }))
          : undefined
    };
  });
}

/**
 * Each lesson's text per locale, read the way the legacy note fields read it: every note block in display order.
 */
async function listLessonNoteLanguages(lessonIds: string[]) {
  const blocksByLesson = await loadBlocksForLessons(lessonIds);

  return lessonIds.flatMap((lessonId) =>
    Object.entries(noteContentByLocale(blocksByLesson.get(lessonId) ?? [])).map(([locale, content]) => ({
      lessonId,
      locale: locale as TLocale,
      content
    }))
  );
}

async function buildCourseStructureSnapshot(orgId: string, courseId: string): Promise<CourseStructureSnapshot> {
  const course = await getCourseRecord(orgId, courseId);
  const [sections, lessons, activities, tags] = await Promise.all([
    listCourseSections(courseId),
    listLessons(courseId),
    getActivitiesByCourseId(courseId),
    getCourseTagsForOrganization(orgId, courseId)
  ]);

  if (lessons.length === 0 && activities.length === 0) {
    throw new AppError(
      'Course must contain at least one lesson or package before it can be imported into a draft',
      ErrorCodes.VALIDATION_ERROR,
      400
    );
  }

  const lessonIds = lessons.map((lesson) => lesson.id);
  const lessonLanguages = await listLessonNoteLanguages(lessonIds);
  const fallbackLocale = inferDraftLocale(lessonLanguages);
  const warnings: TCourseImportDraftPayload['warnings'] = [];
  const isContentGroupingEnabled = course.metadata?.isContentGroupingEnabled ?? DEFAULT_CONTENT_GROUPING;
  const outlineSections = isContentGroupingEnabled ? sections : [];
  const outlineSectionIds = new Set(outlineSections.map((section) => section.id));
  const exercises = await listSnapshotExercises(courseId);
  const isRootLesson = (lesson: (typeof lessons)[number]) =>
    !lesson.sectionId || !outlineSectionIds.has(lesson.sectionId);
  const isRootExercise = (exercise: SnapshotExercise) =>
    !exercise.lessonId && (!exercise.sectionId || !outlineSectionIds.has(exercise.sectionId));
  const isRootActivity = (activity: (typeof activities)[number]) =>
    !activity.sectionId || !outlineSectionIds.has(activity.sectionId);
  const rootOrders = rankRootEntries([
    ...outlineSections.map((section) => ({ kind: 'section' as const, id: section.id, order: section.order })),
    ...lessons.filter(isRootLesson).map((lesson) => ({ kind: 'lesson' as const, id: lesson.id, order: lesson.order })),
    ...exercises
      .filter(isRootExercise)
      .map((exercise) => ({ kind: 'exercise' as const, id: exercise.id, order: exercise.order })),
    ...activities
      .filter(isRootActivity)
      .map((activity) => ({ kind: 'activity' as const, id: activity.id, order: activity.order }))
  ]);

  const SECTION_ITEM_KIND = { lesson: 0, exercise: 1, activity: 2 } as const;
  const lessonById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  const sectionItemOrders = new Map<string, number>();
  const orderedItemsBySection = new Map<string, { key: string; kind: number; id: string; order: number }[]>();
  const trackSectionItem = (
    sectionId: string | null | undefined,
    kind: number,
    key: string,
    id: string,
    order: unknown
  ) => {
    if (!sectionId || !outlineSectionIds.has(sectionId)) return;

    const entries = orderedItemsBySection.get(sectionId) ?? [];
    entries.push({ key, kind, id, order: Number(order) || 0 });
    orderedItemsBySection.set(sectionId, entries);
  };

  for (const lesson of lessons) {
    trackSectionItem(lesson.sectionId, SECTION_ITEM_KIND.lesson, `lesson:${lesson.id}`, lesson.id, lesson.order);
  }
  for (const exercise of exercises) {
    const sectionId = exercise.lessonId ? lessonById.get(exercise.lessonId)?.sectionId : exercise.sectionId;
    trackSectionItem(sectionId, SECTION_ITEM_KIND.exercise, `exercise:${exercise.id}`, exercise.id, exercise.order);
  }
  for (const activity of activities) {
    trackSectionItem(
      activity.sectionId,
      SECTION_ITEM_KIND.activity,
      `activity:${activity.id}`,
      activity.id,
      activity.order
    );
  }
  for (const entries of orderedItemsBySection.values()) {
    entries.sort(
      (left, right) => left.order - right.order || left.kind - right.kind || left.id.localeCompare(right.id)
    );
    entries.forEach((entry, index) => sectionItemOrders.set(entry.key, index + 1));
  }
  const normalizedSections = outlineSections.map((section) => ({
    externalId: section.id,
    title: section.title ?? 'Untitled Section',
    order: rootOrders.get(`section:${section.id}`)!
  }));
  const rootActivitySectionIds = new Map<string, string>();

  for (const activity of activities.filter(isRootActivity)) {
    const externalId = `synthetic:${courseId}:activity:${activity.id}`;
    rootActivitySectionIds.set(activity.id, externalId);
    normalizedSections.push({
      externalId,
      title: 'Ungrouped',
      order: rootOrders.get(`activity:${activity.id}`)!
    });
  }

  normalizedSections.sort((a, b) => a.order - b.order);
  const sectionReferenceMap = new Map(normalizedSections.map((section) => [section.externalId, section.externalId]));

  if (rootActivitySectionIds.size > 0) {
    warnings.push(
      ZCourseImportWarning.parse({
        code: 'UNGROUPED_CONTENT_NORMALIZED',
        message: 'Some packages were ungrouped. A synthetic section was added for each package.',
        severity: 'warning'
      })
    );
  }

  const sortedLessons = [...lessons].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
  let droppedVideoCount = 0;
  const normalizedLessons = sortedLessons.map((lesson) => {
    const sectionExternalId = isRootLesson(lesson) ? undefined : lesson.sectionId!;
    const order = sectionExternalId
      ? (sectionItemOrders.get(`lesson:${lesson.id}`) ?? 0)
      : rootOrders.get(`lesson:${lesson.id}`)!;

    const storedVideos = Array.isArray(lesson.videos) ? lesson.videos : [];
    const parsedVideos = storedVideos.map((video) => ZLessonVideoItem.safeParse(video));
    const videos = parsedVideos.flatMap((result) => (result.success ? [result.data] : []));
    droppedVideoCount += parsedVideos.length - videos.length;

    return {
      externalId: lesson.id,
      ...(sectionExternalId ? { sectionExternalId } : {}),
      title: lesson.title,
      order,
      isUnlocked: lesson.isUnlocked ?? undefined,
      public: lesson.public ?? undefined,
      ...(videos.length > 0 ? { videos } : {})
    };
  });

  if (droppedVideoCount > 0) {
    warnings.push(
      ZCourseImportWarning.parse({
        code: 'LESSON_VIDEO_NOT_REPRESENTABLE',
        message: `${droppedVideoCount} lesson video(s) could not be represented in the draft and were omitted. Publishing this draft will not restore them.`,
        severity: 'warning'
      })
    );
  }

  const normalizedLessonLanguages: TCourseImportDraftPayload['lessonLanguages'] = [];

  for (const lesson of lessons) {
    const localized = lessonLanguages.filter((lessonLanguage) => lessonLanguage.lessonId === lesson.id);

    if (localized.length > 0) {
      const validLocalized = localized
        .map((lessonLanguage) => ({
          lessonExternalId: lesson.id,
          locale: lessonLanguage.locale as TLocale,
          content: lessonLanguage.content?.trim() ?? ''
        }))
        .filter((lessonLanguage) => lessonLanguage.content.length > 0);

      if (validLocalized.length > 0) {
        normalizedLessonLanguages.push(...validLocalized);
        continue;
      }

      warnings.push(
        ZCourseImportWarning.parse({
          code: 'EMPTY_LOCALE_CONTENT_SKIPPED',
          message: `Lesson "${lesson.title}" had empty localized content and required a fallback.`,
          severity: 'warning'
        })
      );
    }

    if (lesson.note?.trim()) {
      normalizedLessonLanguages.push({
        lessonExternalId: lesson.id,
        locale: fallbackLocale,
        content: lesson.note
      });
      warnings.push(
        ZCourseImportWarning.parse({
          code: 'LEGACY_NOTE_FALLBACK',
          message: `Lesson "${lesson.title}" used legacy note content because no lesson_language rows were found.`,
          severity: 'info'
        })
      );
    }
  }

  if (normalizedLessonLanguages.length === 0 && activities.length === 0) {
    throw new AppError(
      'Course lessons must contain note or localized content before they can be imported into a draft',
      ErrorCodes.VALIDATION_ERROR,
      400
    );
  }

  const normalizedExercises = buildDraftExercisesSnapshot(exercises, isRootExercise, rootOrders, sectionItemOrders);

  const sortedActivities = [...activities].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
  const maxOrderBySection = new Map<string, number>();
  for (const lesson of normalizedLessons) {
    const lessonSectionExternalId = lesson.sectionExternalId;
    if (!lessonSectionExternalId) continue;

    maxOrderBySection.set(
      lessonSectionExternalId,
      Math.max(maxOrderBySection.get(lessonSectionExternalId) ?? 0, lesson.order)
    );
  }
  const lessonSectionByExternalId = new Map(
    normalizedLessons.map((lesson) => [lesson.externalId, lesson.sectionExternalId])
  );
  for (const exercise of normalizedExercises ?? []) {
    const sectionExternalId = exercise.lessonExternalId
      ? lessonSectionByExternalId.get(exercise.lessonExternalId)
      : exercise.sectionExternalId;
    if (sectionExternalId) {
      maxOrderBySection.set(sectionExternalId, Math.max(maxOrderBySection.get(sectionExternalId) ?? 0, exercise.order));
    }
  }
  const normalizedActivities = sortedActivities.map((activity) => {
    const sectionExternalId =
      activity.sectionId && sectionReferenceMap.has(activity.sectionId)
        ? activity.sectionId
        : rootActivitySectionIds.get(activity.id)!;
    const sharedOrder = sectionItemOrders.get(`activity:${activity.id}`);
    const nextActivityOrder = sharedOrder ?? (maxOrderBySection.get(sectionExternalId) ?? 0) + 1;
    if (sharedOrder === undefined) maxOrderBySection.set(sectionExternalId, nextActivityOrder);

    return {
      existingActivityId: activity.id,
      sectionExternalId,
      order: nextActivityOrder
    };
  });

  const draft = ZCourseImportDraftPayload.parse({
    course: {
      title: course.title,
      description: course.description,
      type: course.type,
      format: course.format ?? 'standard',
      locale: fallbackLocale,
      metadata: course.metadata,
      compliance: course.compliance ?? undefined
    },
    tags: tags.map((tag) => tag.name),
    sections: normalizedSections,
    lessons: normalizedLessons,
    lessonLanguages: normalizedLessonLanguages,
    exercises: normalizedExercises,
    activities: normalizedActivities,
    sourceReferences: [
      {
        type: 'course',
        label: course.title
      }
    ],
    warnings
  });

  return {
    courseId,
    draft
  };
}

export async function createCourseImportDraftService(orgId: string, profileId: string, data: TCourseImportDraftCreate) {
  try {
    if (data.idempotencyKey) {
      const existing = await getCourseImportDraftByIdempotencyKey(orgId, data.idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    return await createCourseImportDraft({
      organizationId: orgId,
      createdByProfileId: profileId,
      sourceType: data.sourceType,
      status: 'DRAFT',
      title: data.draft.course.title,
      locale: data.draft.course.locale,
      idempotencyKey: data.idempotencyKey,
      summary: {
        ...buildDraftSummary(data.draft),
        ...(data.summary ?? {})
      },
      draft: data.draft,
      warnings: data.draft.warnings,
      sourceArtifacts: data.sourceArtifacts ?? data.draft.sourceReferences ?? []
    });
  } catch (error) {
    if (error instanceof AppError || error instanceof ZodError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create course import draft',
      ErrorCodes.COURSE_IMPORT_CREATE_FAILED,
      500
    );
  }
}

export async function getCourseImportStructureService(orgId: string, courseId: string) {
  try {
    return buildCourseStructureSnapshot(orgId, courseId);
  } catch (error) {
    if (error instanceof AppError || error instanceof ZodError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch course structure',
      ErrorCodes.COURSE_IMPORT_FETCH_FAILED,
      500
    );
  }
}

type TDraftHtmlPage = TCourseImportDraftHtmlPage['page'];

const HTML_PAGE_STORE_CONCURRENCY = 4;

async function discardUnusedHtmlPages(pages: Iterable<THtmlPage>, orgId: string): Promise<void> {
  await Promise.all(
    [...pages].map((stored) =>
      discardHtmlPage(stored.assetId, orgId).catch((cleanupError) =>
        console.error('Failed to discard an unused HTML page', { assetId: stored.assetId, cleanupError })
      )
    )
  );
}

/**
 * Stores a draft's HTML pages as organisation assets, a few at a time, before their lessons' blocks are written. When
 * one cannot be stored, the ones that were are discarded.
 */
async function storeHtmlPages(
  pages: TDraftHtmlPage[],
  orgId: string,
  profileId: string
): Promise<Map<TDraftHtmlPage, THtmlPage>> {
  const stored = new Map<TDraftHtmlPage, THtmlPage>();
  const queue = [...pages];
  let failed = false;
  const workers = await Promise.allSettled(
    Array.from({ length: Math.min(HTML_PAGE_STORE_CONCURRENCY, queue.length) }, async () => {
      for (let page = queue.shift(); page && !failed; page = queue.shift()) {
        try {
          stored.set(
            page,
            await createHtmlPage({ organizationId: orgId, profileId, name: page.name, html: page.html })
          );
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    })
  );
  const failure = workers.find((worker): worker is PromiseRejectedResult => worker.status === 'rejected');
  if (failure) {
    await discardUnusedHtmlPages(stored.values(), orgId);
    throw failure.reason;
  }

  return stored;
}

async function getCourseImportDraftService(orgId: string, draftId: string) {
  const draft = await getCourseImportDraftById(orgId, draftId);
  if (!draft) {
    throw new AppError('Course import draft not found', ErrorCodes.COURSE_IMPORT_DRAFT_NOT_FOUND, 404);
  }

  return draft;
}

export async function publishCourseImportDraftToExistingCourseService(
  orgId: string,
  draftId: string,
  overrides: TCourseImportDraftPublishToCourse
): Promise<PublishDraftToExistingCourseResult> {
  try {
    const existingDraft = await getCourseImportDraftService(orgId, draftId);
    const draft = parseStoredDraft(existingDraft);
    const course = await getCourseRecord(orgId, overrides.courseId);

    if (course.format === 'single_activity') {
      throw new AppError(
        'Drafts cannot publish to a single-activity course. Convert it to a standard course first.',
        ErrorCodes.VALIDATION_ERROR,
        400
      );
    }

    const activityById = await resolveDraftActivities(course.id, draft.activities);
    const syncMode = overrides.syncMode ?? 'merge';
    const courseTitle = overrides.title ?? draft.course.title;
    const courseDescription = overrides.description ?? draft.course.description;
    const courseType = overrides.type ?? draft.course.type;
    const courseMetadata = overrides.metadata ?? draft.course.metadata;
    const courseCompliance = overrides.compliance ?? draft.course.compliance;
    const preferredLocale = draft.course.locale as TLocale;
    const bannerImageUrl = await resolvePublishBannerImage(courseTitle, overrides);
    const draftExistingActivityIds = new Set(
      (draft.activities ?? []).map((activity) => activity.existingActivityId).filter((id): id is string => Boolean(id))
    );

    if (syncMode === 'replace') {
      const [preSections, preActivities] = await Promise.all([
        listCourseSections(course.id),
        getActivitiesByCourseId(course.id)
      ]);
      const draftSectionIds = new Set(draft.sections.map((section) => section.externalId));
      const removedWithPackages = preSections.filter(
        (section) =>
          !draftSectionIds.has(section.id) &&
          preActivities.some(
            (activity) => activity.sectionId === section.id && !draftExistingActivityIds.has(activity.id)
          )
      );

      if (removedWithPackages.length > 0) {
        const names = removedWithPackages.map((section) => `"${section.title}"`).join(', ');
        throw new AppError(
          `Cannot remove ${names} because ${removedWithPackages.length === 1 ? 'it still holds' : 'they still hold'} packages`,
          ErrorCodes.ACTIVITY_SECTION_REMOVED,
          409
        );
      }
    }

    const draftSectionIds = new Set(draft.sections.map((section) => section.externalId));
    const draftLessonIds = new Set(draft.lessons.map((lesson) => lesson.externalId));
    for (const lesson of draft.lessons) {
      if (lesson.sectionExternalId && !draftSectionIds.has(lesson.sectionExternalId)) {
        throw new AppError(`Lesson "${lesson.title}" references an unknown section`, ErrorCodes.VALIDATION_ERROR, 400);
      }
    }
    for (const activity of draft.activities ?? []) {
      if (!draftSectionIds.has(activity.sectionExternalId)) {
        throw new AppError(
          `Activity "${activity.existingActivityId}" references an unknown section`,
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }
    }
    for (const exercise of draft.exercises ?? []) {
      if (exercise.lessonExternalId && !draftLessonIds.has(exercise.lessonExternalId)) {
        throw new AppError(
          `Exercise "${exercise.title}" references an unknown lesson`,
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }
      if (exercise.sectionExternalId && !draftSectionIds.has(exercise.sectionExternalId)) {
        throw new AppError(
          `Exercise "${exercise.title}" references an unknown section`,
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }
    }
    for (const lessonLanguage of draft.lessonLanguages ?? []) {
      if (!draftLessonIds.has(lessonLanguage.lessonExternalId)) {
        throw new AppError('Referenced lesson was not created', ErrorCodes.VALIDATION_ERROR, 400);
      }
    }

    await updateCourse(course.id, {
      title: courseTitle,
      description: courseDescription,
      type: courseType,
      metadata: courseMetadata,
      compliance: courseCompliance
    });

    await maybeApplyCourseBannerImage(course.id, bannerImageUrl);

    const [existingSections, existingLessons] = await Promise.all([
      listCourseSections(course.id),
      listLessons(course.id)
    ]);
    const [existingExercises, placedActivities] = await Promise.all([
      listExercises(course.id),
      getActivitiesByCourseId(course.id)
    ]);
    const existingActivities = [...activityById.values()];
    const existingSectionIds = new Set(existingSections.map((section) => section.id));
    const existingLessonIds = new Set(existingLessons.map((lesson) => lesson.id));
    const existingExerciseIds = new Set(existingExercises.map((exercise) => exercise.id));
    const existingLessonLanguages = await listLessonNoteLanguages(existingLessons.map((lesson) => lesson.id));

    const isMerge = syncMode === 'merge';
    const rootOrders = getDraftRootOrders(draft);
    const existingRootOrders = [
      ...existingSections.map((section) => Number(section.order) || 0),
      ...existingLessons.filter((lesson) => !lesson.sectionId).map((lesson) => Number(lesson.order) || 0),
      ...existingExercises
        .filter((exercise) => !exercise.sectionId && !exercise.lessonId)
        .map((exercise) => Number(exercise.order) || 0)
    ];
    let nextRootOrder = isMerge ? Math.max(0, ...existingRootOrders) : 0;
    const mergeRootOrders = isMerge
      ? allocateMergeRootOrders(draft, nextRootOrder, {
          sectionIds: existingSectionIds,
          lessons: existingLessons,
          exercises: existingExercises
        })
      : new Map<string, number>();
    nextRootOrder += mergeRootOrders.size;

    const sectionIdMap = new Map<string, string>();
    let createdSections = 0;
    let updatedSections = 0;

    for (const section of [...draft.sections].sort((a, b) => a.order - b.order)) {
      if (existingSectionIds.has(section.externalId)) {
        const updatedSection = await updateCourseSectionService(section.externalId, {
          title: section.title,
          ...(isMerge ? {} : { order: rootOrders.get(`section:${section.externalId}`)! })
        });
        sectionIdMap.set(section.externalId, updatedSection.id);
        updatedSections += 1;
        continue;
      }

      const createdSection = await createCourseSection(
        course.id,
        {
          courseId: course.id,
          title: section.title,
          order: isMerge
            ? mergeRootOrders.get(`section:${section.externalId}`)!
            : rootOrders.get(`section:${section.externalId}`)!
        },
        'import'
      );
      sectionIdMap.set(section.externalId, createdSection.id);
      createdSections += 1;
    }

    const lessonIdMap = new Map<string, string>();
    let createdLessons = 0;
    let updatedLessons = 0;

    const maxOrderBySection = new Map<string, number>();
    const trackOrder = (sectionId: string | null | undefined, order: unknown) => {
      if (!sectionId) {
        return;
      }

      const numeric = Number(order) || 0;
      maxOrderBySection.set(sectionId, Math.max(maxOrderBySection.get(sectionId) ?? 0, numeric));
    };
    for (const existingLesson of existingLessons) {
      trackOrder(existingLesson.sectionId, existingLesson.order);
    }
    for (const existingExercise of existingExercises) {
      trackOrder(existingExercise.sectionId, existingExercise.order);
    }
    for (const existingActivity of existingActivities) {
      trackOrder(existingActivity.sectionId, existingActivity.order);
    }

    const claimNextSectionOrder = (sectionId: string | undefined, externalId: string) => {
      if (!sectionId) return mergeRootOrders.get(`lesson:${externalId}`) ?? ++nextRootOrder;

      const nextOrder = (maxOrderBySection.get(sectionId) ?? 0) + 1;
      maxOrderBySection.set(sectionId, nextOrder);

      return nextOrder;
    };

    const sectionOrderMap = new Map<string, number>();

    if (isMerge) {
      type MergeItem = { key: string; draftOrder: number; kindPriority: number; id: string };
      const mergeItemsBySection = new Map<string, MergeItem[]>();
      const addMergeItem = (sectionId: string, item: MergeItem) => {
        const list = mergeItemsBySection.get(sectionId) ?? [];
        list.push(item);
        mergeItemsBySection.set(sectionId, list);
      };

      for (const lesson of draft.lessons) {
        if (!lesson.sectionExternalId) continue;
        const sectionId = sectionIdMap.get(lesson.sectionExternalId);
        if (!sectionId) continue;

        const isNew = !existingLessonIds.has(lesson.externalId);
        const originalLesson = existingLessons.find((el) => el.id === lesson.externalId);
        const sectionChanged = Boolean(originalLesson && (originalLesson.sectionId ?? undefined) !== sectionId);

        if (isNew || sectionChanged) {
          addMergeItem(sectionId, {
            key: `lesson:${lesson.externalId}`,
            draftOrder: Number(lesson.order) || 0,
            kindPriority: 0,
            id: lesson.externalId
          });
        }
      }

      for (const reference of draft.activities ?? []) {
        const sectionId = sectionIdMap.get(reference.sectionExternalId);
        if (!sectionId) continue;

        const current = activityById.get(reference.existingActivityId);
        if (current && current.sectionId !== sectionId) {
          addMergeItem(sectionId, {
            key: `activity:${reference.existingActivityId}`,
            draftOrder: Number(reference.order) || 0,
            kindPriority: 1,
            id: reference.existingActivityId
          });
        }
      }

      for (const exercise of draft.exercises ?? []) {
        if (!exercise.sectionExternalId || exercise.lessonExternalId) continue;
        const sectionId = sectionIdMap.get(exercise.sectionExternalId);
        if (!sectionId) continue;

        const isNew = !existingExerciseIds.has(exercise.externalId);
        const originalExercise = existingExercises.find((ee) => ee.id === exercise.externalId);
        const originalGroupKey = originalExercise?.lessonId ?? originalExercise?.sectionId;
        const groupChanged = originalGroupKey !== sectionId;

        if (isNew || groupChanged) {
          addMergeItem(sectionId, {
            key: `exercise:${exercise.externalId}`,
            draftOrder: Number(exercise.order) || 0,
            kindPriority: 2,
            id: exercise.externalId
          });
        }
      }

      for (const [sectionId, items] of mergeItemsBySection) {
        items.sort(
          (a, b) => a.draftOrder - b.draftOrder || a.kindPriority - b.kindPriority || a.id.localeCompare(b.id)
        );
        for (const item of items) {
          const nextOrder = (maxOrderBySection.get(sectionId) ?? 0) + 1;
          maxOrderBySection.set(sectionId, nextOrder);
          sectionOrderMap.set(item.key, nextOrder);
        }
      }
    } else {
      type ReplaceItem = {
        key: string;
        order: number;
        kindPriority: number;
        id: string;
        isPreservedActivity?: boolean;
      };
      const replaceItemsBySection = new Map<string, ReplaceItem[]>();
      const addReplaceItem = (sectionId: string, item: ReplaceItem) => {
        const list = replaceItemsBySection.get(sectionId) ?? [];
        list.push(item);
        replaceItemsBySection.set(sectionId, list);
      };

      for (const activity of placedActivities) {
        if (activity.sectionId && !draftExistingActivityIds.has(activity.id)) {
          addReplaceItem(activity.sectionId, {
            key: `preserved_activity:${activity.id}`,
            order: Number(activity.order) || 0,
            kindPriority: 0,
            id: activity.id,
            isPreservedActivity: true
          });
        }
      }

      for (const reference of draft.activities ?? []) {
        const sectionId = sectionIdMap.get(reference.sectionExternalId);
        if (!sectionId) continue;
        addReplaceItem(sectionId, {
          key: `activity:${reference.existingActivityId}`,
          order: Number(reference.order) || 0,
          kindPriority: 1,
          id: reference.existingActivityId
        });
      }

      for (const lesson of draft.lessons) {
        if (!lesson.sectionExternalId) continue;
        const sectionId = sectionIdMap.get(lesson.sectionExternalId);
        if (!sectionId) continue;
        addReplaceItem(sectionId, {
          key: `lesson:${lesson.externalId}`,
          order: Number(lesson.order) || 0,
          kindPriority: 2,
          id: lesson.externalId
        });
      }

      for (const exercise of draft.exercises ?? []) {
        if (!exercise.sectionExternalId || exercise.lessonExternalId) continue;
        const sectionId = sectionIdMap.get(exercise.sectionExternalId);
        if (!sectionId) continue;
        addReplaceItem(sectionId, {
          key: `exercise:${exercise.externalId}`,
          order: Number(exercise.order) || 0,
          kindPriority: 3,
          id: exercise.externalId
        });
      }

      for (const [sectionId, items] of replaceItemsBySection) {
        items.sort((a, b) => a.order - b.order || a.kindPriority - b.kindPriority || a.id.localeCompare(b.id));
        for (let index = 0; index < items.length; index += 1) {
          const item = items[index]!;
          const finalOrder = index + 1;
          sectionOrderMap.set(item.key, finalOrder);
          if (item.isPreservedActivity && item.order !== finalOrder) {
            await updateActivity(item.id, { order: finalOrder });
          }
        }
      }
    }

    const blockLessonIds = new Set<string>();
    const unusedPages = await storeHtmlPages(
      draft.lessons
        .filter((lesson) => !existingLessonIds.has(lesson.externalId))
        .flatMap((lesson) => (lesson.blocks ?? []).flatMap((block) => ('page' in block ? [block.page] : []))),
      orgId,
      existingDraft.createdByProfileId
    );
    try {
      for (const lesson of [...draft.lessons].sort((a, b) => a.order - b.order)) {
        const sectionId = lesson.sectionExternalId ? sectionIdMap.get(lesson.sectionExternalId) : undefined;
        if (lesson.sectionExternalId && !sectionId) {
          throw new AppError(
            `Lesson "${lesson.title}" references an unknown section`,
            ErrorCodes.VALIDATION_ERROR,
            400
          );
        }

        const draftOrder = sectionId ? lesson.order : rootOrders.get(`lesson:${lesson.externalId}`)!;

        if (existingLessonIds.has(lesson.externalId)) {
          const originalLesson = existingLessons.find((el) => el.id === lesson.externalId);
          const sectionChanged = Boolean(originalLesson && (originalLesson.sectionId ?? undefined) !== sectionId);

          let mergedOrder: number | undefined;
          if (sectionId) {
            if (isMerge) {
              if (sectionChanged) {
                mergedOrder = sectionOrderMap.get(`lesson:${lesson.externalId}`);
              }
            } else {
              mergedOrder = sectionOrderMap.get(`lesson:${lesson.externalId}`) ?? draftOrder;
            }
          } else {
            if (isMerge) {
              if (sectionChanged) {
                mergedOrder = claimNextSectionOrder(sectionId, lesson.externalId);
              }
            } else {
              mergedOrder = draftOrder;
            }
          }

          const updatedLesson = await updateLessonService(lesson.externalId, {
            title: lesson.title,
            ...(sectionId ? { sectionId } : {}),
            ...(sectionId && mergedOrder !== undefined ? { order: mergedOrder } : {}),
            isUnlocked: lesson.isUnlocked,
            public: lesson.public,
            videos: lesson.videos
          });
          if (!sectionId && (sectionChanged || mergedOrder !== undefined)) {
            await updateCourseContent(course.id, [
              { id: lesson.externalId, type: 'LESSON', sectionId: null, order: mergedOrder }
            ]);
          }
          lessonIdMap.set(lesson.externalId, updatedLesson.id);
          updatedLessons += 1;
          continue;
        }

        const lessonOrder = sectionId
          ? (sectionOrderMap.get(`lesson:${lesson.externalId}`) ??
            (isMerge ? claimNextSectionOrder(sectionId, lesson.externalId) : draftOrder))
          : isMerge
            ? claimNextSectionOrder(sectionId, lesson.externalId)
            : draftOrder;
        const hasBlocks = Boolean(lesson.blocks?.length);
        const createdLesson = await createLesson(
          course.id,
          {
            courseId: course.id,
            title: lesson.title,
            sectionId,
            order: lessonOrder,
            isUnlocked: lesson.isUnlocked,
            public: lesson.public,
            ...(hasBlocks ? {} : { videos: lesson.videos })
          },
          { createdVia: 'import' }
        );
        lessonIdMap.set(lesson.externalId, createdLesson.id);
        if (hasBlocks) {
          for (const block of lesson.blocks ?? []) {
            if ('page' in block) {
              await createLessonBlock(createdLesson.id, {
                type: 'html',
                data: { ...unusedPages.get(block.page)!, height: block.page.height },
                required: false,
                locale: preferredLocale
              });
              unusedPages.delete(block.page);
              continue;
            }

            await createLessonBlock(createdLesson.id, { ...block, locale: draft.course.locale });
          }
          blockLessonIds.add(lesson.externalId);
        }
        createdLessons += 1;
      }
    } catch (error) {
      await discardUnusedHtmlPages(unusedPages.values(), orgId);
      throw error;
    }

    let updatedActivities = 0;
    for (const reference of [...(draft.activities ?? [])].sort((a, b) => a.order - b.order)) {
      const sectionId = sectionIdMap.get(reference.sectionExternalId);
      if (!sectionId) {
        throw new AppError(
          `Activity "${reference.existingActivityId}" references an unknown section`,
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }

      const current = activityById.get(reference.existingActivityId);
      if (!current) {
        throw new AppError(
          `Activity "${reference.existingActivityId}" does not belong to this course`,
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }

      const order = sectionOrderMap.get(`activity:${reference.existingActivityId}`);

      await updateActivity(reference.existingActivityId, {
        sectionId,
        ...(order !== undefined ? { order } : {})
      });
      updatedActivities += 1;
    }

    const existingLessonLanguageMap = new Map(
      existingLessonLanguages.map((lessonLanguage) => [
        `${lessonLanguage.lessonId}:${lessonLanguage.locale}`,
        lessonLanguage
      ])
    );
    let createdLessonLanguages = 0;
    let updatedLessonLanguages = 0;

    for (const lessonLanguage of draft.lessonLanguages) {
      if (blockLessonIds.has(lessonLanguage.lessonExternalId) && lessonLanguage.locale === draft.course.locale)
        continue;

      const lessonId = lessonIdMap.get(lessonLanguage.lessonExternalId);
      if (!lessonId) {
        throw new AppError('Referenced lesson was not created', ErrorCodes.VALIDATION_ERROR, 400);
      }

      const languageKey = `${lessonId}:${lessonLanguage.locale}`;
      if (existingLessonLanguageMap.has(languageKey)) {
        await applyLegacyLessonContent(
          lessonId,
          { note: lessonLanguage.content },
          { locale: lessonLanguage.locale as TLocale, versionIntent: 'manual' }
        );
        updatedLessonLanguages += 1;
        continue;
      }

      await upsertLessonLanguageService(
        lessonId,
        {
          locale: lessonLanguage.locale as TLocale,
          content: lessonLanguage.content
        },
        { versionIntent: 'manual' }
      );
      createdLessonLanguages += 1;
    }

    let createdExercises = 0;
    let updatedExercises = 0;

    const nextLessonExerciseOrderByGroup = new Map<string, number>();
    const groupKeyForExercise = (lessonId: string | null | undefined, sectionId: string | null | undefined) =>
      lessonId || sectionId || 'ungrouped';
    for (const existingExercise of existingExercises) {
      if (!existingExercise.lessonId) continue;

      const current = nextLessonExerciseOrderByGroup.get(existingExercise.lessonId) ?? 0;
      nextLessonExerciseOrderByGroup.set(
        existingExercise.lessonId,
        Math.max(current, Number(existingExercise.order) || 0)
      );
    }

    const claimNextExerciseOrder = (
      lessonId: string | undefined,
      sectionId: string | undefined,
      externalId: string
    ) => {
      if (lessonId) {
        const nextOrder = (nextLessonExerciseOrderByGroup.get(lessonId) ?? 0) + 1;
        nextLessonExerciseOrderByGroup.set(lessonId, nextOrder);

        return nextOrder;
      }

      if (sectionId) {
        const nextOrder = (maxOrderBySection.get(sectionId) ?? 0) + 1;
        maxOrderBySection.set(sectionId, nextOrder);

        return nextOrder;
      }

      return mergeRootOrders.get(`exercise:${externalId}`) ?? ++nextRootOrder;
    };

    const exerciseIdMap = new Map<string, string>();
    for (const exercise of draft.exercises ?? []) {
      const draftOrder = isRootDraftExercise(exercise)
        ? rootOrders.get(`exercise:${exercise.externalId}`)!
        : exercise.order;
      const payload = buildExercisePublishPayload(exercise, lessonIdMap, sectionIdMap, draftOrder);

      if (existingExerciseIds.has(exercise.externalId)) {
        const destGroupKey = groupKeyForExercise(payload.lessonId, payload.sectionId);
        const originalExercise = existingExercises.find((existing) => existing.id === exercise.externalId);
        const originalGroupKey = originalExercise
          ? groupKeyForExercise(originalExercise.lessonId, originalExercise.sectionId)
          : destGroupKey;
        const groupChanged = destGroupKey !== originalGroupKey;

        let exerciseOrder: number | undefined;
        if (payload.sectionId && !payload.lessonId) {
          if (isMerge) {
            if (groupChanged) {
              exerciseOrder = sectionOrderMap.get(`exercise:${exercise.externalId}`);
            }
          } else {
            exerciseOrder = sectionOrderMap.get(`exercise:${exercise.externalId}`) ?? payload.order;
          }
        } else if (isMerge) {
          if (groupChanged) {
            exerciseOrder = claimNextExerciseOrder(payload.lessonId, payload.sectionId, exercise.externalId);
          }
        } else {
          exerciseOrder = payload.order;
        }

        const updatePayload = {
          title: payload.title,
          description: payload.description,
          lessonId: payload.lessonId,
          sectionId: payload.sectionId,
          dueBy: payload.dueBy,
          questions: payload.questions,
          ...(exerciseOrder !== undefined ? { order: exerciseOrder } : {})
        };

        await replaceExerciseService(exercise.externalId, updatePayload);
        exerciseIdMap.set(exercise.externalId, exercise.externalId);
        updatedExercises += 1;
        continue;
      }

      const exerciseOrder =
        payload.sectionId && !payload.lessonId
          ? (sectionOrderMap.get(`exercise:${exercise.externalId}`) ??
            (isMerge
              ? claimNextExerciseOrder(payload.lessonId, payload.sectionId, exercise.externalId)
              : payload.order))
          : isMerge
            ? claimNextExerciseOrder(payload.lessonId, payload.sectionId, exercise.externalId)
            : payload.order;

      const createdExercise = await createExercise(
        {
          courseId: course.id,
          ...payload,
          order: exerciseOrder
        },
        'import'
      );
      exerciseIdMap.set(exercise.externalId, createdExercise.id);
      createdExercises += 1;
    }

    const appliedTagNames = normalizeDraftTagNames(draft.tags);
    if (appliedTagNames.length > 0 || syncMode === 'replace') {
      await assignCourseTagsByName(orgId, course.id, {
        tagNames: appliedTagNames,
        mode: syncMode
      });
    }

    const referencedSectionIds = new Set([...sectionIdMap.values()].filter((id) => existingSectionIds.has(id)));
    const referencedLessonIds = new Set([...lessonIdMap.values()].filter((id) => existingLessonIds.has(id)));
    const referencedExerciseIds = new Set(
      (draft.exercises ?? []).map((exercise) => exercise.externalId).filter((id) => existingExerciseIds.has(id))
    );
    const referencedActivityIds = draftExistingActivityIds;
    let deletedLessonLanguages = 0;
    let deletedExercises = 0;
    let deletedLessons = 0;
    let deletedSections = 0;

    if (syncMode === 'replace') {
      const removedSectionsWithActivities = existingSections.filter(
        (section) =>
          !referencedSectionIds.has(section.id) &&
          placedActivities.some(
            (activity) => activity.sectionId === section.id && !referencedActivityIds.has(activity.id)
          )
      );

      if (removedSectionsWithActivities.length > 0) {
        const names = removedSectionsWithActivities.map((section) => `"${section.title}"`).join(', ');
        throw new AppError(
          `Cannot remove ${names} because ${removedSectionsWithActivities.length === 1 ? 'it still holds' : 'they still hold'} packages`,
          ErrorCodes.ACTIVITY_SECTION_REMOVED,
          409
        );
      }
      const referencedLanguageKeys = new Set(
        draft.lessonLanguages
          .map((lessonLanguage) => {
            const lessonId = lessonIdMap.get(lessonLanguage.lessonExternalId);
            if (!lessonId || !referencedLessonIds.has(lessonId)) {
              return null;
            }

            return `${lessonId}:${lessonLanguage.locale}`;
          })
          .filter((languageKey): languageKey is string => Boolean(languageKey))
      );

      for (const lessonLanguage of existingLessonLanguages) {
        const lessonId = lessonLanguage.lessonId;
        if (!lessonId) {
          continue;
        }

        if (!referencedLessonIds.has(lessonId)) {
          continue;
        }

        const languageKey = `${lessonId}:${lessonLanguage.locale}`;
        if (referencedLanguageKeys.has(languageKey)) {
          continue;
        }

        await applyLegacyLessonContent(lessonId, { note: null }, { locale: lessonLanguage.locale });
        deletedLessonLanguages += 1;
      }

      for (const existingExercise of existingExercises) {
        if (referencedExerciseIds.has(existingExercise.id)) {
          continue;
        }

        await deleteExerciseService(existingExercise.id);
        deletedExercises += 1;
      }

      for (const existingLesson of existingLessons) {
        if (referencedLessonIds.has(existingLesson.id)) {
          continue;
        }

        await deleteLessonService(existingLesson.id);
        deletedLessons += 1;
      }

      for (const existingSection of existingSections) {
        if (referencedSectionIds.has(existingSection.id)) {
          continue;
        }

        await deleteCourseSectionService(existingSection.id);
        deletedSections += 1;
      }

      await applyDraftRootOrders(course.id, draft, { sectionIdMap, lessonIdMap, exerciseIdMap });
    }

    const courseUrl = await resolveCourseUrl(orgId, course.id, courseTitle);

    await updateCourseImportDraft(orgId, draftId, {
      status: 'PUBLISHED',
      publishedCourseId: course.id,
      summary: {
        ...(existingDraft.summary ?? {}),
        ...buildDraftSummary(draft),
        publishedCourseId: course.id,
        updatedSections,
        updatedLessons,
        updatedExercises,
        updatedActivities,
        createdLessonLanguages,
        updatedLessonLanguages,
        deletedSections,
        deletedLessons,
        deletedExercises,
        deletedLessonLanguages,
        syncMode
      }
    });

    return {
      courseId: course.id,
      courseUrl,
      bannerImageUrl,
      tagNames: appliedTagNames,
      createdSections,
      updatedSections,
      createdLessons,
      updatedLessons,
      createdExercises,
      updatedExercises,
      updatedActivities,
      createdLessonLanguages,
      updatedLessonLanguages,
      deletedSections,
      deletedLessons,
      deletedExercises,
      deletedLessonLanguages,
      untouchedSections: Math.max(existingSections.length - referencedSectionIds.size - deletedSections, 0),
      untouchedLessons: Math.max(existingLessons.length - referencedLessonIds.size - deletedLessons, 0),
      untouchedExercises: Math.max(existingExercises.length - referencedExerciseIds.size - deletedExercises, 0),
      untouchedActivities: Math.max(placedActivities.length - referencedActivityIds.size, 0),
      localeCount: new Set(draft.lessonLanguages.map((item) => item.locale)).size
    };
  } catch (error) {
    if (error instanceof AppError || error instanceof ZodError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to publish course import draft to existing course',
      ErrorCodes.COURSE_IMPORT_PUBLISH_FAILED,
      500
    );
  }
}
