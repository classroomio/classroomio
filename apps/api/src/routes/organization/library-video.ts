import {
  ZLessonVideoExplainBody,
  ZLessonVideoOfLessonQuery,
  ZLessonVideoSettingsBody,
  ZLibraryVideoCreateBody,
  ZLibraryVideoParam
} from '@cio/utils/validation/lesson-video';
import { ErrorCodes } from '@cio/utils/errors';
import { zValidator } from '@hono/zod-validator';

import { authMiddleware } from '@api/middlewares/auth';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { requireLessonVideoService } from '@api/services/lesson-video/config';
import { prepareLessonVideo, prepareStudioVoice } from '@api/services/lesson-video/generate';
import { handleLessonVideoError, handleUnreadableLessonVideo } from '@api/services/lesson-video/http';
import { createLibraryVideo, requireLibraryVideo, requireLibraryVideoText } from '@api/services/lesson-video/library';
import { getLessonVideoMonth } from '@api/services/lesson-video/monthly-limit';
import { getLibraryVideoText } from '@cio/db/queries/lesson-video-ref';
import {
  approveLessonVideo,
  getLessonVideoWithProgress,
  issueLessonVideoEditToken,
  requireRef,
  unapproveLessonVideo
} from '@api/services/lesson-video/read';
import { resolveLessonVideoSettings, saveLessonVideoSettings } from '@api/services/lesson-video/settings';
import { textLengthOf } from '@api/services/lesson-video/source';
import { singleEvent, sseResponse } from '@api/services/lesson-video/stream';
import { Hono } from '@api/utils/hono';

/** The library entry, in the place the lesson has for a lesson's own video. */
async function resolveLibraryVideo(organizationId: string, assetId: string) {
  requireLessonVideoService();
  await requireLibraryVideo(organizationId, assetId);

  return { organizationId, lessonId: assetId, viewer: 'team' as const };
}

/** The studio of a Video Maker video in the media library, for admins and tutors. Mounted at /organization/library-video. */
export const libraryVideoRouter = new Hono()
  .get('/', authMiddleware, orgTeamMemberMiddleware, async (c) => {
    try {
      requireLessonVideoService();
      const monthlyVideos = await getLessonVideoMonth(c.req.header('cio-org-id')!, c.get('user')!.id);

      return c.json({ success: true as const, data: { monthlyVideos } }, 200);
    } catch (error) {
      return handleLessonVideoError(c, error, 'Failed to read how many videos the account can make');
    }
  })
  .post('/', authMiddleware, orgTeamMemberMiddleware, zValidator('json', ZLibraryVideoCreateBody), async (c) => {
    try {
      const { title, text } = c.req.valid('json');
      const organizationId = c.req.header('cio-org-id')!;
      const profileId = c.get('user')!.id;
      const asset = await createLibraryVideo({ organizationId, profileId, title, text });

      return c.json({ success: true as const, data: asset }, 201);
    } catch (error) {
      return handleLessonVideoError(c, error, 'Failed to create the video');
    }
  })
  .post(
    '/:assetId',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZLibraryVideoParam),
    zValidator('json', ZLessonVideoExplainBody),
    async (c) => {
      try {
        requireLessonVideoService();

        const organizationId = c.req.header('cio-org-id')!;
        const { assetId } = c.req.valid('param');
        const { language, theme, voice, force, regenerationKey } = c.req.valid('json');
        const asset = await requireLibraryVideo(organizationId, assetId);
        const ownText = await requireLibraryVideoText(assetId);
        const settings = await resolveLessonVideoSettings({
          organizationId,
          lessonId: assetId,
          language,
          requested: { theme, voice }
        });

        const run = await prepareLessonVideo({
          organizationId,
          userId: c.get('user')!.id,
          courseId: null,
          lessonId: assetId,
          lessonTitle: asset.title ?? '',
          courseTitle: '',
          ownText,
          language,
          theme: settings.theme,
          voice: settings.voice ? 'cloud' : 'browser',
          force: force ?? false,
          regenerationKey: force ? (regenerationKey ?? crypto.randomUUID()) : undefined,
          viewer: 'team',
          signal: c.req.raw.signal
        });

        if (run.cached) return sseResponse(singleEvent(run.event));

        return sseResponse(run.events);
      } catch (error) {
        return handleLessonVideoError(c, error, 'Failed to generate the video');
      }
    }
  )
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
        const found = await getLessonVideoWithProgress({ ...video, language, videoId });
        if ('error' in found) return handleUnreadableLessonVideo(c, found, 'Failed to read the video');

        const { languagesBeingMade } = found;
        const monthlyVideos = await getLessonVideoMonth(video.organizationId, c.get('user')!.id);

        const ownText = await getLibraryVideoText(video.lessonId);
        const textLength = textLengthOf(ownText ?? '');

        if (!found.video) {
          const { playerOrigin } = requireLessonVideoService();
          const code = ErrorCodes.LESSON_VIDEO_NOT_FOUND;

          return c.json(
            {
              success: false as const,
              error: 'This video is not made yet',
              code,
              playerOrigin,
              monthlyVideos,
              textLength,
              languagesBeingMade
            },
            404
          );
        }

        const hasOwnText = ownText !== null;

        return c.json(
          {
            success: true as const,
            data: { ...found.video, hasOwnText, monthlyVideos, textLength, languagesBeingMade }
          },
          200
        );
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

        return sseResponse(events);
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
