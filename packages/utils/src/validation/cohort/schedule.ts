import * as z from 'zod';

import { ZLessonRecordingUrl, ZLessonSessionDurationMinutes } from '../lesson/lesson';

export const COHORT_LESSON_SCHEDULE_FIELDS = [
  'lessonAt',
  'callUrl',
  'recordingUrl',
  'sessionDurationMinutes',
  'isUnlocked',
  'unlockAt'
] as const;
export type TCohortLessonScheduleField = (typeof COHORT_LESSON_SCHEDULE_FIELDS)[number];

export const COHORT_EXERCISE_SCHEDULE_FIELDS = ['dueBy', 'isUnlocked', 'unlockAt'] as const;
export type TCohortExerciseScheduleField = (typeof COHORT_EXERCISE_SCHEDULE_FIELDS)[number];

const ZScheduleTimestamp = z.string().datetime({ offset: true });
const ZCallUrl = z.url({ protocol: /^https?$/, message: 'Call link must be an http(s) URL' });

const ZLessonScheduleValues = z
  .object({
    lessonAt: ZScheduleTimestamp,
    callUrl: ZCallUrl,
    recordingUrl: ZLessonRecordingUrl,
    sessionDurationMinutes: ZLessonSessionDurationMinutes,
    isUnlocked: z.boolean(),
    unlockAt: ZScheduleTimestamp
  })
  .partial()
  .strict();

const ZExerciseScheduleValues = z
  .object({
    dueBy: ZScheduleTimestamp,
    isUnlocked: z.boolean(),
    unlockAt: ZScheduleTimestamp
  })
  .partial()
  .strict();

/**
 * One item's schedule in a cohort. A field in `values` is Set, a field in `clearedFields` is Cleared, and a field in
 * neither inherits the course's value. Sending an item with neither removes its override.
 */
export const ZCohortScheduleItem = z
  .discriminatedUnion('itemType', [
    z.object({
      itemType: z.literal('lesson'),
      itemId: z.string().uuid(),
      values: ZLessonScheduleValues.default({}),
      clearedFields: z.array(z.enum(COHORT_LESSON_SCHEDULE_FIELDS)).default([])
    }),
    z.object({
      itemType: z.literal('exercise'),
      itemId: z.string().uuid(),
      values: ZExerciseScheduleValues.default({}),
      clearedFields: z.array(z.enum(COHORT_EXERCISE_SCHEDULE_FIELDS)).default([])
    })
  ])
  .refine((item) => !item.clearedFields.some((field) => field in item.values), {
    message: 'A field cannot be both set and cleared',
    path: ['clearedFields']
  });
export type TCohortScheduleItem = z.infer<typeof ZCohortScheduleItem>;

export const ZUpdateCohortSchedule = z.object({
  items: z.array(ZCohortScheduleItem).min(1).max(500)
});
export type TUpdateCohortSchedule = z.infer<typeof ZUpdateCohortSchedule>;

export const ZShiftCohortSchedule = z.object({
  fromCohortId: z.string().uuid(),
  shiftDays: z.number().int().min(-3650).max(3650).optional()
});
export type TShiftCohortSchedule = z.infer<typeof ZShiftCohortSchedule>;
