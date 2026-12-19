import {
  deleteLessonVideoRef,
  getLatestLessonVideoRef,
  getLessonVideoRefByServiceVideoId,
  listUnmeteredLessonVideoRefs,
  lessonVideoRefIsMetered,
  setLessonVideoRefStatus
} from '@cio/db/queries/lesson-video-ref';
import type { TLessonVideoRef, TLessonVideoRefStatus } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';

import { meterLessonVideoGeneration } from './billing';
import { requireLessonVideoService } from './config';
import { createPlayback, deleteVideo, publishVideo, unpublishVideo, type ServicePlayback } from './service-client';

export interface LessonVideoView {
  videoId: string;
  status: TLessonVideoRefStatus;
  language: string;
  playerOrigin: string;
  createdAt: string;
  updatedAt: string;
  playback: ServicePlayback;
}

async function toView(input: {
  ref: TLessonVideoRef;
  playerOrigin: string;
  viewer: 'team' | 'student';
}): Promise<LessonVideoView> {
  const config = requireLessonVideoService();
  const playback = await createPlayback(config, {
    videoId: input.ref.serviceVideoId,
    organizationId: input.ref.organizationId,
    lessonId: input.ref.lessonId,
    viewer: input.viewer
  });

  return {
    videoId: input.ref.serviceVideoId,
    status: input.ref.status === 'published' ? 'published' : 'draft',
    language: input.ref.language,
    playerOrigin: input.playerOrigin,
    createdAt: input.ref.createdAt,
    updatedAt: input.ref.updatedAt,
    playback
  };
}

async function retryUnmeteredReceipts(input: {
  organizationId: string;
  lessonId: string;
  courseId: string;
  userId: string;
  serviceKey: string;
}): Promise<void> {
  const pending = await listUnmeteredLessonVideoRefs({
    organizationId: input.organizationId,
    lessonId: input.lessonId
  });

  for (const ref of pending) {
    const receipt = (ref.usageReceipt as { receipt?: unknown } | null)?.receipt;

    await meterLessonVideoGeneration({
      organizationId: input.organizationId,
      userId: input.userId,
      courseId: input.courseId,
      lessonId: input.lessonId,
      serviceVideoId: ref.serviceVideoId,
      serviceKey: input.serviceKey,
      receipt
    });
  }
}

export async function getLessonVideoForLesson(input: {
  organizationId: string;
  courseId: string;
  lessonId: string;
  userId: string;
  language: string;
  viewer: 'team' | 'student';
}): Promise<LessonVideoView | null> {
  const config = requireLessonVideoService();
  const ref = await getLatestLessonVideoRef({
    organizationId: input.organizationId,
    lessonId: input.lessonId,
    language: input.language
  });

  if (!ref) return null;

  if (!lessonVideoRefIsMetered(ref) && ref.usageReceipt) {
    await retryUnmeteredReceipts({ ...input, serviceKey: config.serviceKey });
  }

  return toView({ ref, playerOrigin: config.playerOrigin, viewer: input.viewer });
}

async function requireRef(input: {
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

  return toView({ ref: updated, playerOrigin: config.playerOrigin, viewer: input.viewer });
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

  return toView({ ref: updated, playerOrigin: config.playerOrigin, viewer: input.viewer });
}

export async function deleteLessonVideo(input: {
  organizationId: string;
  lessonId: string;
  language: string;
  videoId?: string;
}): Promise<{ videoId: string; deleted: true }> {
  const config = requireLessonVideoService();
  const ref = await requireRef(input);

  await deleteVideo(config, ref.serviceVideoId);
  await deleteLessonVideoRef({ organizationId: input.organizationId, serviceVideoId: ref.serviceVideoId });

  return { videoId: ref.serviceVideoId, deleted: true };
}
