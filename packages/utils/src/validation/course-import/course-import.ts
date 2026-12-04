import * as z from 'zod';

import { COURSE_IMPORT_REFERENCE_TYPES, COURSE_IMPORT_SOURCE_TYPES } from '../../constants/course-import';
import { ZComplianceSettings, ZCourseMetadata } from '../course/course';
import { ZCourseType, ZCourseFormat } from '../course/course-type';
import { ZExerciseQuestionTypeId } from '../exercise/exercise';
import { ZBlockDraft } from '../block/block';
import { HTML_BLOCK_MAX_HEIGHT, HTML_BLOCK_MIN_HEIGHT, ZHtmlPageCreate } from '../block/definitions/html';
import { ZLessonVideoItem } from '../lesson/lesson';

const ZSupportedLocale = z.enum(['en', 'hi', 'fr', 'pt', 'de', 'vi', 'ru', 'es', 'pl', 'da', 'tr', 'it', 'ja']);
const LESSON_BODY_HTML_DESCRIPTION =
  'Lesson body HTML, without the title. Start headings at h3; h1 and h2 are not allowed.';
const TOP_LEVEL_ORDER_DESCRIPTION =
  'Top-level position. Sections, lessons without a section, and exercises with neither a section nor a lesson share one contiguous 1-based sequence.';

export const ZCourseImportWarning = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(['info', 'warning', 'error'])
});
export type TCourseImportWarning = z.infer<typeof ZCourseImportWarning>;

/**
 * A warning of a draft the course builder writes, which also names the block it is about. Never part of the public API:
 * a draft parsed with `ZCourseImportDraftPayload` keeps only the fields of `ZCourseImportWarning`.
 */
export const ZCourseImportDraftWarning = ZCourseImportWarning.extend({
  /** The block a warning is about, as `<block type>` or `<block type>:<page kind>`. */
  blockType: z.string().min(1).optional(),
  entriesLeftOut: z.number().int().min(1).optional()
});
export type TCourseImportDraftWarning = z.infer<typeof ZCourseImportDraftWarning>;

export const ZCourseImportSourceReference = z.object({
  type: z.enum(COURSE_IMPORT_REFERENCE_TYPES),
  label: z.string().min(1),
  pageStart: z.number().int().min(1).optional(),
  pageEnd: z.number().int().min(1).optional()
});
export type TCourseImportSourceReference = z.infer<typeof ZCourseImportSourceReference>;

export const ZCourseImportDraftCourse = z
  .object({
    title: z.string().min(1),
    description: z.string().min(1),
    type: ZCourseType,
    format: ZCourseFormat.optional(),
    locale: ZSupportedLocale.default('en'),
    metadata: ZCourseMetadata.optional(),
    compliance: ZComplianceSettings.optional()
  })
  .refine((data) => data.type !== 'COMPLIANCE' || data.compliance !== undefined, {
    message: 'Compliance settings are required for COMPLIANCE courses',
    path: ['compliance']
  });
export type TCourseImportDraftCourse = z.infer<typeof ZCourseImportDraftCourse>;

export const ZCourseImportDraftSection = z.object({
  externalId: z.string().min(1),
  title: z.string().min(1),
  order: z.number().int().min(1).describe(TOP_LEVEL_ORDER_DESCRIPTION)
});
export type TCourseImportDraftSection = z.infer<typeof ZCourseImportDraftSection>;

export const ZCourseImportDraftLesson = z.object({
  externalId: z.string().min(1),
  sectionExternalId: z
    .string()
    .min(1)
    .optional()
    .describe('Section the lesson belongs to. Omit it for a lesson that sits at the top level of the course.'),
  title: z.string().min(1),
  order: z
    .number()
    .int()
    .min(1)
    .describe(
      'Position in the section, from 1; a lesson without one uses the top-level order shared with sections and exercises.'
    ),
  isUnlocked: z.boolean().optional(),
  public: z.boolean().optional(),
  videos: z
    .array(ZLessonVideoItem)
    .optional()
    .describe(
      'Videos as { type, link }. Add youtube, vimeo or generic links; keep existing upload and google_drive entries unchanged.'
    )
});
export type TCourseImportDraftLesson = z.infer<typeof ZCourseImportDraftLesson>;

