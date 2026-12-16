import type { TPublicApiLessonVideo } from '@cio/utils/validation/public-api';

import { completeVideoUpload } from '@cio/core/services/assets/video-upload';

/** Shape persisted on `lesson.videos`, which the internal readers already expect. */
export interface ResolvedLessonVideo {
  type: 'upload' | 'youtube' | 'vimeo' | 'generic';
  link: string;
  key?: string;
  assetId?: string;
}

/**
 * Turns the public `videos[]` into the stored shape, and completes any upload it
 * references.
 *
 * An upload not completed yet through `POST /assets/:assetId/complete` is
 * completed here, so an asset can never be attached without the pipeline that
 * makes it playable.
 * @throws AppError 429 when the organization is already processing another video, as
 * `completeVideoUpload` does with immediate admission.
 */
export async function resolveLessonVideos(
  orgId: string,
  actorId: string,
  videos: TPublicApiLessonVideo[]
): Promise<ResolvedLessonVideo[]> {
  const resolved: ResolvedLessonVideo[] = [];

  for (const video of videos) {
    if (video.type !== 'upload') {
      resolved.push({ type: video.type, link: video.link });
      continue;
    }

    const { storageKey } = await completeVideoUpload(orgId, actorId, video.assetId, 'immediate');
    resolved.push({ type: 'upload', link: '', key: storageKey, assetId: video.assetId });
  }

  return resolved;
}
