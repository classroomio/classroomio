import * as z from 'zod';

import { BLOCK_CHANGE_SOURCE_VALUES } from '../../constants/lesson-version';
import { ZPublicApiLessonBlockResponse } from './course-lesson-block';

// Response shapes for OpenAPI docs only; handlers don't validate against them.
const timestamp = z.string();
const nullableTimestamp = z.string().nullable();
const contentType = z.enum(['LESSON', 'EXERCISE']);

export const ZPublicApiCourseSectionResponse = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid().nullable(),
  title: z.string().nullable(),
  order: z.number(),
  createdAt: timestamp,
  updatedAt: nullableTimestamp
});

export const ZPublicApiCreateCourseSectionResponse = ZPublicApiCourseSectionResponse.extend({
  movedLessons: z.number().describe('Lessons moved in by moveUngrouped; 0 otherwise'),
  movedExercises: z.number().describe('Exercises moved in by moveUngrouped; 0 otherwise')
});

export const ZPublicApiCourseLessonResponse = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid(),
  sectionId: z.string().uuid().nullable(),
  title: z.string(),
  slug: z.string().nullable(),
  order: z.number(),
  isUnlocked: z.boolean().nullable(),
  public: z.boolean().nullable(),
  lessonAt: nullableTimestamp,
  callUrl: z.string().nullable(),
  teacherId: z.string().uuid().nullable(),
  completionPolicy: z.string(),
  videoWatchThreshold: z.number().nullable(),
  commentsEnabled: z.boolean(),
  readingDensity: z.enum(['compact', 'comfortable', 'spacious']),
  createdAt: nullableTimestamp,
  updatedAt: nullableTimestamp
});

export const ZPublicApiCourseLessonTranslationResponse = z.object({
  id: z.number(),
  lessonId: z.string().uuid().nullable(),
  locale: z.string().nullable(),
  content: z.string().nullable(),
  updatedAt: timestamp
});

const DEPRECATED_CONTENT =
  'Deprecated: derived from `blocks`. Use the blocks endpoints to read and write lesson content.';

export const ZPublicApiCourseLessonDetailResponse = ZPublicApiCourseLessonResponse.extend({
  note: z.string().nullable().describe(DEPRECATED_CONTENT),
  videoUrl: z.string().nullable().describe('Deprecated: always null'),
  slideUrl: z.string().nullable().describe('Deprecated: always null'),
  slides: z.array(z.object({ id: z.string(), src: z.string(), platform: z.string() })).describe(DEPRECATED_CONTENT),
  videos: z
    .array(
      z.object({
        type: z.string(),
        link: z.string().describe('For uploaded videos, a short-lived signed URL'),
        playbackUrl: z
          .string()
          .optional()
          .describe(
            'HLS manifest URL for an uploaded video, playable without cookies or an API key. Give it only to learners you have authorised, and request a new one once playbackUrlExpiresAt passes.'
          ),
        playbackUrlExpiresAt: z.string().optional().describe('When playbackUrl stops working, an ISO 8601 timestamp.'),
        assetId: z.string().optional(),
        fileName: z.string().optional(),
        watchEnforced: z.boolean().optional(),
        metadata: z.record(z.string(), z.unknown()).optional()
      })
    )
    .describe(DEPRECATED_CONTENT),
  documents: z
    .array(
      z.object({
        type: z.string(),
        name: z.string(),
        link: z.string().describe('A short-lived signed URL'),
        size: z.number().optional(),
        assetId: z.string().optional()
      })
    )
    .describe(DEPRECATED_CONTENT),
  translations: z.array(ZPublicApiCourseLessonTranslationResponse).describe(DEPRECATED_CONTENT),
  blocks: z.array(ZPublicApiLessonBlockResponse).describe('The lesson content, in display order')
});

export const ZPublicApiCourseLessonNotifyResponse = z.object({ jobId: z.string() });

export const ZPublicApiCourseLessonHistoryResponse = z.object({
  items: z.array(
    z.object({
      id: z.number().describe('0 for the current content of a lesson with no saved history yet'),
      locale: z.string().nullable(),
      kind: z.enum(['auto', 'manual', 'publish']).nullable(),
      label: z.string().nullable(),
      oldContent: z.string().nullable(),
      newContent: z.string().nullable(),
      timestamp: nullableTimestamp,
      sessionStartedAt: nullableTimestamp,
      editCount: z.number().nullable(),
      isSealed: z.boolean().nullable(),
      authorId: z.string().uuid().nullable(),
      authorName: z.string().nullable(),
      source: z
        .enum(BLOCK_CHANGE_SOURCE_VALUES)
        .describe(
          'Who made the change: editor (a person), assistant, restore, mcp (an AI client) or api (an integration)'
        ),
      clientName: z
        .string()
        .nullable()
        .describe('Name of the AI client or integration that made an mcp or api change, such as Claude or ChatGPT'),
      blockId: z
        .uuid()
        .nullable()
        .describe('The text block this version belongs to; a lesson with several text blocks mixes their versions')
    })
  ),
  nextCursor: z.string().nullable().describe('Pass back as cursor for older versions; null on the last page')
});

export const ZPublicApiCourseLessonCommentResponse = z.object({
  id: z.number(),
  lessonId: z.string().uuid().nullable(),
  groupmemberId: z.string().uuid().nullable().describe('Course member who wrote it'),
  comment: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: nullableTimestamp
});

export const ZPublicApiCourseLessonCommentsResponse = z.object({
  items: z.array(
    ZPublicApiCourseLessonCommentResponse.extend({
      author: z.object({ fullname: z.string().nullable(), avatarUrl: z.string().nullable() }).nullable()
    })
  ),
  total: z.number(),
  nextCursor: z.string().nullable().describe('Pass back as cursor for older comments; null on the last page')
});

export const ZPublicApiReorderCourseContentResponse = z.object({
  updatedSections: z.number(),
  updatedLessons: z.number(),
  updatedExercises: z.number()
});

export const ZPublicApiCourseContentLockResponse = z.object({
  items: z
    .array(z.object({ id: z.string().uuid(), type: contentType, isUnlocked: z.boolean() }))
    .describe('Each item as stored after the change')
});

export const ZPublicApiCourseContentDeleteResponse = z.object({
  items: z.array(z.object({ id: z.string().uuid(), type: contentType })).describe('The lessons and exercises deleted'),
  deletedSubmissions: z.number().describe('Exercise submissions deleted with them'),
  deletedLessonCompletions: z.number().describe('Lesson completions deleted with them')
});
