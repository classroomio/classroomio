import * as z from 'zod';

import { FLASHCARDS_MAX_CARDS, FLASHCARDS_MIN_CARDS, ZFlashcard } from '../block/definitions/flashcards';
import { IMAGE_BLOCK_FITS } from '../block/definitions/image';
import { ZCourseImportDraftExerciseOption, ZCourseImportDraftExerciseQuestion } from '../course-import/course-import';
import { isAllowedHref } from '../shared/safe-href';

/**
 * The migration package: what every source (posted JSON, uploaded package file, Moodle and Common Cartridge
 * converters) becomes before a run. Objects are strict, so a field the package does not define is an error,
 * not silently dropped. Lessons carry no session date or call link by design. `released: false` holds a lesson or
 * exercise back from students whenever a run creates it; runs never change the release of an existing item.
 */

export const MIGRATION_PACKAGE_FORMAT_VERSION = 1;
export const MIGRATION_MEDIA_KINDS = ['video', 'document', 'image'] as const;

const ZSourceId = z.string().trim().min(1).max(255);
/** Capped so orders stay exact integers when later runs append after them. */
const ZOrder = z.number().int().min(1).max(100_000);
const ZCards = z
  .array(ZFlashcard.strict())
  .min(FLASHCARDS_MIN_CARDS)
  .max(FLASHCARDS_MAX_CARDS)
  .refine((cards) => new Set(cards.map((card) => card.id)).size === cards.length, 'Card ids must be unique');
const ZSha256 = z.string().regex(/^[a-f0-9]{64}$/, 'Must be a lowercase hex SHA-256');
const ZHttpsUrl = z.url({ protocol: /^https$/ });
const ZSlug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');
const ZArchivePath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (path) => !path.startsWith('/') && !path.includes('\\') && !path.includes('\0') && !path.split('/').includes('..'),
    'Must be a relative path inside the archive'
  );

const mediaFields = { kind: z.enum(MIGRATION_MEDIA_KINDS), sourceId: ZSourceId.optional(), sha256: ZSha256.optional() };
const ZMediaUrlRef = z.strictObject({ url: ZHttpsUrl, ...mediaFields });
/** `fileName` is the file's real name when the archive stores it under another, as Moodle does. */
const ZMediaArchiveRef = z.strictObject({
  archivePath: ZArchivePath,
  fileName: z.string().min(1).max(255).optional(),
  ...mediaFields
});

function buildPackageSchema(allowArchivePaths: boolean) {
  const ZMediaRef = allowArchivePaths ? z.union([ZMediaUrlRef, ZMediaArchiveRef]) : ZMediaUrlRef;
  const mediaOfKind = (kind: (typeof MIGRATION_MEDIA_KINDS)[number]) =>
    ZMediaRef.refine((media) => media.kind === kind, `Media kind must be ${kind}`);
  const blockFields = { sourceId: ZSourceId.optional() };

  const ZBlock = z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('note'), html: z.string(), ...blockFields }),
    z
      .strictObject({
        type: z.literal('video'),
        link: ZHttpsUrl.refine(isAllowedHref, 'Video link scheme is not allowed').optional(),
        media: mediaOfKind('video').optional(),
        ...blockFields
      })
      .refine((block) => (block.link === undefined) !== (block.media === undefined), {
        message: 'Give either a link or media',
        path: ['link']
      }),
    z.strictObject({
      type: z.literal('document'),
      name: z.string().min(1).max(255),
      media: mediaOfKind('document'),
      ...blockFields
    }),
    z.strictObject({
      type: z.literal('image'),
      media: mediaOfKind('image'),
      alt: z.string().max(300).optional(),
      fit: z.enum(IMAGE_BLOCK_FITS).optional(),
      ...blockFields
    }),
    z.strictObject({ type: z.literal('flashcards'), cards: ZCards, ...blockFields })
  ]);

  const ZSection = z.strictObject({ sourceId: ZSourceId, title: z.string().min(1), order: ZOrder });

  const ZLesson = z.strictObject({
    sourceId: ZSourceId,
    sectionSourceId: ZSourceId.optional(),
    title: z.string().min(1),
    order: ZOrder,
    released: z.boolean().optional(),
    blocks: z.array(ZBlock)
  });

  const ZQuestion = ZCourseImportDraftExerciseQuestion.extend({
    sourceId: ZSourceId,
    order: ZOrder.optional(),
    options: z.array(ZCourseImportDraftExerciseOption.strict()).optional()
  }).strict();

  const ZExercise = z.strictObject({
    sourceId: ZSourceId,
    sectionSourceId: ZSourceId.optional(),
    lessonSourceId: ZSourceId.optional(),
    title: z.string().min(1),
    description: z.string().optional(),
    order: ZOrder,
    released: z.boolean().optional(),
    questions: z.array(ZQuestion)
  });

  const ZCourse = z.strictObject({
    sourceId: ZSourceId,
    title: z.string().min(1),
    description: z.string(),
    overview: z.string().optional(),
    slug: ZSlug.optional(),
    tags: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
    isPublished: z.boolean().optional(),
    isPrivate: z.boolean().optional(),
    bannerImage: mediaOfKind('image').optional(),
    sections: z.array(ZSection),
    lessons: z.array(ZLesson),
    exercises: z.array(ZExercise)
  });

  const ZStudent = z.strictObject({
    sourceId: ZSourceId,
    email: z.email(),
    name: z.string().min(1).max(255).optional(),
    enrollments: z.array(z.strictObject({ courseSourceId: ZSourceId }))
  });

  const ZSkipped = z.strictObject({
    kind: z.string().min(1).max(64),
    reason: z.string().min(1),
    courseSourceId: ZSourceId.optional(),
    sourceId: ZSourceId.optional(),
    title: z.string().optional()
  });

  return z
    .strictObject({
      formatVersion: z.literal(MIGRATION_PACKAGE_FORMAT_VERSION),
      source: z.strictObject({
        system: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .refine((system) => system !== 'upload', 'upload is reserved for files still being analyzed'),
        label: z.string().max(255).optional()
      }),
      courses: z.array(ZCourse),
      ...(allowArchivePaths ? { warnings: z.array(z.string().min(1).max(500)).max(100).optional() } : {}),
      students: z.array(ZStudent).default([]),
      skipped: z.array(ZSkipped).default([])
    })
    .superRefine(checkPackageReferences);
}

