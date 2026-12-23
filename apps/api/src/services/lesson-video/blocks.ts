import { createLessonBlock, getLessonBlocks } from '@cio/core/services/block/block';
import type { LessonBlock } from '@cio/core/services/block/block-view';
import { getLatestLessonVideoRef } from '@cio/db/queries/lesson-video-ref';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  LESSON_VIDEO_DEFAULT_LANGUAGE,
  LESSON_VIDEO_LANGUAGES,
  type TLessonVideoLanguage
} from '@cio/utils/validation/lesson-video';

import { getLessonVideoServiceConfig } from './config';
import { createPlayback, isServiceVideoMissing } from './service-client';

export const LESSON_VIDEO_BLOCK_TYPE = 'lesson_video';

function isLessonVideoLanguage(value: string): value is TLessonVideoLanguage {
  return (LESSON_VIDEO_LANGUAGES as readonly string[]).includes(value);
}

export function blockLanguage(data: Record<string, unknown>): string {
  return typeof data.language === 'string' && data.language ? data.language : LESSON_VIDEO_DEFAULT_LANGUAGE;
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
  const existing = (await getLessonBlocks(input.lessonId)).find(
    (block) => block.type === LESSON_VIDEO_BLOCK_TYPE && blockLanguage(block.data) === language
  );

  if (existing) return { block: existing, created: false };

  const block = await createLessonBlock(
    input.lessonId,
    { type: LESSON_VIDEO_BLOCK_TYPE, data: { language } },
    { actorProfileId: input.actorProfileId }
  );

  return { block, created: true };
}

/**
 * Gives every lesson-video block a short-lived playback token, the same way video blocks receive
 * signed media URLs. The course team also gets draft videos, marked with their status so the block
 * says it is not published yet; for a student a draft block disappears from the lesson entirely,
 * which matters because that response carries the token. A pointer whose video the service no
 * longer has is treated the same way for a student, and an unreachable service leaves the block
 * as it was.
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

  for (const block of videoBlocks) {
    const language = blockLanguage(block.data);
    const publishedOnly = input.viewer !== 'team';
    const ref = await getLatestLessonVideoRef({
      organizationId,
      lessonId: block.lessonId,
      language,
      status: publishedOnly ? 'published' : undefined
    });

    if (!ref || (publishedOnly && ref.status !== 'published')) {
      if (publishedOnly) hidden.add(block.id);

      continue;
    }

    try {
      const playback = await createPlayback(config, {
        videoId: ref.serviceVideoId,
        organizationId,
        lessonId: block.lessonId,
        viewer: input.viewer,
        theme: ref.theme
      });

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

      console.error('lesson-video: could not attach a playback token to a lesson video block', error);
    }
  }

  return blocks
    .filter((block) => !hidden.has(block.id))
    .map((block) => {
      const data = enriched.get(block.id);

      return data ? { ...block, data } : block;
    });
}
