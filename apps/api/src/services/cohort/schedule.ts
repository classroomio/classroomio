import {
  deleteCohortCourseOverrides,
  getCohortCourseLink,
  listCohortCourseOverrides,
  listCourseScheduleItems,
  replaceCohortCourseOverrides,
  upsertCohortCourseOverride,
  type TCohortCourseOverride,
  type TCohortCourseLink,
  type TNewCohortCourseOverride
} from '@cio/db/queries/cohort';
import type { TCohortCourseOverrideField } from '@cio/db/schema';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import type { TCohortScheduleItem, TShiftCohortSchedule } from '@cio/utils/validation/cohort';
import { AppError, ErrorCodes } from '@api/utils/errors';

const DAY_MS = 24 * 60 * 60 * 1000;
const SHIFTED_FIELDS = ['lessonAt', 'dueBy', 'unlockAt'] as const;
const OVERRIDE_VALUE_FIELDS = [
  'lessonAt',
  'callUrl',
  'recordingUrl',
  'sessionDurationMinutes',
  'dueBy',
  'isUnlocked',
  'unlockAt'
] as const satisfies readonly TCohortCourseOverrideField[];

type TScheduleValues = {
  lessonAt: string | null;
  callUrl: string | null;
  recordingUrl: string | null;
  sessionDurationMinutes: number | null;
  dueBy: string | null;
  isUnlocked: boolean | null;
  unlockAt: string | null;
};

const EMPTY_VALUES: TScheduleValues = {
  lessonAt: null,
  callUrl: null,
  recordingUrl: null,
  sessionDurationMinutes: null,
  dueBy: null,
  isUnlocked: null,
  unlockAt: null
};

