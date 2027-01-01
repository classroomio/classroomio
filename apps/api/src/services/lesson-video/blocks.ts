import { setTimeout } from 'node:timers/promises';

import { createLessonBlockOnce } from '@cio/core/services/block/block';
import type { LessonBlock } from '@cio/core/services/block/block-view';
import { getLatestLessonVideoRef, listLessonVideoRefs } from '@cio/db/queries/lesson-video-ref';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import type { TLessonVideoRef } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  LESSON_VIDEO_DEFAULT_LANGUAGE,
  LESSON_VIDEO_LANGUAGES,
  type TLessonVideoLanguage
} from '@cio/utils/validation/lesson-video';

import { repairPublicVideo } from './change';
import { getLessonVideoServiceConfig, LESSON_VIDEO_LESSON_WAIT_MS, type LessonVideoServiceConfig } from './config';
import {
  createPlayback,
  isServiceVideoMissing,
  isServiceVideoUnpublished,
  type ServicePlayback
} from './service-client';

export const LESSON_VIDEO_BLOCK_TYPE = 'lesson_video';

function isLessonVideoLanguage(value: string): value is TLessonVideoLanguage {
  return (LESSON_VIDEO_LANGUAGES as readonly string[]).includes(value);
}

export function blockLanguage(data: Record<string, unknown>): string {
  return typeof data.language === 'string' && data.language ? data.language : LESSON_VIDEO_DEFAULT_LANGUAGE;
}

/** The media library video a block shows, or null when it shows the lesson's own. */
export function blockAssetId(data: Record<string, unknown>): string | null {
  return typeof data.assetId === 'string' && data.assetId ? data.assetId : null;
}

/**
 * Places the lesson's video in the lesson as a block, so a teacher can put it where it belongs in
 * the content instead of only hovering over the whole lesson. A draft is allowed: the course team
 * can play it in place while students see nothing until it is published. A lesson holds one block
 * per video, so asking again returns the block it already has.
 */
