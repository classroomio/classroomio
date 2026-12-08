import { AppError, ErrorCodes } from '@cio/utils/errors';
import { ContentType } from '@cio/utils/constants';
import type { DbOrTxClient } from '@cio/db/drizzle';
import { db } from '@cio/db/drizzle';
import { applyCourseContentBulkUpdates, applyCourseSectionOrderUpdates } from '@cio/db/queries/course/content-batch';
import {
  deleteCourseSection,
  getCourseById,
  getCourseSectionById,
  getCourseSectionsByCourseId
} from '@cio/db/queries/course';
import { OperationalQueryError } from '@cio/db/queries/query-errors';
import {
  countContentStudentWork,
  getCourseContentItems,
  type CourseContentItemRow
} from '@cio/db/queries/course/content';
import { deleteLesson } from '@cio/db/queries/lesson';
import { deleteAssetUsagesByTarget } from '@cio/db/queries/assets';
import { countActivitiesInCourse, deleteActivity, getActivityById } from '@cio/db/queries/activity';
import { deleteExercise } from '@cio/db/queries/exercise/exercise';
import { ACTIVITY_PROVIDERS } from '../activity/providers';
import type { TActivityKind } from '@cio/utils/constants/activity';
import { ZCourseContentReorder } from '@cio/utils/validation/course';
import type { TCourseContentDelete, TCourseContentReorder, TCourseContentUpdate } from '@cio/utils/validation/course';
import { invalidateAnalyticsCourseStructure } from '../../utils/redis/analytics-cache';
import { DEFAULT_CONTENT_GROUPING } from './utils';

type CourseContentReorderResult = {
  courseId: string;
  updatedSections: number;
  updatedItems: number;
  updatedLessons: number;
  updatedExercises: number;
  updatedActivities: number;
};

function buildContentKey(item: { id: string; type: string }) {
  return `${item.type}-${item.id}`;
}

/**
 * Throws when content of the kind cannot be added to the course. Single-activity courses
 * hold exactly one activity and refuse everything else.
 */
export async function assertCourseAcceptsContent(
  courseId: string,
  contentType: ContentType,
  dbClient: DbOrTxClient = db
): Promise<void> {
  const [course] = await getCourseById(courseId, dbClient);
  if (!course || course.format !== 'single_activity') return;

  if (contentType === ContentType.Activity) {
    if ((await countActivitiesInCourse(courseId, dbClient)) === 0) return;

    throw new AppError('A single-activity course holds exactly one package', ErrorCodes.VALIDATION_ERROR, 400);
  }

  throw new AppError(
    'Single-activity courses hold a single package. Convert to a standard course to add sections, lessons or exercises.',
    ErrorCodes.VALIDATION_ERROR,
    400
  );
}

export function assertActivityDeletionAllowed(course: { format: string } | null | undefined): void {
  if (course?.format !== 'single_activity') return;

  throw new AppError(
    'The package in a single-activity course cannot be deleted. Replace the package or convert to a standard course.',
    ErrorCodes.VALIDATION_ERROR,
    400
  );
}

export function normalizeDeleteItems<TItem extends { id: string; type: string }>(items: TItem[]): TItem[] {
  const seenKeys = new Set<string>();
  const uniqueItems: TItem[] = [];

  for (const item of items) {
    const itemKey = buildContentKey(item);
    if (seenKeys.has(itemKey)) {
      continue;
    }

    seenKeys.add(itemKey);
    uniqueItems.push(item);
  }

  for (const item of uniqueItems) {
    switch (item.type) {
      case ContentType.Lesson:
      case ContentType.Exercise:
      case ContentType.Activity:
        break;
      default:
        throw new AppError('Invalid content type', ErrorCodes.VALIDATION_ERROR, 400);
    }
  }

  const exercises = uniqueItems.filter((item) => item.type === ContentType.Exercise);
  const lessons = uniqueItems.filter((item) => item.type === ContentType.Lesson);
  const activities = uniqueItems.filter((item) => item.type === ContentType.Activity);

  return [...exercises, ...lessons, ...activities];
}

async function assertCourseContentItems(courseId: string, items: TCourseContentUpdate['items']) {
  const contentItems = await getCourseContentItems(courseId);
  const contentMap = new Map<string, CourseContentItemRow>();

  contentItems.forEach((item) => {
    switch (item.type) {
      case ContentType.Lesson:
      case ContentType.Exercise:
      case ContentType.Activity:
        contentMap.set(buildContentKey(item), item);
        break;
      case ContentType.Section:
        break;
      default:
        break;
    }
  });

  const destinationSections = await getCourseSectionsByCourseId(courseId);
  const destinationSectionIds = new Set(destinationSections.map((section) => section.id));
  items.forEach((item) => {
    if (item.sectionId && !destinationSectionIds.has(item.sectionId)) {
      throw new AppError(
        'Destination section does not belong to this course',
        ErrorCodes.COURSE_SECTION_NOT_FOUND,
        404
      );
    }

    const key = buildContentKey({ id: item.id, type: item.type });

    if (!contentMap.has(key)) {
      switch (item.type) {
        case ContentType.Lesson:
          throw new AppError('Lesson does not belong to this course', ErrorCodes.LESSON_NOT_FOUND, 404);
        case ContentType.Exercise:
          throw new AppError('Exercise does not belong to this course', ErrorCodes.EXERCISE_NOT_FOUND, 404);
        case ContentType.Activity:
          throw new AppError('Activity does not belong to this course', ErrorCodes.ACTIVITY_NOT_FOUND, 404);
        default: {
          throw new AppError('Invalid content type', ErrorCodes.VALIDATION_ERROR, 400);
        }
      }
    }
  });

  return contentItems;
}

