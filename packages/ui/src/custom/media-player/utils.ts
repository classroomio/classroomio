export {
  getYoutubeVideoId,
  formatYoutubeEmbedUrl,
  isValidYoutubeUrl as isYoutubeUrl,
  toCanonicalYoutubeUrl,
  extractVimeoDetails,
  isValidVimeoUrl,
  isValidVimeoUrl as isVimeoUrl,
  isValidVimeoUrl as isValidVimeoLink,
  extractVimeoVideoId as getVimeoVideoId,
  extractVimeoDetails as getVimeoVideoDetails,
  toCanonicalVimeoUrl,
  formatVimeoEmbedUrl,
  formatVimeoEmbedUrl as toVimeoEmbedUrl,
  isGoogleDriveUrl,
  getVideoMediaType,
  getVideoType,
  type VideoMediaType,
  type VimeoVideoDetails
} from '@cio/utils';

/**
 * Whether an HLS request URL carries its access token in the path (`/hls/{assetId}/t/{token}/...`).
 * Those responses allow any origin (`Access-Control-Allow-Origin: *`), which browsers refuse for credentialed requests.
 */
export function isHlsPathTokenUrl(url: string): boolean {
  return /\/hls\/[^/]+\/t\/[^/]+\//.test(url);
}