/**
 * An HTML page the draft carries as markup, such as a course builder practice page: publishing stores it as an
 * organisation asset and creates an HTML block for it, never required.
 */
export const ZCourseImportDraftHtmlPage = z.object({
  type: z.literal('html'),
  page: ZHtmlPageCreate.extend({ height: z.number().int().min(HTML_BLOCK_MIN_HEIGHT).max(HTML_BLOCK_MAX_HEIGHT) })
});
export type TCourseImportDraftHtmlPage = z.infer<typeof ZCourseImportDraftHtmlPage>;

export const ZCourseImportDraftBlock = z.union([ZCourseImportDraftHtmlPage, ZBlockDraft]);
export type TCourseImportDraftBlock = z.infer<typeof ZCourseImportDraftBlock>;

/**
 * A draft lesson that also lists its content as ordered blocks. Only drafts the platform writes itself (the course
 * builder) carry blocks: on a new lesson they are created in order and replace its lesson language body and videos,
 * and a lesson that already exists ignores them. The public API's draft schema leaves them out, because a course's
 * structure is read back without its blocks.
 */
export const ZCourseImportDraftLessonWithBlocks = ZCourseImportDraftLesson.extend({
  blocks: z.array(ZCourseImportDraftBlock).optional()
});
export type TCourseImportDraftLessonWithBlocks = z.infer<typeof ZCourseImportDraftLessonWithBlocks>;

export const ZCourseImportDraftLessonLanguage = z.object({
  lessonExternalId: z.string().min(1),
  locale: ZSupportedLocale,
  content: z.string().min(1).describe(LESSON_BODY_HTML_DESCRIPTION)
});
export type TCourseImportDraftLessonLanguage = z.infer<typeof ZCourseImportDraftLessonLanguage>;

export const ZCourseImportDraftExerciseOption = z.object({
  label: z.string().min(1),
  isCorrect: z.boolean(),
  settings: z.record(z.string(), z.unknown()).optional()
});
export type TCourseImportDraftExerciseOption = z.infer<typeof ZCourseImportDraftExerciseOption>;

export const ZCourseImportDraftExerciseQuestion = z.object({
  question: z.string().min(1),
  questionTypeId: ZExerciseQuestionTypeId.optional(),
  points: z.number().int().min(1),
  order: z.number().int().min(1).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  options: z.array(ZCourseImportDraftExerciseOption).optional()
});
export type TCourseImportDraftExerciseQuestion = z.infer<typeof ZCourseImportDraftExerciseQuestion>;

export const ZCourseImportDraftExercise = z.object({
  externalId: z.string().min(1),
  lessonExternalId: z.string().min(1).optional(),
  sectionExternalId: z.string().min(1).optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  order: z
    .number()
    .int()
    .min(1)
    .describe(
      'Position in its section or lesson, from 1; with neither, the top-level order shared with sections and lessons.'
    ),
  dueBy: z.string().optional(),
  questions: z.array(ZCourseImportDraftExerciseQuestion).optional()
});
export type TCourseImportDraftExercise = z.infer<typeof ZCourseImportDraftExercise>;

export type TCourseImportDraftRootEntry = {
  kind: 'section' | 'lesson' | 'exercise';
  externalId: string;
  order: number;
};

type DraftOutline = {
  sections: TCourseImportDraftSection[];
  lessons: TCourseImportDraftLesson[];
  exercises?: TCourseImportDraftExercise[];
};

function isContiguousSequence(orders: number[]) {
  return [...orders].sort((left, right) => left - right).every((order, index) => order === index + 1);
}