async function assertCourseSections(courseId: string, sections: NonNullable<TCourseContentReorder['sections']>) {
  const existingSections = await getCourseSectionsByCourseId(courseId);
  const sectionIds = new Set(existingSections.map((section) => section.id));

  sections.forEach((section) => {
    if (!sectionIds.has(section.id)) {
      throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
    }
  });
}

function mapContentBatchError(error: unknown): AppError | null {
  if (error instanceof OperationalQueryError) {
    return new AppError(error.message, error.errorCode, error.statusCode, error.field);
  }

  return null;
}

/**
 * Throws when two top-level outline entries would share an order. Sections only count when content grouping is on.
 */
function assertEffectiveRootOrders(
  contentItems: CourseContentItemRow[],
  payload: TCourseContentReorder,
  isContentGroupingEnabled: boolean
) {
  const sectionUpdates = new Map(payload.sections?.map((section) => [section.id, section.order]) ?? []);
  const itemUpdates = new Map(payload.items?.map((item) => [buildContentKey(item), item]) ?? []);
  const rootOrders: number[] = [];

  contentItems.forEach((contentItem) => {
    if (contentItem.type === ContentType.Section) {
      if (!isContentGroupingEnabled) return;

      const effectiveOrder = sectionUpdates.get(contentItem.id) ?? contentItem.order;
      if (effectiveOrder !== null) {
        rootOrders.push(effectiveOrder);
      }

      return;
    }

    const itemUpdate = itemUpdates.get(buildContentKey(contentItem));
    const effectiveSectionId = itemUpdate?.sectionId === undefined ? contentItem.sectionId : itemUpdate.sectionId;
    if (isContentGroupingEnabled && effectiveSectionId !== null) {
      return;
    }

    const effectiveOrder = itemUpdate?.order ?? contentItem.order;
    if (effectiveOrder !== null) {
      rootOrders.push(effectiveOrder);
    }
  });

  if (new Set(rootOrders).size !== rootOrders.length) {
    throw new AppError('Top-level orders must be unique', ErrorCodes.VALIDATION_ERROR, 400);
  }
}

async function transactionWithContentBatch<TResult>(runner: (tx: DbOrTxClient) => Promise<TResult>): Promise<TResult> {
  try {
    return await db.transaction(async (tx) => runner(tx));
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    const mapped = mapContentBatchError(error);

    if (mapped) {
      throw mapped;
    }

    throw error;
  }
}