async function requireLink(
  cohortId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseLink> {
  const link = await getCohortCourseLink(cohortId, courseId, dbClient);
  if (!link) {
    throw new AppError('This course is not in the cohort', ErrorCodes.COHORT_NOT_FOUND, 404);
  }

  return link;
}

function overrideValues(override: TCohortCourseOverride | undefined): Partial<TScheduleValues> {
  if (!override) return {};

  return Object.fromEntries(
    OVERRIDE_VALUE_FIELDS.flatMap((field) => (override[field] === null ? [] : [[field, override[field]]]))
  );
}

function resolveValues(
  base: TScheduleValues,
  values: Partial<TScheduleValues>,
  clearedFields: readonly TCohortCourseOverrideField[]
): TScheduleValues {
  const resolved = { ...base, ...values };
  for (const field of clearedFields) {
    resolved[field] = null as never;
  }

  return resolved;
}

/**
 * Every lesson and exercise of a cohort link with the course's value, the link's own values and cleared fields, and
 * the value the cohort's students see.
 */
export async function getCohortCourseSchedule(cohortId: string, courseId: string) {
  const link = await requireLink(cohortId, courseId);
  const [{ lessons, exercises }, overrides] = await Promise.all([
    listCourseScheduleItems(courseId),
    listCohortCourseOverrides(link.id)
  ]);
  const lessonOverrides = new Map(overrides.filter((row) => row.lessonId).map((row) => [row.lessonId!, row]));
  const exerciseOverrides = new Map(overrides.filter((row) => row.exerciseId).map((row) => [row.exerciseId!, row]));

  const lessonItems = lessons.map((lesson) => {
    const override = lessonOverrides.get(lesson.id);
    const base: TScheduleValues = {
      ...EMPTY_VALUES,
      lessonAt: lesson.lessonAt,
      callUrl: lesson.callUrl,
      recordingUrl: lesson.recordingUrl,
      sessionDurationMinutes: lesson.sessionDurationMinutes,
      isUnlocked: lesson.isUnlocked
    };
    const values = overrideValues(override);
    const clearedFields = override?.clearedFields ?? [];

    return {
      itemType: 'lesson' as const,
      itemId: lesson.id,
      title: lesson.title,
      sectionId: lesson.sectionId,
      order: lesson.order,
      base,
      values,
      clearedFields,
      resolved: resolveValues(base, values, clearedFields)
    };
  });

  const exerciseItems = exercises.map((exercise) => {
    const override = exerciseOverrides.get(exercise.id);
    const base: TScheduleValues = { ...EMPTY_VALUES, dueBy: exercise.dueBy, isUnlocked: exercise.isUnlocked };
    const values = overrideValues(override);
    const clearedFields = override?.clearedFields ?? [];

    return {
      itemType: 'exercise' as const,
      itemId: exercise.id,
      title: exercise.title,
      sectionId: exercise.sectionId,
      order: exercise.order,
      base,
      values,
      clearedFields,
      resolved: resolveValues(base, values, clearedFields)
    };
  });

  return {
    cohortCourseId: link.id,
    startsAt: link.startsAt,
    endsAt: link.endsAt,
    items: [...lessonItems, ...exerciseItems]
  };
}

function toOverrideRow(cohortCourseId: string, item: TCohortScheduleItem): TNewCohortCourseOverride {
  const target = item.itemType === 'lesson' ? { lessonId: item.itemId } : { exerciseId: item.itemId };

  return {
    cohortCourseId,
    ...target,
    ...EMPTY_VALUES,
    ...item.values,
    clearedFields: item.clearedFields
  };
}

function isInherit(item: TCohortScheduleItem): boolean {
  return Object.keys(item.values).length === 0 && item.clearedFields.length === 0;
}

/** Saves the schedule of the given items for a cohort link. Items left out keep their current schedule. */
export async function updateCohortCourseSchedule(cohortId: string, courseId: string, items: TCohortScheduleItem[]) {
  const link = await requireLink(cohortId, courseId);
  const { lessons, exercises } = await listCourseScheduleItems(courseId);
  const lessonIds = new Set(lessons.map((lesson) => lesson.id));
  const exerciseIds = new Set(exercises.map((exercise) => exercise.id));

  const foreignItem = items.find((item) =>
    item.itemType === 'lesson' ? !lessonIds.has(item.itemId) : !exerciseIds.has(item.itemId)
  );
  if (foreignItem) {
    throw new AppError(`${foreignItem.itemType} not found in this course`, ErrorCodes.NOT_FOUND, 404, 'items');
  }

  const inherited = items.filter(isInherit);
  const saved = items.filter((item) => !isInherit(item));

  await db.transaction(async (tx) => {
    await deleteCohortCourseOverrides(
      link.id,
      {
        lessonIds: inherited.filter((item) => item.itemType === 'lesson').map((item) => item.itemId),
        exerciseIds: inherited.filter((item) => item.itemType === 'exercise').map((item) => item.itemId)
      },
      tx
    );

    for (const item of saved) {
      await upsertCohortCourseOverride(toOverrideRow(link.id, item), tx);
    }
  });

  return getCohortCourseSchedule(cohortId, courseId);
}

function shiftTimestamp(value: string | null, shiftDays: number): string | null {
  if (!value) return null;

  return new Date(new Date(value).getTime() + shiftDays * DAY_MS).toISOString();
}

function defaultShiftDays(from: TCohortCourseLink, to: TCohortCourseLink): number {
  if (!from.startsAt || !to.startsAt) return 0;

  return Math.round((new Date(to.startsAt).getTime() - new Date(from.startsAt).getTime()) / DAY_MS);
}

/**
 * Replaces a link's schedule with another cohort's schedule for the same course, moving every date by `shiftDays`
 * (default: the days between the two links' start dates).
 */
export async function shiftCohortCourseSchedule(
  cohortId: string,
  courseId: string,
  data: TShiftCohortSchedule,
  dbClient: DbOrTxClient = db
): Promise<{ copied: number; shiftDays: number }> {
  if (data.fromCohortId === cohortId) {
    throw new AppError('Choose a different cohort to copy from', ErrorCodes.VALIDATION_ERROR, 400, 'fromCohortId');
  }

  if (dbClient === db) {
    return db.transaction((tx) => shiftCohortCourseSchedule(cohortId, courseId, data, tx));
  }

  const target = await requireLink(cohortId, courseId, dbClient);
  const source = await getCohortCourseLink(data.fromCohortId, courseId, dbClient);
  if (!source) {
    throw new AppError('That cohort does not run this course', ErrorCodes.COHORT_NOT_FOUND, 404, 'fromCohortId');
  }

  const shiftDays = data.shiftDays ?? defaultShiftDays(source, target);
  const sourceOverrides = await listCohortCourseOverrides(source.id, dbClient);
  const rows = sourceOverrides.map(({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...row }) => {
    const shifted = Object.fromEntries(SHIFTED_FIELDS.map((field) => [field, shiftTimestamp(row[field], shiftDays)]));

    return { ...row, ...shifted, cohortCourseId: target.id };
  });

  const copied = await replaceCohortCourseOverrides(target.id, rows, dbClient);

  return { copied, shiftDays };
}
