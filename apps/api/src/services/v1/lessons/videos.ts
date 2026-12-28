import { getBlockItemsKey, type TBlockType } from '@cio/utils/validation/block';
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
 * @throws AppError 404, 400, 409 or 413 as `completeVideoUpload` does.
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

    const { storageKey } = await completeVideoUpload(orgId, actorId, video.assetId, 'queued');
    resolved.push({ type: 'upload', link: '', key: storageKey, assetId: video.assetId });
  }

  return resolved;
}

type TItemWithVideoSource = Record<string, unknown> & { video?: TPublicApiLessonVideo | null };

/**
 * Replaces the public `video` source on each item of a block, such as a tab or an accordion item, with its stored
 * shape. Input of a type without such items comes back as it is.
 * @throws AppError as `resolveLessonVideos` does.
 */
export async function resolveItemVideos(
  orgId: string,
  actorId: string,
  type: TBlockType,
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const itemsKey = getBlockItemsKey(type);
  if (!itemsKey) return input;

  const resolvedItems: Record<string, unknown>[] = [];

  for (const item of input[itemsKey] as TItemWithVideoSource[]) {
    if (!item.video) {
      resolvedItems.push(item);
      continue;
    }

    const [video] = await resolveLessonVideos(orgId, actorId, [item.video]);
    resolvedItems.push({ ...item, video });
  }

  return { ...input, [itemsKey]: resolvedItems };
}