function draftRootEntries(draft: DraftOutline) {
  const sections = draft.sections.map((section) => ({
    kind: 'section' as const,
    externalId: section.externalId,
    order: section.order
  }));
  const lessons = draft.lessons
    .filter((lesson) => !lesson.sectionExternalId)
    .map((lesson) => ({ kind: 'lesson' as const, externalId: lesson.externalId, order: lesson.order }));
  const exercises = (draft.exercises ?? [])
    .filter((exercise) => !exercise.sectionExternalId && !exercise.lessonExternalId)
    .map((exercise) => ({ kind: 'exercise' as const, externalId: exercise.externalId, order: exercise.order }));

  return { sections, lessons, exercises };
}

/**
 * Top-level entries of a draft with their course order, or null when the orders are not a valid sequence.
 * Drafts that number sections and top-level exercises separately (and have no top-level lessons) place the exercises after the sections.
 */
export function getDraftRootEntries(draft: DraftOutline): TCourseImportDraftRootEntry[] | null {
  const { sections, lessons, exercises } = draftRootEntries(draft);
  const combined = [...sections, ...lessons, ...exercises];
  if (isContiguousSequence(combined.map((entry) => entry.order))) {
    return combined.sort((left, right) => left.order - right.order);
  }

  const isSeparatelyNumbered =
    lessons.length === 0 &&
    isContiguousSequence(sections.map((entry) => entry.order)) &&
    isContiguousSequence(exercises.map((entry) => entry.order));
  if (!isSeparatelyNumbered) return null;

  const placedExercises = exercises.map((entry) => ({ ...entry, order: sections.length + entry.order }));

  return [...sections, ...placedExercises].sort((left, right) => left.order - right.order);
}

export const ZCourseImportDraftActivity = z.object({
  existingActivityId: z.string().uuid(),
  sectionExternalId: z.string().min(1),
  order: z.number().int().min(1)
});
export type TCourseImportDraftActivity = z.infer<typeof ZCourseImportDraftActivity>;

const ZCourseImportDraftPayloadBase = z.object({
  course: ZCourseImportDraftCourse,
  tags: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  sections: z.array(ZCourseImportDraftSection).default([]),
  lessons: z.array(ZCourseImportDraftLesson),
  lessonLanguages: z.array(ZCourseImportDraftLessonLanguage),
  exercises: z.array(ZCourseImportDraftExercise).optional(),
  activities: z.array(ZCourseImportDraftActivity).optional(),
  sourceReferences: z.array(ZCourseImportSourceReference).optional(),
  warnings: z.array(ZCourseImportWarning).default([])
});