export async function attachLessonVideoBlock(input: {
  courseId: string;
  lessonId: string;
  language: string;
  actorProfileId: string | null;
}): Promise<{ block: LessonBlock; created: boolean }> {
  const organizationId = await getOrgIdByCourseId(input.courseId);

  if (!organizationId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const ref = await getLatestLessonVideoRef({
    organizationId,
    lessonId: input.lessonId,
    language: input.language
  });

  if (!ref) {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  const language = isLessonVideoLanguage(input.language) ? input.language : LESSON_VIDEO_DEFAULT_LANGUAGE;

  return createLessonBlockOnce(
    input.lessonId,
    { type: LESSON_VIDEO_BLOCK_TYPE, data: { language } },
    (data) => !blockAssetId(data) && blockLanguage(data) === language,
    { actorProfileId: input.actorProfileId }
  );
}

/** `lessonId` is the lesson or the media library entry the video belongs to. */
type BlockVideo = { organizationId: string; lessonId: string; viewer: 'team' | 'student' };

function playRef(config: LessonVideoServiceConfig, ref: TLessonVideoRef, video: BlockVideo): Promise<ServicePlayback> {
  return createPlayback(config, { ...video, videoId: ref.serviceVideoId, theme: ref.theme });
}

/**
 * Plays the video a pointer names. A publish that broke off can leave the service on another of the lesson's
 * videos than our pointer. The service is then put right first; if that fails, or a change is running, the student
 * gets the video the service has public. The videos are tried twice, for one published while the others were tried.
 */
async function playPointer(
  config: LessonVideoServiceConfig,
  ref: TLessonVideoRef,
  video: BlockVideo
): Promise<{ ref: TLessonVideoRef; playback: ServicePlayback }> {
  try {
    const playback = await playRef(config, ref, video);

    return { ref, playback };
  } catch (error) {
    if (video.viewer !== 'student' || !isServiceVideoUnpublished(error)) throw error;

    const { organizationId, lessonId } = video;
    const { language } = ref;
    const isRepaired = await repairPublicVideo(config, { organizationId, lessonId, language }).catch((repairError) => {
      console.error('lesson-video: the public video could not be repaired', repairError);

      return false;
    });
    const pointer = isRepaired
      ? await getLatestLessonVideoRef({ organizationId, lessonId, language, status: 'published' })
      : null;
    const others = await listLessonVideoRefs({ organizationId, lessonId, language });
    const candidates = pointer ? [pointer, ...others] : others;

    for (const candidate of [...candidates, ...candidates]) {
      const playback = await playRef(config, candidate, video).catch((playbackError) => {
        const isNotPublic = isServiceVideoUnpublished(playbackError) || isServiceVideoMissing(playbackError);
        if (!isNotPublic) throw playbackError;

        return null;
      });
      if (playback) return { ref: { ...candidate, status: 'published' }, playback };
    }

    throw error;
  }
}

/**
 * Gives every lesson-video block a short-lived playback token, the same way video blocks receive
 * signed media URLs. The course team also gets draft videos, marked with their status so the block
 * says it is not published yet; for a student a draft block disappears from the lesson entirely,
 * which matters because that response carries the token. A pointer whose video the service no
 * longer has is treated the same way for a student. An unreachable service leaves the block without
 * a token, and a slow one too: the lesson waits for its videos only a few seconds.
 */
export async function enrichLessonVideoBlocks(
  blocks: LessonBlock[],
  input: { courseId: string; viewer: 'team' | 'student' }
): Promise<LessonBlock[]> {
  const videoBlocks = blocks.filter((block) => block.type === LESSON_VIDEO_BLOCK_TYPE);

  if (videoBlocks.length === 0) return blocks;

  const config = getLessonVideoServiceConfig();

  if (!config) return blocks;

  const organizationId = await getOrgIdByCourseId(input.courseId);

  if (!organizationId) return blocks;

  const enriched = new Map<string, Record<string, unknown>>();
  const hidden = new Set<string>();
  const waiting = new AbortController();
  const waitIsOver = setTimeout(LESSON_VIDEO_LESSON_WAIT_MS, null, { signal: waiting.signal, ref: false }).catch(
    () => null
  );

  for (const block of videoBlocks) {
    const language = blockLanguage(block.data);
    const publishedOnly = input.viewer !== 'team';
    const ownerId = blockAssetId(block.data) ?? block.lessonId;
    const pointer = await getLatestLessonVideoRef({
      organizationId,
      lessonId: ownerId,
      language,
      status: publishedOnly ? 'published' : undefined
    });

    if (!pointer || (publishedOnly && pointer.status !== 'published')) {
      if (publishedOnly) hidden.add(block.id);

      continue;
    }

    try {
      const playing = playPointer(config, pointer, { organizationId, lessonId: ownerId, viewer: input.viewer });
      const played = await Promise.race([playing, waitIsOver]);
      if (!played) {
        void playing.catch(() => null);

        throw new AppError('The lesson video service is slow', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 503);
      }

      const { ref, playback } = played;

      enriched.set(block.id, {
        ...block.data,
        videoId: ref.serviceVideoId,
        playerOrigin: config.playerOrigin,
        theme: ref.theme,
        voice: ref.voiceEnabled && playback.voice !== 'browser',
        status: ref.status,
        createdAt: ref.createdAt,
        playback
      });
    } catch (error) {
      if (publishedOnly && isServiceVideoMissing(error)) {
        hidden.add(block.id);

        continue;
      }

      if (!isServiceVideoMissing(error))
        enriched.set(block.id, { ...block.data, videoId: pointer.serviceVideoId, status: pointer.status });
      console.error('lesson-video: could not attach a playback token to a lesson video block', error);
    }
  }

  waiting.abort();

  return blocks
    .filter((block) => !hidden.has(block.id))
    .map((block) => {
      const data = enriched.get(block.id);

      return data ? { ...block, data } : block;
    });
}
