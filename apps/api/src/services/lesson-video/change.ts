import { setTimeout } from 'node:timers/promises';

import {
  claimLessonVideoChange,
  forgetStoredLessonVideos,
  isLessonDeleted,
  listLessonVideoRefs,
  noteDeletedLessonsWithVideos,
  releaseLessonVideoChange,
  renewLessonVideoChange,
  takeDeletedLessonsWithVideos,
  type LessonVideoChange
} from '@cio/db/queries/lesson-video-ref';
import { AppError, ErrorCodes } from '@cio/utils/errors';

import {
  LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS,
  LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS,
  LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS,
  getLessonVideoServiceConfig,
  isDeletionWithLessonOn,
  type LessonVideoServiceConfig
} from './config';
import { deleteLessonVideos, publishVideo } from './service-client';

const CLAIM_CHECK_INTERVAL_MS = 100;
const SWEEP_INTERVAL_MS = 60_000;
const SWEEP_RETRY_AFTER_MS = 5 * 60_000;
const SWEEP_BATCH_SIZE = 20;
const DELETED_LESSON_KEEP_MS = 7 * 24 * 60 * 60_000;

/** `lessonId` is the lesson, or the media library entry, whose videos in one language take turns. */
export type LessonVideoSlot = { organizationId: string; lessonId: string; language: string };

async function waitForClaim(slot: LessonVideoSlot): Promise<string> {
  const deadline = Date.now() + LESSON_VIDEO_SERVICE_CALL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const claimId = await claimLessonVideoChange(slot, LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS);
    if (claimId) return claimId;

    await setTimeout(CLAIM_CHECK_INTERVAL_MS);
  }

  throw new AppError(
    'Another change to this video is still running. Try again in a moment.',
    ErrorCodes.LESSON_VIDEO_SERVICE_ERROR,
    503
  );
}

async function runClaimed<T>(
  claimed: LessonVideoChange,
  change: (claimed: LessonVideoChange) => Promise<T>
): Promise<T> {
  try {
    return await change(claimed);
  } finally {
    await releaseLessonVideoChange(claimed).catch((error) =>
      console.error('lesson-video: releasing a change claim failed', error)
    );
  }
}

/**
 * Runs one change at a time to which video of a lesson and language is public or stored. It holds a claim and no
 * database connection, so `change` may wait for the video service. Throws a 503 when its turn does not come.
 */
export async function changeLessonVideoInTurn<T>(
  video: LessonVideoSlot,
  change: (claimed: LessonVideoChange) => Promise<T>
): Promise<T> {
  const slot = { organizationId: video.organizationId, lessonId: video.lessonId, language: video.language };
  const claimId = await waitForClaim(slot);

  return runClaimed({ ...slot, claimId }, change);
}

/**
 * Has the service serve the video our pointer calls public, after a publish that broke off or landed late left it
 * on another. Returns false, and changes nothing, while a change is running or when no video is public.
 */
export async function repairPublicVideo(config: LessonVideoServiceConfig, video: LessonVideoSlot): Promise<boolean> {
  const { organizationId, lessonId, language } = video;
  const claimId = await claimLessonVideoChange(video, LESSON_VIDEO_CHANGE_CLAIM_TIMEOUT_MS);
  if (!claimId) return false;

  return runClaimed({ organizationId, lessonId, language, claimId }, async (claimed) => {
    const [shown] = await listLessonVideoRefs({ organizationId, lessonId, language, status: 'published' });
    if (!shown) return false;

    const change = await renewLessonVideoChange(claimed);
    if (change === null) return false;

    await publishVideo(config, shown.serviceVideoId, change);

    return true;
  });
}

/**
 * Has the service delete the videos of lessons that were deleted a week ago, or whose course was, however that was
 * done. One that is back keeps its videos. A lesson the service could not handle is tried again later. Does nothing
 * unless the instance turned this on. Returns how many lessons were handled.
 */
export async function removeVideosOfDeletedLessons(retryAfterMs = SWEEP_RETRY_AFTER_MS): Promise<number> {
  const config = getLessonVideoServiceConfig();
  if (!config || !isDeletionWithLessonOn()) return 0;

  await noteDeletedLessonsWithVideos();
  const lessons = await takeDeletedLessonsWithVideos({
    keepMs: DELETED_LESSON_KEEP_MS,
    retryAfterMs,
    voiceTimeoutMs: LESSON_VIDEO_VOICE_CLAIM_TIMEOUT_MS,
    limit: SWEEP_BATCH_SIZE
  });
  let removed = 0;

  for (const lesson of lessons) {
    try {
      const isStillDeleted = await isLessonDeleted(lesson.lessonId);
      if (!isStillDeleted) continue;

      await deleteLessonVideos(config, lesson);
      await forgetStoredLessonVideos(lesson);
      removed += 1;
    } catch (error) {
      console.error('lesson-video: the videos of a deleted lesson could not be removed yet', error);
    }
  }

  return removed;
}

/** Starts removing the videos of deleted lessons, now and then every minute, or says that they are kept. */
export function startDeletedLessonVideoSweeper(): void {
  if (!getLessonVideoServiceConfig()) return;

  if (!isDeletionWithLessonOn()) {
    console.log('lesson-video: LESSON_VIDEO_DELETE_WITH_LESSON is off here, so deleted lessons keep their videos');

    return;
  }

  let isRunning = false;

  const sweep = async () => {
    if (isRunning) return;

    isRunning = true;
    try {
      await removeVideosOfDeletedLessons();
    } catch (error) {
      console.error('lesson-video: looking for the videos of deleted lessons failed', error);
    } finally {
      isRunning = false;
    }
  };

  void sweep();
  setInterval(() => void sweep(), SWEEP_INTERVAL_MS).unref();
}
