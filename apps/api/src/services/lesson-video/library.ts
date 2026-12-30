import { randomUUID } from 'node:crypto';

import { db } from '@cio/db/drizzle';
import { createAsset, getAssetById } from '@cio/db/queries/assets';
import {
  forgetStoredLessonVideos,
  getLessonVideoCopy,
  getLibraryVideoText,
  listLibraryVideoRefs,
  noteStoredLessonVideos,
  saveLibraryVideoText,
  saveLessonVideoRef
} from '@cio/db/queries/lesson-video-ref';
import type { TAsset, TLessonVideoRef, TLessonVideoRefStatus } from '@cio/db/types';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { VIDEO_MAKER_ASSET_PROVIDER } from '@cio/utils/validation/assets';
import { LESSON_VIDEO_DEFAULT_LANGUAGE } from '@cio/utils/validation/lesson-video';

import {
  getLessonVideoServiceConfig,
  LESSON_VIDEO_LESSON_WAIT_MS,
  requireLessonVideoService,
  type LessonVideoServiceConfig
} from './config';
import { getVideosBeingMade } from './monthly-limit';
import { approveLessonVideo, requireRef } from './read';
import { copyVideo, createPlayback, deleteLessonVideos, getVideoVersion } from './service-client';
import { hasWords } from './source';

function toSeconds(durationMs: number | null | undefined): number | null {
  return durationMs ? Math.round(durationMs / 1000) : null;
}

/** @throws AppError 404 when the organization has no Video Maker video under that library entry. */
export async function requireLibraryVideo(organizationId: string, assetId: string): Promise<TAsset> {
  const asset = await getAssetById(assetId, organizationId);
  if (asset?.provider === VIDEO_MAKER_ASSET_PROVIDER) return asset;

  throw new AppError('Video not found', ErrorCodes.LESSON_VIDEO_NOT_FOUND, 404);
}

/**
 * Adds a lesson's video, as it is now, to the organization's media library. The entry gets its own copy, which costs
 * nothing, and is public when the lesson's video is. Adding the same version again returns the entry there is.
 */
export async function addLessonVideoToLibrary(input: {
  organizationId: string;
  lessonId: string;
  lessonTitle: string;
  language: string;
  videoId?: string;
  profileId: string;
}): Promise<{ assetId: string; created: boolean; isPublished: boolean }> {
  const config = requireLessonVideoService();
  const { organizationId, lessonId } = input;
  const ref = await requireRef(input);
  const version = await getVideoVersion(config, ref.serviceVideoId);
  const source = { organizationId, serviceVideoId: ref.serviceVideoId, version };
  const existing = await getLessonVideoCopy(source);
  if (existing) return toExistingEntry(existing);

  const assetId = randomUUID();
  await noteStoredLessonVideos({ organizationId, lessonId: assetId });
  const copy = await copyVideo(config, {
    videoId: ref.serviceVideoId,
    organizationId,
    lessonId,
    targetId: assetId
  });

  try {
    await saveLibraryCopy({ ref, copy, assetId, title: copy.title || input.lessonTitle, profileId: input.profileId });
  } catch (error) {
    const addedMeanwhile = await getLessonVideoCopy({ ...source, version: copy.version });
    if (!addedMeanwhile) throw error;
    if (addedMeanwhile.ownerId !== assetId) await deleteUnusedCopy(config, { organizationId, lessonId: assetId });

    return toExistingEntry(addedMeanwhile);
  }

  const isPublished = ref.status === 'published' && (await publishCopy(organizationId, assetId, ref.language));

  return { assetId, created: true, isPublished };
}

function toExistingEntry({ ownerId, status }: TLessonVideoRef) {
  return { assetId: ownerId, created: false, isPublished: status === 'published' };
}

/** Deletes the copy of an add that lost to another. One that stays behind is removed a week later, with those of deleted entries. */
async function deleteUnusedCopy(
  config: LessonVideoServiceConfig,
  copy: { organizationId: string; lessonId: string }
): Promise<void> {
  try {
    await deleteLessonVideos(config, copy);
    await forgetStoredLessonVideos(copy);
  } catch (error) {
    console.error('lesson-video: an unused copy could not be deleted', error);
  }
}

/** Whether it worked. A copy that could not be published stays in the library as a draft. */
async function publishCopy(organizationId: string, assetId: string, language: string): Promise<boolean> {
  try {
    await approveLessonVideo({ organizationId, lessonId: assetId, language, viewer: 'team' });

    return true;
  } catch (error) {
    console.error('lesson-video: a video added to the library could not be published', error);

    return false;
  }
}

/**
 * Adds an entry whose video is still to be made from the teacher's own text, so a failed generation keeps the text.
 * @throws AppError 400 for a text of pictures alone.
 */
