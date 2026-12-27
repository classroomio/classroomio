import {
  changePublishedLessonVideo,
  deleteLessonVideoRef,
  forgetSettledLessonVideoCharges,
  getLatestLessonVideoRef,
  getLessonVideoRefByServiceVideoId,
  isLessonVideoVoiceClaimed,
  listPublishedLessonVideoRefs,
  lockLessonVideoRef,
  setLessonVideoRefStatus
} from '@cio/db/queries/lesson-video-ref';
import { db, type TxClient } from '@cio/db/drizzle';
import type { TLessonVideoRef, TLessonVideoRefStatus } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { LESSON_VIDEO_DEFAULT_LANGUAGE } from '@cio/utils/validation/lesson-video';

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

/**
 * Reads the video `videoId` names, or the lesson's newest in one language. A lesson without a video in the
 * default language answers with its newest in any other, so a video made in another language stays in reach.
 */
export async function getLessonVideoForLesson(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  videoId?: string;
  viewer: 'team' | 'student';
}): Promise<LessonVideoView | null> {
  const config = requireLessonVideoService();

  await chargeOwedLessonVideos(input.organizationId);

  const ref = await findRef(input);
  if (!ref) return null;

  const inLesson = await lessonHasVideoBlock(input.lessonId, ref.language);

  try {
    return await toView({ ref, playerOrigin: config.playerOrigin, viewer: input.viewer, inLesson });
  } catch (error) {
    if (isServiceVideoMissing(error)) return null;

    throw error;
  }
}

async function findRef(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  videoId?: string;
}): Promise<TLessonVideoRef | null> {
  const { organizationId, lessonId, language, videoId } = input;

  if (videoId) {
    const named = await getLessonVideoRefByServiceVideoId({ organizationId, serviceVideoId: videoId });

    return named?.lessonId === lessonId ? named : null;
  }

  const newest = await getLatestLessonVideoRef({ organizationId, lessonId, language });
  if (newest || language !== LESSON_VIDEO_DEFAULT_LANGUAGE) return newest;

  return getLatestLessonVideoRef({ organizationId, lessonId });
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
 * It is for the video `videoId` names, or the lesson's newest, and never for a video of another lesson.
 */
export async function issueLessonVideoEditToken(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  videoId?: string;
}): Promise<LessonVideoEditToken> {
  const config = requireLessonVideoService();
  const ref = await requireRef(input);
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

  const updated = await changePublishedLessonVideo(ref, async (tx) => {
    await publishVideo(config, ref.serviceVideoId);
    const published = await saveStatus(ref, 'published', tx);
    await retireOlderPublishedRefs(config, published, tx);

    return published;
  });

  const inLesson = await lessonHasVideoBlock(input.lessonId, updated.language);

  return toView({ ref: updated, playerOrigin: config.playerOrigin, viewer: input.viewer, inLesson });
}

/**
 * One lesson and language has one public video: when a new one is published, the pointer it
 * replaced stops being public, so a token held for the old video can never outlive it.
 */
async function retireOlderPublishedRefs(
  config: LessonVideoServiceConfig,
  published: TLessonVideoRef,
  tx: TxClient
): Promise<void> {
  const { organizationId, lessonId, language } = published;
  const publishedRefs = await listPublishedLessonVideoRefs({ organizationId, lessonId, language }, tx);

  for (const ref of publishedRefs) {
    if (ref.serviceVideoId === published.serviceVideoId) continue;

    try {
      await unpublishVideo(config, ref.serviceVideoId);
    } catch (error) {
      if (!isServiceVideoMissing(error)) throw error;
    }

    await setLessonVideoRefStatus({ organizationId, serviceVideoId: ref.serviceVideoId, status: 'draft' }, tx);
  }
}

async function saveStatus(
  { organizationId, serviceVideoId }: TLessonVideoRef,
  status: TLessonVideoRefStatus,
  tx: TxClient
): Promise<TLessonVideoRef> {
  const saved = await setLessonVideoRefStatus({ organizationId, serviceVideoId, status }, tx);
  if (!saved) throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

  return saved;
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

  const updated = await changePublishedLessonVideo(ref, async (tx) => {
    await unpublishVideo(config, ref.serviceVideoId);

    return saveStatus(ref, 'draft', tx);
  });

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
