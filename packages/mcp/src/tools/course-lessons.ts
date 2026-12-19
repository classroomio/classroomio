import {
  ZPublicApiAttachLessonBlock,
  ZPublicApiCreateLessonBlock,
  ZPublicApiDuplicateLessonBlock,
  ZPublicApiLessonBlockLocaleParam,
  ZPublicApiLessonBlockParam,
  ZPublicApiLessonPlacementParam,
  ZPublicApiMoveLessonPlacement,
  ZPublicApiSetLessonBlockLocale,
  ZPublicApiUpdateLessonBlock,
  ZPublicApiUpdateLessonPlacement,
  ZPublicApiForceQuery,
  ZPublicApiCourseLessonCommentParam,
  ZPublicApiCourseLessonCommentsQuery,
  ZPublicApiCourseLessonHistoryQuery,
  ZPublicApiCourseLessonParam,
  ZPublicApiCourseLessonTranslationParam,
  ZPublicApiCourseLessonTranslationsQuery,
  ZPublicApiCourseLessonsQuery,
  ZPublicApiCourseParam,
  ZPublicApiCreateCourseLessonComment,
  ZPublicApiLessonVideoBody,
  ZPublicApiLessonVideoQuery,
  ZPublicApiSetCourseLessonTranslation,
  ZPublicApiUpdateCourseLessonComment
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false };

const COURSE_TEAM_RULE = 'the API key creator must be a course tutor/admin or an org admin';
const CURSOR_NOTE = 'Pass nextCursor back as cursor for the next page.';

export const ZListCourseLessonsToolInput = ZPublicApiCourseLessonsQuery.extend({
  courseId: ZPublicApiCourseParam.shape.courseId
});
export const ZCourseLessonToolInput = ZPublicApiCourseLessonParam;
export const ZDeleteCourseLessonToolInput = ZPublicApiCourseLessonParam.extend(ZPublicApiForceQuery.shape);
export const ZListCourseLessonTranslationsToolInput = ZPublicApiCourseLessonParam.extend(
  ZPublicApiCourseLessonTranslationsQuery.shape
);
export const ZSetCourseLessonTranslationToolInput = ZPublicApiSetCourseLessonTranslation.extend(
  ZPublicApiCourseLessonTranslationParam.shape
);
export const ZListCourseLessonHistoryToolInput = ZPublicApiCourseLessonParam.extend(
  ZPublicApiCourseLessonHistoryQuery.shape
);
export const ZListCourseLessonCommentsToolInput = ZPublicApiCourseLessonParam.extend(
  ZPublicApiCourseLessonCommentsQuery.shape
);
export const ZCreateCourseLessonCommentToolInput = ZPublicApiCreateCourseLessonComment.extend(
  ZPublicApiCourseLessonParam.shape
);
export const ZUpdateCourseLessonCommentToolInput = ZPublicApiUpdateCourseLessonComment.extend(
  ZPublicApiCourseLessonCommentParam.shape
);
export const ZDeleteCourseLessonCommentToolInput = ZPublicApiCourseLessonCommentParam;

export const ZLessonVideoToolInput = ZPublicApiLessonVideoQuery.omit({ stream: true }).extend({
  courseId: ZPublicApiCourseParam.shape.courseId,
  lessonId: ZPublicApiCourseLessonParam.shape.lessonId
});

export const ZExplainLessonVideoToolInput = ZLessonVideoToolInput.extend(ZPublicApiLessonVideoBody.shape);

export const ZCreateLessonBlockToolInput = ZPublicApiCourseLessonParam.extend({
  block: ZPublicApiCreateLessonBlock.describe('The block to add')
});
export const ZLessonHtmlPageToolInput = ZPublicApiLessonBlockParam;
export const ZAttachLessonBlockToolInput = ZPublicApiAttachLessonBlock.extend(ZPublicApiCourseLessonParam.shape);
export const ZUpdateLessonBlockToolInput = ZPublicApiUpdateLessonBlock.extend(ZPublicApiLessonBlockParam.shape);
export const ZSetLessonBlockLocaleToolInput = ZPublicApiSetLessonBlockLocale.extend(
  ZPublicApiLessonBlockLocaleParam.shape
);
export const ZUpdateLessonPlacementToolInput = ZPublicApiUpdateLessonPlacement.extend(
  ZPublicApiLessonPlacementParam.shape
);
export const ZMoveLessonPlacementToolInput = ZPublicApiMoveLessonPlacement.extend(ZPublicApiLessonPlacementParam.shape);
export const ZRemoveLessonPlacementToolInput = ZPublicApiLessonPlacementParam;
export const ZDuplicateLessonBlockToolInput = ZPublicApiDuplicateLessonBlock.extend(ZPublicApiLessonBlockParam.shape);

