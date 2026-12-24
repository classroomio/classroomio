import { isValidVimeoUrl, isValidYoutubeUrl } from '@cio/utils';

export type VideoUrlProbeResult = 'playable' | 'unplayable' | 'unknown';

export type ProbeVideoElement = Pick<
  HTMLVideoElement,
  'addEventListener' | 'removeEventListener' | 'removeAttribute' | 'load'
> & {
  preload: string;
  muted: boolean;
  src: string;
};

type ProbeVideoUrlOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  createVideoElement?: () => ProbeVideoElement;
};

const DEFAULT_PROBE_TIMEOUT_MS = 10_000;

/**
 * Loads only the metadata of `url` in an off-page video element. Resolves `playable` once it loads,
 * `unplayable` when the browser rejects the source, and `unknown` when neither happens in time or `signal` aborts.
 */
export function probeVideoUrl(url: string, options: ProbeVideoUrlOptions = {}): Promise<VideoUrlProbeResult> {
  const { signal, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS } = options;
  const video = options.createVideoElement?.() ?? document.createElement('video');

  return new Promise((resolve) => {
    const finish = (result: VideoUrlProbeResult) => {
      clearTimeout(timeout);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('error', handleError);
      signal?.removeEventListener('abort', handleAbort);
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    const handleLoadedMetadata = () => finish('playable');
    const handleError = () => finish('unplayable');
    const handleAbort = () => finish('unknown');
    const timeout = setTimeout(() => finish('unknown'), timeoutMs);

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('error', handleError);
    signal?.addEventListener('abort', handleAbort);
    video.preload = 'metadata';
    video.muted = true;
    video.src = url;
  });
}

/**
 * Returns the links that will play in the HTML5 player but fail to load there. YouTube and Vimeo links
 * play in their own embeds and are never probed.
 */
export async function findUnplayableVideoLinks(
  links: string[],
  probe: (url: string) => Promise<VideoUrlProbeResult> = probeVideoUrl
): Promise<string[]> {
  const html5Links = links.filter((link) => !isValidYoutubeUrl(link) && !isValidVimeoUrl(link));
  const results = await Promise.all(html5Links.map((link) => probe(link)));

  return html5Links.filter((_, index) => results[index] === 'unplayable');
}
