import {
  ZLessonVideoOfLessonQuery,
  ZLessonVideoSettingsBody,
  ZLibraryVideoParam
} from '@cio/utils/validation/lesson-video';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { zValidator } from '@hono/zod-validator';

import { authMiddleware } from '@api/middlewares/auth';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { requireLessonVideoService } from '@api/services/lesson-video/config';
import { prepareStudioVoice } from '@api/services/lesson-video/generate';
import { handleLessonVideoError } from '@api/services/lesson-video/http';
import { requireLibraryVideo } from '@api/services/lesson-video/library';
import {
  approveLessonVideo,
  getLessonVideoForLesson,
  issueLessonVideoEditToken,
  requireRef,
  unapproveLessonVideo
} from '@api/services/lesson-video/read';
import { saveLessonVideoSettings } from '@api/services/lesson-video/settings';
import { sseResponse } from '@api/services/lesson-video/stream';
import { Hono } from '@api/utils/hono';

/** The library entry, in the place the lesson has for a lesson's own video. */
async function resolveLibraryVideo(organizationId: string, assetId: string) {
  requireLessonVideoService();
  await requireLibraryVideo(organizationId, assetId);

  return { organizationId, lessonId: assetId, viewer: 'team' as const };
}

/** The studio of a Video Maker video in the media library, for admins and tutors. Mounted at /organization/library-video. */
export const libraryVideoRouter = new Hono()
  .get(
    '/:assetId',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        const video = await resolveLibraryVideo(c.req.header('cio-org-id')!, c.req.valid('param').assetId);
        const { language, videoId } = c.req.valid('query');
        const found = await getLessonVideoForLesson({ ...video, language, videoId });
        if (!found) throw new AppError('Video not found', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

        return c.json({ success: true as const, data: found }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to read the video');
      }
    }
  )
  .post(
    '/:assetId/approve',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        const video = await resolveLibraryVideo(c.req.header('cio-org-id')!, c.req.valid('param').assetId);
        const { language, videoId } = c.req.valid('query');
        const published = await approveLessonVideo({ ...video, language, videoId });

        return c.json({ success: true as const, data: published }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to publish the video');
      }
    }
  )
  .post(
    '/:assetId/unpublish',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        const video = await resolveLibraryVideo(c.req.header('cio-org-id')!, c.req.valid('param').assetId);
        const { language, videoId } = c.req.valid('query');
        const unpublished = await unapproveLessonVideo({ ...video, language, videoId });

        return c.json({ success: true as const, data: unpublished }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to unpublish the video');
      }
    }
  )
  .post(
    '/:assetId/edit-token',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        const video = await resolveLibraryVideo(c.req.header('cio-org-id')!, c.req.valid('param').assetId);
        const { language, videoId } = c.req.valid('query');
        const editToken = await issueLessonVideoEditToken({ ...video, language, videoId });

        return c.json({ success: true as const, data: editToken }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to issue an edit token for the video');
      }
    }
  )
  .post(
    '/:assetId/voice',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('query', ZLessonVideoOfLessonQuery),
    async (c) => {
      try {
        const video = await resolveLibraryVideo(c.req.header('cio-org-id')!, c.req.valid('param').assetId);
        const { language, videoId } = c.req.valid('query');
        const ref = await requireRef({ ...video, language, videoId });
        const events = await prepareStudioVoice({ ref, userId: c.get('user')!.id });

        return sseResponse(events, () => {});
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to add the studio voice to the video');
      }
    }
  )
  .patch(
    '/:assetId/settings',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('query', ZLessonVideoOfLessonQuery),
    zValidator('json', ZLessonVideoSettingsBody),
    async (c) => {
      try {
        const video = await resolveLibraryVideo(c.req.header('cio-org-id')!, c.req.valid('param').assetId);
        const { language, videoId } = c.req.valid('query');
        const { serviceVideoId } = await requireRef({ ...video, language, videoId });
        const settings = c.req.valid('json');
        const saved = await saveLessonVideoSettings({ ...video, language, serviceVideoId, settings });

        return c.json({ success: true as const, data: saved }, 200);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to save the video settings');
      }
    }
  );