const shape = (schema: { shape: unknown }) => schema.shape as unknown as ZodRawShapeCompat;

export function registerCourseLessonTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_course_lessons',
    `List a live course's lessons in order, without their content; ${COURSE_TEAM_RULE}.`,
    shape(ZListCourseLessonsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, ...query } = ZListCourseLessonsToolInput.parse(args);
      return jsonContent(await apiClient.listCourseLessons(courseId, query));
    }
  );

  server.tool(
    'get_course_lesson',
    `Get one lesson with its blocks and the legacy note, slides, videos, documents and translations derived from them. An uploaded video that has finished encoding carries a playbackUrl, an HLS manifest URL valid for 4 hours that a player can load without cookies; ${COURSE_TEAM_RULE}.`,
    shape(ZCourseLessonToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId } = ZCourseLessonToolInput.parse(args);
      return jsonContent(await apiClient.getCourseLesson(courseId, lessonId));
    }
  );

  server.tool(
    'list_lesson_blocks',
    `List a lesson's content blocks of every type in display order, with each block's data, version and where it is reused. An HTML block's data holds a reference to its page, not the source: read the source with get_lesson_html_page; ${COURSE_TEAM_RULE}. Prefer this over get_course_lesson for lesson content.`,
    shape(ZCourseLessonToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId } = ZCourseLessonToolInput.parse(args);
      return jsonContent(await apiClient.listLessonBlocks(courseId, lessonId));
    }
  );

  server.tool(
    'add_lesson_block',
    `Add a block to a lesson, at the end unless beforePlacementId or afterPlacementId is set. Set type and put the content under the key with the same name, except a note, which takes HTML content in one locale. A video takes the same input as create_lesson videos; an image takes an http(s) url, such as one from create_image_upload, and an uploaded image then appears in the media library; a document takes an assetId from upload_document; an html block takes a file name and one complete self-contained HTML document, or the assetId of an HTML page already in the library (add a name to rename that page), which runs sandboxed with no storage or forms and loads scripts only inline or from ClassroomIO and stylesheets only inline or from Google Fonts; chart, flashcards, tabs, multiple_choice and process take their content as described in the schema; ${COURSE_TEAM_RULE}.`,
    shape(ZCreateLessonBlockToolInput),
    CREATE,
    async (args) => {
      const { courseId, lessonId, block } = ZCreateLessonBlockToolInput.parse(args);
      return jsonContent(await apiClient.createLessonBlock(courseId, lessonId, block));
    }
  );

  server.tool(
    'get_lesson_html_page',
    `Read the file name and full source of an HTML block's page, to show it or rewrite it with update_lesson_block; ${COURSE_TEAM_RULE}.`,
    shape(ZLessonHtmlPageToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId, blockId } = ZLessonHtmlPageToolInput.parse(args);
      return jsonContent(await apiClient.getLessonHtmlPage(courseId, lessonId, blockId));
    }
  );

  server.tool(
    'attach_lesson_block',
    `Reuse an existing block in this lesson. The block is shared, so editing it changes every lesson that uses it; ${COURSE_TEAM_RULE}.`,
    shape(ZAttachLessonBlockToolInput),
    CREATE,
    async (args) => {
      const { courseId, lessonId, ...payload } = ZAttachLessonBlockToolInput.parse(args);
      return jsonContent(await apiClient.attachLessonBlock(courseId, lessonId, payload));
    }
  );

  server.tool(
    'update_lesson_block',
    `Replace a block's source or content: send exactly one key, named after the block's type, in the same shape as add_lesson_block. To edit an HTML page, read it with get_lesson_html_page and send the whole rewritten document. Note text is set with set_lesson_block_content instead. Send the version you last read as expectedVersion; a stale version fails with 409. The change shows in every lesson that uses the block; ${COURSE_TEAM_RULE}.`,
    shape(ZUpdateLessonBlockToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, blockId, ...payload } = ZUpdateLessonBlockToolInput.parse(args);
      return jsonContent(await apiClient.updateLessonBlock(courseId, lessonId, blockId, payload));
    }
  );

  server.tool(
    'set_lesson_block_content',
    `Create or replace a note block's HTML content in one language, recorded in its history under the key creator and the AI client that made the change. Send the block version you last read as expectedVersion; ${COURSE_TEAM_RULE}.`,
    shape(ZSetLessonBlockLocaleToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, blockId, locale, ...payload } = ZSetLessonBlockLocaleToolInput.parse(args);
      return jsonContent(await apiClient.setLessonBlockLocale(courseId, lessonId, blockId, locale, payload));
    }
  );

  server.tool(
    'update_lesson_block_placement',
    `Change how this lesson uses a block (required to complete, watch threshold) without affecting other lessons; ${COURSE_TEAM_RULE}.`,
    shape(ZUpdateLessonPlacementToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, placementId, ...payload } = ZUpdateLessonPlacementToolInput.parse(args);
      return jsonContent(await apiClient.updateLessonPlacement(courseId, lessonId, placementId, payload));
    }
  );

  server.tool(
    'move_lesson_block',
    `Move a block before or after another block in the lesson, using placement ids from list_lesson_blocks; ${COURSE_TEAM_RULE}.`,
    shape(ZMoveLessonPlacementToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, placementId, ...payload } = ZMoveLessonPlacementToolInput.parse(args);
      return jsonContent(await apiClient.moveLessonPlacement(courseId, lessonId, placementId, payload));
    }
  );

  server.tool(
    'remove_lesson_block',
    `Remove a block from this lesson. When no other lesson uses it, the block is soft-deleted and can be restored from the lesson's version history for 30 days; ${COURSE_TEAM_RULE}.`,
    shape(ZRemoveLessonPlacementToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { courseId, lessonId, placementId } = ZRemoveLessonPlacementToolInput.parse(args);
      return jsonContent(await apiClient.removeLessonPlacement(courseId, lessonId, placementId));
    }
  );

  server.tool(
    'duplicate_lesson_block',
    `Copy a block. With replacePlacementId this lesson switches to the copy, so later edits no longer affect other lessons; ${COURSE_TEAM_RULE}.`,
    shape(ZDuplicateLessonBlockToolInput),
    CREATE,
    async (args) => {
      const { courseId, lessonId, blockId, ...payload } = ZDuplicateLessonBlockToolInput.parse(args);
      return jsonContent(await apiClient.duplicateLessonBlock(courseId, lessonId, blockId, payload));
    }
  );

  server.tool(
    'delete_course_lesson',
    `Permanently delete a lesson with its translations, history, comments and learners' completion; ${COURSE_TEAM_RULE}. Ask the user before setting force, which deletes students' work too.`,
    shape(ZDeleteCourseLessonToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { courseId, lessonId, force } = ZDeleteCourseLessonToolInput.parse(args);
      return jsonContent(await apiClient.deleteCourseLesson(courseId, lessonId, force));
    }
  );

  server.tool(
    'notify_course_lesson_session_update',
    `Email every student an updated calendar invite after a live lesson's time or call link changed; ${COURSE_TEAM_RULE}. Fails with 409 if the lesson has no callUrl and lessonAt.`,
    shape(ZCourseLessonToolInput),
    CREATE,
    async (args) => {
      const { courseId, lessonId } = ZCourseLessonToolInput.parse(args);
      return jsonContent(await apiClient.notifyCourseLessonSessionUpdate(courseId, lessonId));
    }
  );

  server.tool(
    'list_course_lesson_translations',
    `Get a lesson's HTML content in each language, or in one language with locale; ${COURSE_TEAM_RULE}.`,
    shape(ZListCourseLessonTranslationsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId, locale } = ZListCourseLessonTranslationsToolInput.parse(args);
      return jsonContent(await apiClient.listCourseLessonTranslations(courseId, lessonId, locale));
    }
  );

  server.tool(
    'set_course_lesson_translation',
    `Create or replace a lesson's HTML content in one language, recorded in the lesson history under the key creator and the AI client that made the change; ${COURSE_TEAM_RULE}.`,
    shape(ZSetCourseLessonTranslationToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, locale, ...payload } = ZSetCourseLessonTranslationToolInput.parse(args);
      return jsonContent(await apiClient.setCourseLessonTranslation(courseId, lessonId, locale, payload));
    }
  );

  server.tool(
    'list_course_lesson_history',
    `List saved versions of a lesson's text in one language, newest first; a lesson with several text blocks mixes their versions, blockId says which block each belongs to, and source and clientName say who made each change (for an AI client, its name, such as Claude or ChatGPT); ${COURSE_TEAM_RULE}. ${CURSOR_NOTE}`,
    shape(ZListCourseLessonHistoryToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId, ...query } = ZListCourseLessonHistoryToolInput.parse(args);
      return jsonContent(await apiClient.listCourseLessonHistory(courseId, lessonId, query));
    }
  );

  server.tool(
    'list_course_lesson_comments',
    `List a lesson's comments, newest first, with each author's name; ${COURSE_TEAM_RULE}. ${CURSOR_NOTE}`,
    shape(ZListCourseLessonCommentsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId, ...query } = ZListCourseLessonCommentsToolInput.parse(args);
      return jsonContent(await apiClient.listCourseLessonComments(courseId, lessonId, query));
    }
  );

  server.tool(
    'create_course_lesson_comment',
    `Post a comment on a lesson as the API key creator; ${COURSE_TEAM_RULE}.`,
    shape(ZCreateCourseLessonCommentToolInput),
    CREATE,
    async (args) => {
      const { courseId, lessonId, ...payload } = ZCreateCourseLessonCommentToolInput.parse(args);
      return jsonContent(await apiClient.createCourseLessonComment(courseId, lessonId, payload));
    }
  );

  server.tool(
    'update_course_lesson_comment',
    `Edit a lesson comment the API key creator wrote; ${COURSE_TEAM_RULE}.`,
    shape(ZUpdateCourseLessonCommentToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, commentId, ...payload } = ZUpdateCourseLessonCommentToolInput.parse(args);
      return jsonContent(await apiClient.updateCourseLessonComment(courseId, lessonId, commentId, payload));
    }
  );

  server.tool(
    'explain_lesson_as_video',
    `Turn a lesson's text into a narrated whiteboard video rendered by the ClassroomIO video service, then return its video id, status and a short-lived playback token. The first call for a lesson's text spends AI credits; a repeat call for the same text returns the stored video free; ${COURSE_TEAM_RULE}.`,
    shape(ZExplainLessonVideoToolInput),
    CREATE,
    async (args) => {
      const { courseId, lessonId, ...payload } = ZExplainLessonVideoToolInput.parse(args);
      return jsonContent(await apiClient.explainLessonAsVideo(courseId, lessonId, payload));
    }
  );

  server.tool(
    'get_lesson_video',
    `Read the explainer video currently attached to a lesson, with a short-lived playback token and whether students can already watch it; ${COURSE_TEAM_RULE}.`,
    shape(ZLessonVideoToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId, language } = ZLessonVideoToolInput.parse(args);
      return jsonContent(await apiClient.getLessonVideo(courseId, lessonId, language));
    }
  );

  server.tool(
    'approve_lesson_video',
    `Publish a lesson's generated video so students can watch it; ${COURSE_TEAM_RULE}.`,
    shape(ZLessonVideoToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, language } = ZLessonVideoToolInput.parse(args);
      return jsonContent(await apiClient.approveLessonVideo(courseId, lessonId, language));
    }
  );

  server.tool(
    'unpublish_lesson_video',
    `Hide a published lesson video from students again without deleting it: the course team can still watch it and approve it again; ${COURSE_TEAM_RULE}.`,
    shape(ZLessonVideoToolInput),
    UPDATE,
    async (args) => {
      const { courseId, lessonId, language } = ZLessonVideoToolInput.parse(args);
      return jsonContent(await apiClient.unpublishLessonVideo(courseId, lessonId, language));
    }
  );

  server.tool(
    'delete_course_lesson_comment',
    `Permanently delete a lesson comment; ${COURSE_TEAM_RULE}.`,
    shape(ZDeleteCourseLessonCommentToolInput),
    DESTRUCTIVE,
    async (args) => {
      const { courseId, lessonId, commentId } = ZDeleteCourseLessonCommentToolInput.parse(args);
      return jsonContent(await apiClient.deleteCourseLessonComment(courseId, lessonId, commentId));
    }
  );
}

function jsonContent(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}
