import type { ZObject } from 'zapier-platform-core';
import type { TPublicApiImportVideoResponse } from '@cio/utils/validation/public-api';

import { apiRoute } from './api';
import { readErrorReason } from './errors';

export const MAX_VIDEO_LINKS = 4;

export const videoUrlHelpText =
  'A link that downloads the video without signing in, such as a Zoom recording download link or the Web Content Link of a Google Drive file shared with Anyone with the link. ClassroomIO downloads it on its own servers, so large recordings work. Several links separated by commas are imported as separate videos, up to 4.';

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
  const response = await z.request({ ...apiRoute('importVideo'), body: { url, title } });

  return response.data.data as TPublicApiImportVideoResponse;
}

/**
 * Asks ClassroomIO to download each linked video into the media library. Each link is checked before it is
 * queued, so a link that needs a sign-in or is not a video fails the step. Once a link has been queued, a later
 * failure halts the step instead: Zapier replays a failed step by itself, which would import the earlier
 * videos again, and never replays a halted one.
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

  const imported: TPublicApiImportVideoResponse[] = [];

  for (const [index, url] of links.entries()) {
    const numberedTitle = numberTitle(title?.trim() || undefined, index, links.length);

    try {
      imported.push(await importVideo(z, url, numberedTitle));
    } catch (error) {
      if (imported.length === 0) throw error;

      const reason = readErrorReason(error).replace(/\.?$/, '.');
      const earlier = imported.length === 1 ? 'The link before it is' : `The ${imported.length} links before it are`;

      throw new z.errors.HaltedError(
        `Link ${index + 1} of ${links.length} could not be imported: ${reason} ${earlier} already importing, so run this step again with only the remaining links.`
      );
    }
  }

  const [first] = imported;

  return {
    assetId: first.assetId,
    assetIds: imported.map((video) => video.assetId),
    status: first.status,
    hlsStatus: first.hlsStatus,
    fileName: first.title
  };
}