type TPackageShape = {
  courses: Array<{
    sourceId: string;
    tags?: string[];
    bannerImage?: TMediaShape;
    sections: Array<{ sourceId: string; order: number }>;
    lessons: Array<{
      sourceId: string;
      sectionSourceId?: string;
      order: number;
      blocks: Array<{ sourceId?: string; media?: TMediaShape }>;
    }>;
    exercises: Array<{
      sourceId: string;
      sectionSourceId?: string;
      lessonSourceId?: string;
      order: number;
      questions: Array<{ sourceId: string }>;
    }>;
  }>;
  students: Array<{ sourceId: string; email: string; enrollments: Array<{ courseSourceId: string }> }>;
};
type TMediaShape = { sourceId?: string; url?: string; archivePath?: string };

/** Cross-checks one schema cannot express: references resolve, ids and emails are unique, orders are valid. */
function checkPackageReferences(value: TPackageShape, ctx: z.RefinementCtx) {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  const seen = new Map<string, Set<string>>();
  const unique = (kind: string, id: string, path: (string | number)[]) => {
    const ids = seen.get(kind) ?? new Set<string>();
    if (ids.has(id)) issue(path, `Duplicate ${kind} sourceId "${id}"`);
    ids.add(id);
    seen.set(kind, ids);
  };
  const lessonIds = new Set(value.courses.flatMap((course) => course.lessons.map((lesson) => lesson.sourceId)));
  const mediaLocations = new Map<string, string>();
  const checkMedia = (media: TMediaShape | undefined, path: (string | number)[]) => {
    if (!media?.sourceId) return;
    const location = media.url ?? `archive:${media.archivePath}`;
    const previous = mediaLocations.get(media.sourceId);
    if (previous !== undefined && previous !== location) {
      issue([...path, 'sourceId'], `Media sourceId "${media.sourceId}" points at two different files`);
    }
    mediaLocations.set(media.sourceId, location);
  };

  value.courses.forEach((course, courseIndex) => {
    const at = (...path: (string | number)[]) => ['courses', courseIndex, ...path];
    unique('course', course.sourceId, at('sourceId'));
    checkMedia(course.bannerImage, at('bannerImage'));

    const tagKeys = new Set<string>();
    course.tags?.forEach((tag, index) => {
      const key = tag.trim().toLowerCase();
      if (tagKeys.has(key)) issue(at('tags', index), 'Tags must be unique');
      tagKeys.add(key);
    });

    const sectionIds = new Set(course.sections.map((section) => section.sourceId));
    const lessonSections = new Map(course.lessons.map((lesson) => [lesson.sourceId, lesson.sectionSourceId]));
    course.sections.forEach((section, index) => unique('section', section.sourceId, at('sections', index, 'sourceId')));

    const orderKeys = new Set<string>();
    const uniqueOrder = (parent: string, order: number, path: (string | number)[]) => {
      const key = `${parent}:${order}`;
      if (orderKeys.has(key)) issue(path, 'Two items share this order');
      orderKeys.add(key);
    };

    course.lessons.forEach((lesson, index) => {
      unique('lesson', lesson.sourceId, at('lessons', index, 'sourceId'));
      if (lesson.sectionSourceId) {
        if (!sectionIds.has(lesson.sectionSourceId)) {
          issue(at('lessons', index, 'sectionSourceId'), 'Must reference a section in this course');
        }
        uniqueOrder(`section-lessons:${lesson.sectionSourceId}`, lesson.order, at('lessons', index, 'order'));
      }
      lesson.blocks.forEach((block, blockIndex) => {
        if (block.sourceId) {
          const path = at('lessons', index, 'blocks', blockIndex, 'sourceId');
          unique('block', block.sourceId, path);
          const positional = /^(.*)#\d+$/.exec(block.sourceId);
          if (positional && lessonIds.has(positional[1]!)) {
            issue(path, 'Must not be a lesson sourceId followed by #number, which names blocks without a sourceId');
          }
        }
        checkMedia(block.media, at('lessons', index, 'blocks', blockIndex, 'media'));
      });
    });

    course.exercises.forEach((exercise, index) => {
      const path = at('exercises', index);
      unique('exercise', exercise.sourceId, [...path, 'sourceId']);
      if (exercise.sectionSourceId && !sectionIds.has(exercise.sectionSourceId)) {
        issue([...path, 'sectionSourceId'], 'Must reference a section in this course');
      }
      if (exercise.lessonSourceId) {
        if (!lessonSections.has(exercise.lessonSourceId)) {
          issue([...path, 'lessonSourceId'], 'Must reference a lesson in this course');
        } else if (
          exercise.sectionSourceId &&
          lessonSections.get(exercise.lessonSourceId) !== exercise.sectionSourceId
        ) {
          issue([...path, 'sectionSourceId'], 'Must match the section of the referenced lesson');
        }
        uniqueOrder(`lesson-exercises:${exercise.lessonSourceId}`, exercise.order, [...path, 'order']);
      } else if (exercise.sectionSourceId) {
        uniqueOrder(`section-exercises:${exercise.sectionSourceId}`, exercise.order, [...path, 'order']);
      }
      exercise.questions.forEach((question, questionIndex) =>
        unique('question', question.sourceId, [...path, 'questions', questionIndex, 'sourceId'])
      );
    });

    const rootOrders = [
      ...course.sections.map((section) => section.order),
      ...course.lessons.filter((lesson) => !lesson.sectionSourceId).map((lesson) => lesson.order),
      ...course.exercises
        .filter((exercise) => !exercise.sectionSourceId && !exercise.lessonSourceId)
        .map((exercise) => exercise.order)
    ].sort((left, right) => left - right);
    if (rootOrders.some((order, index) => order !== index + 1)) {
      issue(
        at('sections'),
        'Top-level orders (sections, lessons without a section, and exercises with neither) must be 1, 2, 3, ...'
      );
    }
  });

  const courseIds = new Set(value.courses.map((course) => course.sourceId));
  const emails = new Set<string>();
  value.students.forEach((student, index) => {
    unique('student', student.sourceId, ['students', index, 'sourceId']);
    const email = student.email.trim().toLowerCase();
    if (emails.has(email)) issue(['students', index, 'email'], 'Duplicate student email');
    emails.add(email);

    const enrolled = new Set<string>();
    student.enrollments.forEach((enrollment, enrollmentIndex) => {
      const path = ['students', index, 'enrollments', enrollmentIndex, 'courseSourceId'];
      if (!courseIds.has(enrollment.courseSourceId)) issue(path, 'Must reference a course in this package');
      if (enrolled.has(enrollment.courseSourceId)) issue(path, 'Duplicate enrollment');
      enrolled.add(enrollment.courseSourceId);
    });
  });
}

/** A package as posted by a customer: media are https URLs only. */
export const ZMigrationPackage = buildPackageSchema(false);
export type TMigrationPackage = z.infer<typeof ZMigrationPackage>;

/** A package produced by our converters: media may also be files inside the uploaded archive. */
export const ZMigrationConvertedPackage = buildPackageSchema(true);
export type TMigrationConvertedPackage = z.infer<typeof ZMigrationConvertedPackage>;

export type TMigrationPackageIssue = { path: string; message: string };

type TIssueLike = { message: string; path?: ReadonlyArray<PropertyKey | { key: PropertyKey }> };

/** Validation issues as `courses[2].lessons[5].blocks[0].url`-style paths. */
export function formatMigrationPackageIssues(error: { issues: ReadonlyArray<TIssueLike> }): TMigrationPackageIssue[] {
  return error.issues.map((issue) => ({
    path: (issue.path ?? []).reduce<string>((path, segment) => {
      const key = typeof segment === 'object' && segment !== null ? segment.key : segment;
      return typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${String(key)}` : String(key);
    }, ''),
    message: issue.message
  }));
}
