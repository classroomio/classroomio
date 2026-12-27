import {
  deleteLessonVideoRef,
  forgetSettledLessonVideoCharges,
  getLatestLessonVideoRef,
  getLessonVideoRefByServiceVideoId,
  isLessonVideoVoiceClaimed,
  listPublishedLessonVideoRefs,
  lockLessonVideoRef,
  setLessonVideoRefStatus
} from '@cio/db/queries/lesson-video-ref';
import { db } from '@cio/db/drizzle';
import type { TLessonVideoRef, TLessonVideoRefStatus } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';

import { getLessonBlocks } from '@cio/core/services/block/block';

import { chargeOwedLessonVideos } from './billing';
import { blockLanguage, LESSON_VIDEO_BLOCK_TYPE } from './blocks';
import {
  LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS,
  requireLessonVideoService,
  type LessonVideoServiceConfig
} from './config';
import {
  createEditToken,
  createPlayback,
  deleteVideo,
  isServiceVideoMissing,
  publishVideo,
  unpublishVideo,
  type ServicePlayback
} from './service-client';

export interface LessonVideoView {
  inLesson: boolean;
  videoId: string;
  status: TLessonVideoRefStatus;
  language: string;
  theme: string;
  voice: boolean;
  playerOrigin: string;
  createdAt: string;
  updatedAt: string;
  playback: ServicePlayback;
}

async function toView(input: {
  ref: TLessonVideoRef;
  playerOrigin: string;
  viewer: 'team' | 'student';
  inLesson: boolean;
}): Promise<LessonVideoView> {
  const config = requireLessonVideoService();
  const playback = await createPlayback(config, {
    videoId: input.ref.serviceVideoId,
    organizationId: input.ref.organizationId,
    lessonId: input.ref.lessonId,
    viewer: input.viewer
  });

  return {
    inLesson: input.inLesson,
    videoId: input.ref.serviceVideoId,
    status: input.ref.status === 'published' ? 'published' : 'draft',
    language: input.ref.language,
    theme: input.ref.theme,
    voice: input.ref.voiceEnabled && playback.voice !== 'browser',
    playerOrigin: input.playerOrigin,
    createdAt: input.ref.createdAt,
    updatedAt: input.ref.updatedAt,
    playback
  };
}

export async function getLessonVideoForLesson(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  viewer: 'team' | 'student';
}): Promise<LessonVideoView | null> {
  const config = requireLessonVideoService();

  await chargeOwedLessonVideos(input.organizationId);

  const ref = await getLatestLessonVideoRef({
    organizationId: input.organizationId,
    lessonId: input.lessonId,
    language: input.language
  });

  if (!ref) return null;

  const inLesson = await lessonHasVideoBlock(input.lessonId, ref.language);

  try {
    return await toView({ ref, playerOrigin: config.playerOrigin, viewer: input.viewer, inLesson });
  } catch (error) {
    if (isServiceVideoMissing(error)) return null;

    throw error;
  }
}

async function lessonHasVideoBlock(lessonId: string, language: string): Promise<boolean> {
  const blocks = await getLessonBlocks(lessonId);

  return blocks.some((block) => block.type === LESSON_VIDEO_BLOCK_TYPE && blockLanguage(block.data) === language);
}