function refineDraftPayload(value: z.infer<typeof ZCourseImportDraftPayloadBase>, ctx: z.RefinementCtx) {
  const normalizedTags = new Set<string>();
  value.tags.forEach((tag, index) => {
    const tagKey = tag.trim().toLowerCase();
    if (normalizedTags.has(tagKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tags', index],
        message: 'Draft tags must be unique'
      });
    }
    normalizedTags.add(tagKey);
  });

  const sectionIds = new Set<string>();
  value.sections.forEach((section, index) => {
    if (sectionIds.has(section.externalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sections', index, 'externalId'],
        message: 'Section externalId must be unique'
      });
    }
    sectionIds.add(section.externalId);
  });

  if (!getDraftRootEntries(value)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sections'],
      message:
        'Top-level orders (sections, lessons without a section, and exercises with neither) must be a contiguous 1-based sequence (1, 2, 3, ...)'
    });
  }

  const lessonIds = new Set<string>();
  value.lessons.forEach((lesson, index) => {
    if (lessonIds.has(lesson.externalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lessons', index, 'externalId'],
        message: 'Lesson externalId must be unique'
      });
    }
    lessonIds.add(lesson.externalId);

    if (lesson.sectionExternalId && !sectionIds.has(lesson.sectionExternalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lessons', index, 'sectionExternalId'],
        message: 'Lesson sectionExternalId must reference an existing section'
      });
    }
  });

  const lessonsBySection = new Map<string, number[]>();
  for (const lesson of value.lessons) {
    if (!lesson.sectionExternalId) continue;

    const orders = lessonsBySection.get(lesson.sectionExternalId) ?? [];
    orders.push(lesson.order);
    lessonsBySection.set(lesson.sectionExternalId, orders);
  }
  for (const [, orders] of lessonsBySection) {
    const sorted = [...orders].sort((a, b) => a - b);
    if (sorted.some((order, index) => index > 0 && order === sorted[index - 1])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lessons'],
        message: 'Lesson orders within a section must be unique'
      });
    }
  }

  value.lessonLanguages.forEach((lessonLanguage, index) => {
    if (!lessonIds.has(lessonLanguage.lessonExternalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lessonLanguages', index, 'lessonExternalId'],
        message: 'Lesson language must reference an existing lesson'
      });
    }
  });

  const exerciseIds = new Set<string>();
  value.exercises?.forEach((exercise, index) => {
    if (exerciseIds.has(exercise.externalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['exercises', index, 'externalId'],
        message: 'Exercise externalId must be unique'
      });
    }
    exerciseIds.add(exercise.externalId);

    if (exercise.lessonExternalId && !lessonIds.has(exercise.lessonExternalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['exercises', index, 'lessonExternalId'],
        message: 'Exercise lessonExternalId must reference an existing lesson'
      });
    }

    if (exercise.sectionExternalId && !sectionIds.has(exercise.sectionExternalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['exercises', index, 'sectionExternalId'],
        message: 'Exercise sectionExternalId must reference an existing section'
      });
    }
  });

  const activityIds = new Set<string>();
  value.activities?.forEach((activity, index) => {
    if (activityIds.has(activity.existingActivityId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['activities', index, 'existingActivityId'],
        message: 'Activity must not be referenced more than once'
      });
    }
    activityIds.add(activity.existingActivityId);

    if (!sectionIds.has(activity.sectionExternalId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['activities', index, 'sectionExternalId'],
        message: 'Activity sectionExternalId must reference an existing section'
      });
    }
  });

  const activityCount = value.activities?.length ?? 0;
  if (value.lessons.length === 0 && activityCount === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['lessons'],
      message: 'Draft must contain at least one lesson or reference at least one activity'
    });
  }

  if (value.lessons.length > 0 && value.lessonLanguages.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['lessonLanguages'],
      message: 'Draft lessons require at least one lesson language'
    });
  }

  if (value.exercises) {
    const lessonsByExternalId = new Map(value.lessons.map((l) => [l.externalId, l]));
    const exercisesByGroup = new Map<string, number[]>();
    for (const exercise of value.exercises) {
      if (!exercise.sectionExternalId && !exercise.lessonExternalId) continue;

      let groupKey = exercise.sectionExternalId ?? '';
      if (exercise.lessonExternalId) {
        const parentLesson = lessonsByExternalId.get(exercise.lessonExternalId);
        groupKey = parentLesson?.sectionExternalId ?? exercise.lessonExternalId;
      }
      const orders = exercisesByGroup.get(groupKey) ?? [];
      orders.push(exercise.order);
      exercisesByGroup.set(groupKey, orders);
    }
    for (const [, orders] of exercisesByGroup) {
      const sorted = [...orders].sort((a, b) => a - b);
      if (sorted.some((order, index) => index > 0 && order === sorted[index - 1])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['exercises'],
          message: 'Exercise orders within a group must be unique'
        });
      }
    }
  }

  const sharedOrdersBySection = new Map<
    string,
    { section: string; orders: number[]; ordersByType: Map<string, number[]> }
  >();
  const pushSharedOrder = (sectionExternalId: string | undefined, order: number, type: string) => {
    if (!sectionExternalId || !sectionIds.has(sectionExternalId)) {
      return;
    }

    const entry = sharedOrdersBySection.get(sectionExternalId) ?? {
      section: sectionExternalId,
      orders: [],
      ordersByType: new Map<string, number[]>()
    };
    entry.orders.push(order);
    const typeOrders = entry.ordersByType.get(type) ?? [];
    typeOrders.push(order);
    entry.ordersByType.set(type, typeOrders);
    sharedOrdersBySection.set(sectionExternalId, entry);
  };
  const sectionOfLesson = new Map(value.lessons.map((lesson) => [lesson.externalId, lesson.sectionExternalId]));
  for (const lesson of value.lessons) {
    pushSharedOrder(lesson.sectionExternalId, lesson.order, 'lesson');
  }
  for (const exercise of value.exercises ?? []) {
    const sectionExternalId = exercise.lessonExternalId
      ? sectionOfLesson.get(exercise.lessonExternalId)
      : exercise.sectionExternalId;
    pushSharedOrder(sectionExternalId, exercise.order, 'exercise');
  }
  for (const activity of value.activities ?? []) {
    pushSharedOrder(activity.sectionExternalId, activity.order, 'activity');
  }
  for (const { section, orders, ordersByType } of sharedOrdersBySection.values()) {
    const sorted = [...orders].sort((a, b) => a - b);
    if (sorted.some((order, i) => order > i + 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['activities'],
        message: `Content orders in section "${section}" must not leave gaps across lessons, exercises and activities`
      });
    }

    for (const [type, typeOrders] of ordersByType) {
      const uniqueOrders = new Set(typeOrders);
      if (uniqueOrders.size !== typeOrders.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['activities'],
          message: `Content orders in section "${section}" must be unique per ${type}`
        });
      }
    }
  }
}