export async function createLibraryVideo(input: {
  organizationId: string;
  profileId: string;
  title: string;
  text: string;
}): Promise<LibraryAsset> {
  requireLessonVideoService();

  if (!hasWords(input.text)) {
    throw new AppError(
      'Add some words. A video cannot be made from pictures alone.',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'text'
    );
  }

  const entry = toLibraryEntry(input);
  const assetId = randomUUID();
  const asset = await db.transaction(async (tx) => {
    const created = await createAsset({ ...entry, id: assetId }, tx);
    await saveLibraryVideoText({ assetId: created.id, text: input.text }, tx);

    return created;
  });

  return { ...asset, videoMaker: NOT_MADE };
}

/** @throws AppError 400 for a video that was copied from a lesson, which has no text here to make another one from. */
export async function requireLibraryVideoText(assetId: string): Promise<string> {
  const text = await getLibraryVideoText(assetId);
  if (text) return text;

  throw new AppError('This video was made from a lesson. Make a new one there.', ErrorCodes.VALIDATION_ERROR, 400);
}

function toLibraryEntry(input: { organizationId: string; profileId: string; title: string }) {
  return {
    organizationId: input.organizationId,
    kind: 'video',
    provider: VIDEO_MAKER_ASSET_PROVIDER,
    storageProvider: VIDEO_MAKER_ASSET_PROVIDER,
    isExternal: true,
    title: input.title,
    createdByProfileId: input.profileId
  };
}

async function saveLibraryCopy(input: {
  ref: TLessonVideoRef;
  copy: { videoId: string; version: string };
  assetId: string;
  title: string;
  profileId: string;
}): Promise<void> {
  const { ref, copy, assetId } = input;

  await db.transaction(async (tx) => {
    await createAsset(
      {
        ...toLibraryEntry({ organizationId: ref.organizationId, profileId: input.profileId, title: input.title }),
        id: assetId
      },
      tx
    );
    await saveLessonVideoRef(
      {
        organizationId: ref.organizationId,
        courseId: null,
        lessonId: assetId,
        serviceVideoId: copy.videoId,
        contentHash: ref.contentHash,
        language: ref.language,
        theme: ref.theme,
        voiceEnabled: ref.voiceEnabled,
        generatedAt: ref.generatedAt ?? undefined,
        copiedFrom: { serviceVideoId: ref.serviceVideoId, version: copy.version }
      },
      tx
    );
  });
}

export type LibraryAsset = TAsset & {
  /** Set for a Video Maker entry: whether its video is made and students can watch it, its language, and whether one is being made. */
  videoMaker?: { status: TLessonVideoRefStatus | 'not_made'; language: string; isBeingMade: boolean } | null;
};

const NOT_MADE = { status: 'not_made', language: LESSON_VIDEO_DEFAULT_LANGUAGE, isBeingMade: false } as const;

/**
 * Gives Video Maker entries their status, picture and length. The service signs picture addresses for a short time,
 * so none is stored. A slow or unreachable service leaves an entry without a picture, and so does a draft for a
 * student. Other media passes through.
 */
export async function withVideoMakerDetails(
  organizationId: string,
  assets: TAsset[],
  viewer: 'team' | 'student'
): Promise<LibraryAsset[]> {
  const assetIds = assets.filter(({ provider }) => provider === VIDEO_MAKER_ASSET_PROVIDER).map(({ id }) => id);
  const refs = await listLibraryVideoRefs({ organizationId, assetIds });
  const refByAsset = new Map(refs.map((ref) => [ref.ownerId, ref]));
  const videosBeingMade = await getVideosBeingMade(organizationId, assetIds);
  const languageBeingMade = new Map(videosBeingMade.map(({ lessonId, language }) => [lessonId, language]));
  const config = getLessonVideoServiceConfig();
  const signal = AbortSignal.timeout(LESSON_VIDEO_LESSON_WAIT_MS);

  const readDetails = async (asset: TAsset): Promise<LibraryAsset> => {
    if (asset.provider !== VIDEO_MAKER_ASSET_PROVIDER) return { ...asset, videoMaker: null };

    const ref = refByAsset.get(asset.id);
    const status = ref ? (ref.status as TLessonVideoRefStatus) : NOT_MADE.status;
    const language = languageBeingMade.get(asset.id) ?? ref?.language ?? NOT_MADE.language;
    const videoMaker = { status, language, isBeingMade: languageBeingMade.has(asset.id) };
    if (!ref) return { ...asset, videoMaker };

    const isHidden = viewer === 'student' && ref.status !== 'published';
    if (!config || isHidden) return { ...asset, videoMaker };

    const playback = await createPlayback(
      config,
      { videoId: ref.serviceVideoId, organizationId, lessonId: asset.id, viewer, theme: ref.theme },
      signal
    ).catch((error) => {
      console.error('lesson-video: the picture of a library video could not be read', error);

      return null;
    });
    const thumbnailUrl = playback?.posterUrl ?? null;
    const durationSeconds = toSeconds(playback?.durationMs) ?? asset.durationSeconds;

    return { ...asset, thumbnailUrl, durationSeconds, videoMaker };
  };

  return Promise.all(assets.map(readDetails));
}