/** Applies lock/order/section changes atomically and returns each item as stored afterwards. */
export async function updateCourseContent(
  courseId: string,
  items: TCourseContentUpdate['items']
): Promise<{ items: CourseContentItemRow[] }> {
  try {
    await assertCourseContentItems(courseId, items);

    const storedItems = await transactionWithContentBatch(async (tx) => {
      await applyCourseContentBulkUpdates(tx, items);

      return getCourseContentItems(courseId, undefined, tx);
    });
    const requestedKeys = new Set(items.map(buildContentKey));

    void invalidateAnalyticsCourseStructure(courseId);

    return { items: storedItems.filter((item) => requestedKeys.has(buildContentKey(item))) };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update course content',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function reorderCourseContent(
  courseId: string,
  payload: TCourseContentReorder
): Promise<CourseContentReorderResult> {
  try {
    const validation = ZCourseContentReorder.safeParse(payload);
    if (!validation.success) {
      const message = validation.error.issues[0]?.message ?? 'Invalid course content reorder payload';
      throw new AppError(message, ErrorCodes.VALIDATION_ERROR, 400);
    }

    if (payload.sections?.length) {
      await assertCourseSections(courseId, payload.sections);
    }

    const contentItems = await assertCourseContentItems(courseId, payload.items ?? []);
    const [course] = await getCourseById(courseId);
    const isContentGroupingEnabled = course?.metadata?.isContentGroupingEnabled ?? DEFAULT_CONTENT_GROUPING;
    assertEffectiveRootOrders(contentItems, payload, isContentGroupingEnabled);

    const result = await transactionWithContentBatch(async (tx) => {
      const updatedSections = payload.sections?.length ? await applyCourseSectionOrderUpdates(tx, payload.sections) : 0;

      const itemResult = payload.items?.length
        ? await applyCourseContentBulkUpdates(tx, payload.items)
        : {
            updatedItems: 0,
            updatedLessons: 0,
            updatedExercises: 0,
            updatedActivities: 0
          };

      return {
        courseId,
        updatedSections,
        ...itemResult
      };
    });

    void invalidateAnalyticsCourseStructure(courseId);

    return result;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to reorder course content',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Removes an activity and its kind rows. Throws when the activity is missing.
 */
async function deleteActivityWithProvider(activityId: string, tx: DbOrTxClient): Promise<void> {
  const activity = await getActivityById(activityId, tx);
  if (!activity) {
    throw new AppError('Activity not found', ErrorCodes.ACTIVITY_NOT_FOUND, 404);
  }

  const [course] = await getCourseById(activity.courseId, tx);
  assertActivityDeletionAllowed(course);

  const provider = (ACTIVITY_PROVIDERS as Partial<Record<TActivityKind, (typeof ACTIVITY_PROVIDERS)[TActivityKind]>>)[
    activity.kind as TActivityKind
  ];
  if (provider) {
    await provider.delete(activityId, tx);
  }

  const deleted = await deleteActivity(activityId, tx);
  if (!deleted) {
    throw new AppError('Activity not found', ErrorCodes.ACTIVITY_NOT_FOUND, 404);
  }
}

export type CourseContentDeleteResult = {
  items: Array<{ id: string; type: ContentType }>;
  deletedSubmissions: number;
  deletedLessonCompletions: number;
};

/**
 * Deletes a section's content (and the section) or the given lessons, exercises and activities in one transaction, and
 * returns what was deleted. Without `force`, throws 409 when any lesson, exercise or activity holds student work.
 */
export async function deleteCourseContent(
  courseId: string,
  payload: TCourseContentDelete,
  options: { force: boolean } = { force: true }
): Promise<CourseContentDeleteResult> {
  try {
    const sectionId = payload.sectionId;
    if (sectionId) {
      const section = await getCourseSectionById(sectionId);
      if (!section || section.courseId !== courseId) {
        throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
      }
    } else if (!payload.items) {
      throw new AppError('Content items are required', ErrorCodes.VALIDATION_ERROR, 400);
    } else {
      await assertCourseContentItems(courseId, payload.items);
    }

    const itemsToDelete = sectionId
      ? normalizeDeleteItems(
          (await getCourseContentItems(courseId)).filter(
            (item) =>
              (item.type === ContentType.Lesson ||
                item.type === ContentType.Exercise ||
                item.type === ContentType.Activity) &&
              item.sectionId === sectionId
          )
        )
      : normalizeDeleteItems(payload.items ?? []);

    const lessonIds = itemsToDelete.filter((item) => item.type === ContentType.Lesson).map((item) => item.id);
    const exerciseIds = itemsToDelete.filter((item) => item.type === ContentType.Exercise).map((item) => item.id);
    const activityIds = itemsToDelete.filter((item) => item.type === ContentType.Activity).map((item) => item.id);

    const studentWork = await db.transaction(async (tx) => {
      const work = await countContentStudentWork(lessonIds, exerciseIds, activityIds, tx);
      const totalWork = work.submissions + work.lessonCompletions + work.activityCompletions + work.activityAttempts;
      if (!options.force && totalWork > 0) {
        throw new AppError(
          `Students have work here (${work.submissions} submissions, ${work.lessonCompletions} lesson completions, ${work.activityCompletions} activity completions, ${work.activityAttempts} activity attempts). Pass force=true to delete it with their work`,
          ErrorCodes.CONFLICT,
          409
        );
      }

      for (const item of itemsToDelete) {
        switch (item.type) {
          case ContentType.Lesson: {
            const deleted = await deleteLesson(item.id, tx);
            if (!deleted) {
              throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
            }

            await deleteAssetUsagesByTarget('lesson', item.id, tx);
            continue;
          }
          case ContentType.Exercise: {
            const deleted = await deleteExercise(item.id, tx);
            if (!deleted) {
              throw new AppError('Exercise not found', ErrorCodes.EXERCISE_NOT_FOUND, 404);
            }
            continue;
          }
          case ContentType.Activity: {
            await deleteActivityWithProvider(item.id, tx);
            continue;
          }
          default: {
            throw new AppError('Invalid content type', ErrorCodes.VALIDATION_ERROR, 400);
          }
        }
      }

      if (sectionId) {
        const deletedSection = await deleteCourseSection(sectionId, tx);
        if (!deletedSection) {
          throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
        }
      }

      return work;
    });

    void invalidateAnalyticsCourseStructure(courseId);

    return {
      items: itemsToDelete.map((item) => ({ id: item.id, type: item.type as ContentType })),
      deletedSubmissions: studentWork.submissions,
      deletedLessonCompletions: studentWork.lessonCompletions
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete course content',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}