export const ZCourseImportDraftPayload = ZCourseImportDraftPayloadBase.superRefine(refineDraftPayload);
export type TCourseImportDraftPayload = z.infer<typeof ZCourseImportDraftPayload>;

/** A draft whose lessons may list blocks; see `ZCourseImportDraftLessonWithBlocks`. Never part of the public API. */
export const ZCourseImportDraftPayloadWithBlocks = ZCourseImportDraftPayloadBase.extend({
  lessons: z.array(ZCourseImportDraftLessonWithBlocks).min(1),
  warnings: z.array(ZCourseImportDraftWarning).default([])
}).superRefine(refineDraftPayload);
export type TCourseImportDraftPayloadWithBlocks = z.infer<typeof ZCourseImportDraftPayloadWithBlocks>;

export const ZCourseImportDraftCreate = z.object({
  sourceType: z.enum(COURSE_IMPORT_SOURCE_TYPES),
  idempotencyKey: z.string().min(1).optional(),
  summary: z.record(z.string(), z.unknown()).optional(),
  sourceArtifacts: z.array(z.record(z.string(), z.unknown())).optional(),
  draft: ZCourseImportDraftPayload
});
export type TCourseImportDraftCreate = z.infer<typeof ZCourseImportDraftCreate>;

export const ZCourseImportCourseParam = z.object({
  courseId: z.string().min(1)
});
export type TCourseImportCourseParam = z.infer<typeof ZCourseImportCourseParam>;

export const ZCourseImportDraftPublishBase = z.object({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  type: ZCourseType.optional(),
  metadata: ZCourseMetadata.optional(),
  compliance: ZComplianceSettings.optional(),
  bannerImageUrl: z.string().url().optional(),
  bannerImageQuery: z.string().min(1).max(120).optional(),
  generateBannerImage: z.boolean().optional()
});

export const ZCourseImportDraftPublishToCourseBase = ZCourseImportDraftPublishBase.extend({
  courseId: z.string().min(1),
  syncMode: z.enum(['merge', 'replace']).default('merge')
});

export const ZCourseImportDraftPublishToCourse = ZCourseImportDraftPublishToCourseBase.refine(
  (data) => data.type !== 'COMPLIANCE' || data.compliance !== undefined,
  {
    message: 'Compliance settings are required for COMPLIANCE courses',
    path: ['compliance']
  }
);
export type TCourseImportDraftPublishToCourse = z.infer<typeof ZCourseImportDraftPublishToCourse>;
