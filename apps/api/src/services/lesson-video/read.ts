import {
  cancelLessonVideoDeletion,
  deleteLessonVideoRef,
  forgetSettledLessonVideoCharges,
  getLatestLessonVideoRef,
  getLessonVideoRefByServiceVideoId,
  listLessonVideoRefs,
  setLessonVideoRefStatus,
  releaseLessonVideoChange,
  renewLessonVideoChange,
  startLessonVideoDeletion,
  type LessonVideoChange
} from '@cio/db/queries/lesson-video-ref';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import type { TLessonVideoRef, TLessonVideoRefStatus } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { LESSON_VIDEO_DEFAULT_LANGUAGE } from '@cio/utils/validation/lesson-video';

import { getLessonBlocks } from '@cio/core/services/block/block';

import { chargeOwedLessonVideos } from './billing';
import { blockAssetId, blockLanguage, LESSON_VIDEO_BLOCK_TYPE } from './blocks';
import { changeLessonVideoInTurn, type LessonVideoSlot } from './change';
import { getLanguagesBeingMade } from './monthly-limit';
import {
  LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS,
  requireLessonVideoService,
  type LessonVideoServiceConfig
} from './config';
import {
  createEditToken,
  createPlayback,
  deleteVideo,
  isServiceOutcomeUnknown,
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
    lessonId: input.ref.ownerId,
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

type LessonVideoLookup = Parameters<typeof getLessonVideoForLesson>[0];

/** A video that could not be read comes as an `error`, with the id it has. */
type LessonVideoFound = { video: LessonVideoView | null } | { error: unknown; videoId: string | null };

async function findVideo(input: LessonVideoLookup): Promise<LessonVideoFound> {
  try {
    const video = await getLessonVideoForLesson(input);

    return { video };
  } catch (error) {
    const ref = await findRef(input);

    return { error, videoId: ref?.serviceVideoId ?? null };
  }
}

/**
 * Reads a lesson's video with the languages in which a new one is being made. The two belong together: as long as a
 * language is named, the video is the one from before, so whoever waits can tell afterwards whether a new one came.
 */
export async function getLessonVideoWithProgress(
  input: LessonVideoLookup
): Promise<LessonVideoFound & { languagesBeingMade: string[] }> {
  let languagesBeingMade = await getLanguagesBeingMade(input);

  while (true) {
    const found = await findVideo(input);
    const stillBeingMade = await getLanguagesBeingMade(input);
    const hasOneEnded = languagesBeingMade.some((language) => !stillBeingMade.includes(language));
    if (!hasOneEnded) return { ...found, languagesBeingMade: stillBeingMade };

    languagesBeingMade = stillBeingMade;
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

    return named?.ownerId === lessonId ? named : null;
  }

  const newest = await getLatestLessonVideoRef({ organizationId, lessonId, language });
  if (newest || language !== LESSON_VIDEO_DEFAULT_LANGUAGE) return newest;

  return getLatestLessonVideoRef({ organizationId, lessonId });
}

async function lessonHasVideoBlock(lessonId: string, language: string): Promise<boolean> {
  const blocks = await getLessonBlocks(lessonId);

  return blocks.some(
    ({ type, data }) => type === LESSON_VIDEO_BLOCK_TYPE && !blockAssetId(data) && blockLanguage(data) === language
  );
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

  const belongsToLesson = ref && ref.ownerId === input.lessonId && ref.organizationId === input.organizationId;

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

type PublicVideoChange = {
  organizationId: string;
  lessonId: string;
  language: string;
  viewer: 'team' | 'student';
  videoId?: string;
};

/** Shows a video to students. It takes the place of the one that was public in its lesson and language. */
export async function approveLessonVideo(input: PublicVideoChange): Promise<LessonVideoView> {
  return changePublicVideo(input, 'published');
}

export async function unapproveLessonVideo(input: PublicVideoChange): Promise<LessonVideoView> {
  return changePublicVideo(input, 'draft');
}

/**
 * The service serves one public video for a lesson and language, so publishing there replaces the old one in one
 * step. Our pointers follow. When either side fails, the service is put back to what the pointers say.
 */
async function changePublicVideo(input: PublicVideoChange, status: TLessonVideoRefStatus): Promise<LessonVideoView> {
  const config = requireLessonVideoService();
  const named = await requireRef(input);

  const updated = await changeLessonVideoInTurn(slotOf(named), async (claimed) => {
    const ref = await requireRef({ ...input, videoId: named.serviceVideoId });
    const change = await requireTurn(claimed);

    try {
      if (status === 'published') await publishVideo(config, ref.serviceVideoId, change);
      else await unpublishVideo(config, ref.serviceVideoId, change);

      return await savePublicState(ref, status, claimed);
    } catch (error) {
      await restoreInTurn(claimed, (restoring) => restorePublicVideo(config, ref, restoring));

      throw error;
    }
  });

  const inLesson = await lessonHasVideoBlock(input.lessonId, updated.language);

  return toView({ ref: updated, playerOrigin: config.playerOrigin, viewer: input.viewer, inLesson });
}

function slotOf({ organizationId, ownerId, language }: TLessonVideoRef): LessonVideoSlot {
  return { organizationId, lessonId: ownerId, language };
}

function listPublicRefs(
  { organizationId, ownerId, language }: TLessonVideoRef,
  dbClient?: DbOrTxClient
): Promise<TLessonVideoRef[]> {
  return listLessonVideoRefs({ organizationId, lessonId: ownerId, language, status: 'published' }, dbClient);
}

/** Returns the number of the change made next in this turn. */
async function requireTurn(claimed: LessonVideoChange, dbClient?: DbOrTxClient): Promise<number> {
  const change = await renewLessonVideoChange(claimed, dbClient);
  if (change !== null) return change;

  throw new AppError('Another change to this video came first. Try again.', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 503);
}

/** Runs `restore` in the turn of `claimed`, or in a new one unless that turn is known to be still its own. */
async function restoreInTurn(claimed: LessonVideoChange, restore: (change: number) => Promise<void>): Promise<void> {
  const change = await renewLessonVideoChange(claimed).catch(() => null);
  if (change !== null) return restore(change);

  try {
    await releaseLessonVideoChange(claimed);
    await changeLessonVideoInTurn(claimed, async (turn) => {
      const nextChange = await requireTurn(turn);
      await restore(nextChange);
    });
  } catch (error) {
    console.error('lesson-video: no turn came to restore the public video', error);
  }
}

async function savePublicState(
  ref: TLessonVideoRef,
  status: TLessonVideoRefStatus,
  claimed: LessonVideoChange
): Promise<TLessonVideoRef> {
  const { organizationId, serviceVideoId } = ref;

  return db.transaction(async (tx) => {
    await requireTurn(claimed, tx);

    const publicRefs = status === 'published' ? await listPublicRefs(ref, tx) : [];

    for (const replaced of publicRefs) {
      if (replaced.serviceVideoId === serviceVideoId) continue;

      await setLessonVideoRefStatus({ organizationId, serviceVideoId: replaced.serviceVideoId, status: 'draft' }, tx);
    }

    const saved = await setLessonVideoRefStatus({ organizationId, serviceVideoId, status }, tx);
    if (!saved) throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);

    return saved;
  });
}

async function restorePublicVideo(
  config: LessonVideoServiceConfig,
  changed: TLessonVideoRef,
  change: number
): Promise<void> {
  try {
    const [shown] = await listPublicRefs(changed);

    if (shown) await publishVideo(config, shown.serviceVideoId, change);
    else await unpublishVideo(config, changed.serviceVideoId, change);
  } catch (error) {
    console.error('lesson-video: the public video could not be restored', error);
  }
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
  await changeLessonVideoInTurn(slotOf(ref), (claimed) => deleteInTurn(config, ref, claimed));

  return { videoId: ref.serviceVideoId, deleted: true };
}

async function deleteInTurn(
  config: LessonVideoServiceConfig,
  ref: TLessonVideoRef,
  claimed: LessonVideoChange
): Promise<void> {
  const video = { organizationId: ref.organizationId, serviceVideoId: ref.serviceVideoId };
  const claimStaleBefore = new Date(Date.now() - LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS).toISOString();
  const change = await requireTurn(claimed);
  const deletion = await startLessonVideoDeletion(ref.id, claimStaleBefore);

  if (deletion === 'missing') {
    throw new AppError('No video for this lesson yet', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
  }

  if (deletion === 'voicing') {
    throw new AppError(
      'The studio voice is being added to this video. Delete it once that is done.',
      ErrorCodes.LESSON_VIDEO_VOICE_IN_PROGRESS,
      409
    );
  }

  try {
    await deleteVideo(config, ref.serviceVideoId, change);
  } catch (error) {
    if (!isServiceOutcomeUnknown(error)) {
      await cancelLessonVideoDeletion(ref.id).catch((cancelError) =>
        console.error('lesson-video: a failed deletion could not be cancelled', cancelError)
      );
    }

    throw error;
  }

  await db.transaction(async (tx) => {
    await forgetSettledLessonVideoCharges(video, tx);
    await deleteLessonVideoRef(video, tx);
  });
}