export async function requireRef(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  videoId?: string;
}): Promise<TLessonVideoRef> {
  const ref = input.videoId
    ? await getLessonVideoRefByServiceVideoId({
        organizationId: input.organizationId,
        serviceVideoId: input.videoId
      })
    : await getLatestLessonVideoRef({
        organizationId: input.organizationId,
        lessonId: input.lessonId,
        language: input.language
      });

  const belongsToLesson = ref && ref.lessonId === input.lessonId && ref.organizationId === input.organizationId;

  if (!ref || !belongsToLesson) {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  return ref;
}

export interface LessonVideoEditToken {
  token: string;
  expiresAt: string | null;
}

/** Reads the `exp` claim the service signs into a token, so the dashboard can refresh it in time. */
function tokenExpiry(token: string): string | null {
  const payload = token.split('.')[1];

  if (!payload) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number };

    return typeof claims.exp === 'number' ? new Date(claims.exp * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

/**
 * Issues the short-lived token the studio needs to save a narration edit or an assistant change.
 * The lesson's own pointer row decides which video it belongs to, so a caller can never ask for a
 * token on somebody else's video.
 */
export async function issueLessonVideoEditToken(input: {
  organizationId: string;
  lessonId: string;
  language: string;
}): Promise<LessonVideoEditToken> {
  const config = requireLessonVideoService();
  const ref = await requireRef({
    organizationId: input.organizationId,
    lessonId: input.lessonId,
    language: input.language
  });
  const issued = await createEditToken(config, { videoId: ref.serviceVideoId });

  return { token: issued.token, expiresAt: issued.expiresAt ?? tokenExpiry(issued.token) };
}

export async function approveLessonVideo(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  viewer: 'team' | 'student';
  videoId?: string;
}): Promise<LessonVideoView> {
  const config = requireLessonVideoService();
  const ref = await requireRef(input);

  await publishVideo(config, ref.serviceVideoId);

  const updated = await setLessonVideoRefStatus({
    organizationId: input.organizationId,
    serviceVideoId: ref.serviceVideoId,
    status: 'published'
  });

  if (!updated) {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  await retireOlderPublishedRefs({ config, organizationId: input.organizationId, published: updated });

  const inLesson = await lessonHasVideoBlock(input.lessonId, updated.language);

  return toView({ ref: updated, playerOrigin: config.playerOrigin, viewer: input.viewer, inLesson });
}

/**
 * One lesson and language has one public video: when a new one is published, the pointer it
 * replaced stops being public, so a token held for the old video can never outlive it.
 */
async function retireOlderPublishedRefs(input: {
  config: LessonVideoServiceConfig;
  organizationId: string;
  published: TLessonVideoRef;
}): Promise<void> {
  const publishedRefs = await listPublishedLessonVideoRefs({
    organizationId: input.organizationId,
    lessonId: input.published.lessonId,
    language: input.published.language
  });

  for (const ref of publishedRefs) {
    if (ref.serviceVideoId === input.published.serviceVideoId) continue;

    try {
      await unpublishVideo(input.config, ref.serviceVideoId);
    } catch (error) {
      if (!isServiceVideoMissing(error)) throw error;
    }

    await setLessonVideoRefStatus({
      organizationId: input.organizationId,
      serviceVideoId: ref.serviceVideoId,
      status: 'draft'
    });
  }
}

export async function unapproveLessonVideo(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  viewer: 'team' | 'student';
  videoId?: string;
}): Promise<LessonVideoView> {
  const config = requireLessonVideoService();
  const ref = await requireRef(input);

  await unpublishVideo(config, ref.serviceVideoId);

  const updated = await setLessonVideoRefStatus({
    organizationId: input.organizationId,
    serviceVideoId: ref.serviceVideoId,
    status: 'draft'
  });

  if (!updated) {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  const inLesson = await lessonHasVideoBlock(input.lessonId, updated.language);

  return toView({ ref: updated, playerOrigin: config.playerOrigin, viewer: input.viewer, inLesson });
}

/**
 * Deletes a video in the service and here. Refuses while its studio voice is being made: the service would lose
 * a voice that was paid for, and the receipt that arrives later would find no charge to add it to.
 */
export async function deleteLessonVideo(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  videoId?: string;
}): Promise<{ videoId: string; deleted: true }> {
  const config = requireLessonVideoService();
  const ref = await requireRef(input);

  await chargeOwedLessonVideos(input.organizationId);
  const video = { organizationId: input.organizationId, serviceVideoId: ref.serviceVideoId };
  const staleBefore = new Date(Date.now() - LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS).toISOString();

  await db.transaction(async (tx) => {
    const isStored = await lockLessonVideoRef(ref.id, tx);
    if (!isStored) throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

    const isBeingVoiced = await isLessonVideoVoiceClaimed(ref.id, staleBefore, tx);
    if (isBeingVoiced) {
      throw new AppError(
        'The studio voice is being added to this video. Delete it once that is done.',
        ErrorCodes.LESSON_VIDEO_VOICE_IN_PROGRESS,
        409
      );
    }

    await deleteVideo(config, ref.serviceVideoId);
    await deleteLessonVideoRef(video, tx);
    await forgetSettledLessonVideoCharges(video, tx);
  });

  return { videoId: ref.serviceVideoId, deleted: true };
}
