import type { ZObject } from 'zapier-platform-core';
import type { TPublicApiImportVideoResponse } from '@cio/utils/validation/public-api';

import { apiRoute } from './api';
import { readErrorReason } from './errors';

export const MAX_VIDEO_LINKS = 4;

export const videoUrlHelpText =
  'A link that downloads the video without signing in, such as a Zoom recording download link or the Web Content Link of a Google Drive file shared with Anyone with the link, directly or through its folder. ClassroomIO downloads it on its own servers, so large recordings work. Several links separated by commas are imported as separate videos, up to 4.';

export type ImportedVideos = {
  assetId: string;
  assetIds: string[];
  status: string;
  hlsStatus: string;
  fileName: string;
};

/**
 * Splits a mapped value into links. Zapier joins line items with commas, and a comma can also appear inside a
 * link's query string, so a comma only separates links when the next link starts right after it.
 */
export function splitVideoLinks(value: string): string[] {
  return value
    .split(/,\s*(?=https?:\/\/)/i)
    .map((link) => link.trim())
    .filter((link) => link.length > 0);
}

function numberTitle(title: string | undefined, index: number, total: number): string | undefined {
  if (!title || total === 1) return title;

  return `${title} (${index + 1})`;
}

async function importVideo(z: ZObject, url: string, title: string | undefined): Promise<TPublicApiImportVideoResponse> {
  const route = apiRoute('importVideo');
  const body = { url, title };
  const response = await z.request({ ...route, body });

  return response.data.data as TPublicApiImportVideoResponse;
}

function joinPositions(positions: number[]): string {
  if (positions.length <= 1) return positions.join('');

  return `${positions.slice(0, -1).join(', ')} and ${positions[positions.length - 1]}`;
}

/**
 * Asks ClassroomIO to download each linked video into the media library. Links are checked at the same time so a
 * batch stays inside Zapier's 30-second step limit. A link that needs a sign-in or is not a video fails the step
 * when none was queued. Once any link has been queued, a failure halts the step instead: Zapier replays a failed
 * step by itself, which would import the queued videos again, and never replays a halted one.
 * Throws when there are no links or more than MAX_VIDEO_LINKS.
 */
export async function importVideosFromLinks(z: ZObject, rawLinks: string, title?: string): Promise<ImportedVideos> {
  const links = splitVideoLinks(rawLinks);

  if (links.length === 0) {
    throw new z.errors.Error('Video URL is empty.', 'MissingVideoUrl', 400);
  }

  if (links.length > MAX_VIDEO_LINKS) {
    throw new z.errors.Error(
      `Video URL has ${links.length} links. Import at most ${MAX_VIDEO_LINKS} videos per step.`,
      'TooManyVideoLinks',
      400
    );
  }

  const results = await Promise.allSettled(
    links.map((url, index) => {
      const numberedTitle = numberTitle(title?.trim() || undefined, index, links.length);

      return importVideo(z, url, numberedTitle);
    })
  );

  const failed = results.flatMap((result, index) =>
    result.status === 'rejected' ? [{ position: index + 1, reason: result.reason }] : []
  );

  if (failed.length === 0) {
    const imported = results.map((result) => (result as PromiseFulfilledResult<TPublicApiImportVideoResponse>).value);
    const [first] = imported;

    return {
      assetId: first.assetId,
      assetIds: imported.map((video) => video.assetId),
      status: first.status,
      hlsStatus: first.hlsStatus,
      fileName: first.title
    };
  }

  if (failed.length === results.length) throw failed[0].reason;

  const started = results.flatMap((result, index) => (result.status === 'fulfilled' ? [index + 1] : []));
  const failedLabel =
    failed.length === 1
      ? `Link ${failed[0].position}`
      : `Links ${joinPositions(failed.map(({ position }) => position))}`;
  const startedLabel = started.length === 1 ? `Link ${started[0]}` : `Links ${joinPositions(started)}`;
  const startedVerb = started.length === 1 ? 'is' : 'are';
  const reasons =
    failed.length === 1
      ? readErrorReason(failed[0].reason).replace(/\.?$/, '.')
      : failed
          .map(({ position, reason }) => `Link ${position}: ${readErrorReason(reason).replace(/\.?$/, '.')}`)
          .join(' ');

  throw new z.errors.HaltedError(
    `${failedLabel} of ${links.length} could not be imported: ${reasons} ${startedLabel} ${startedVerb} already importing, so run this step again with only the links that failed.`
  );
}
