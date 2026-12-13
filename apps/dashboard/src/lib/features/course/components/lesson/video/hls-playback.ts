import type { HlsCookieGrant } from '@cio/ui/custom/media-player';
import { classroomio, isAuthError } from '$lib/utils/services/api';

/**
 * Build a fully-qualified URL for an HLS manifest or segment from the
 * relative `/hls/{assetId}/{rest}` form stored in a video's `link`.
 * Uses the typed Hono client so the URL goes through the same base every
 * other API call uses (PUBLIC_SERVER_URL locally, `${origin}/proxy/...`
 * in Cloud production — the tenant-router Worker intercepts the latter
 * and streams directly from R2).
 */
export function resolveHlsUrl(rawUrl: string): string {
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;

  const match = rawUrl.match(/^\/?hls\/([^/]+)\/(.+)$/);
  if (!match) return rawUrl;

  const [, assetId, rest] = match;
  const built = classroomio.hls[':assetId']['*'].$url({ param: { assetId } });

  return built.toString().replace(/\/\*$/, '') + '/' + rest;
}

/**
 * Mints the signed-in member's `cio_hls` playback cookie for an asset of their organization.
 * @returns `authExpired` when the session is gone, so the player can ask the viewer to sign in.
 */
export async function mintHlsCookie(assetId: string): Promise<HlsCookieGrant | void> {
  try {
    const response = await classroomio.organization.assets[':assetId'].hls.cookie.$post({
      param: { assetId }
    });
    const body = await response.json();

    return { expiresInSeconds: body.data.expiresInSeconds };
  } catch (error) {
    if (isAuthError(error)) return { authExpired: true };

    throw error;
  }
}
