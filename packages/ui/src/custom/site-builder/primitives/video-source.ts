export type VideoSource = { kind: 'embed' | 'file'; src: string };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID = /^\d{5,15}$/;
const VIDEO_FILE = /\.(mp4|webm|ogg)$/i;

/**
 * Turns a pasted video URL into something safe to embed: a YouTube or Vimeo player, or a direct video file.
 * Any other page returns null, so a block never frames an arbitrary site.
 */
export function toVideoSource(url: string | undefined): VideoSource | null {
  if (!url) return null;

  if (url.startsWith('/')) {
    return VIDEO_FILE.test(url.split('?')[0]) ? { kind: 'file', src: url } : null;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.replace(/^www\./, '');
  const lastSegment = parsed.pathname.split('/').filter(Boolean).pop() ?? '';

  if (host === 'youtu.be') {
    return YOUTUBE_ID.test(lastSegment)
      ? { kind: 'embed', src: 'https://www.youtube-nocookie.com/embed/' + lastSegment }
      : null;
  }

  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const id = parsed.searchParams.get('v') ?? lastSegment;

    return YOUTUBE_ID.test(id) ? { kind: 'embed', src: 'https://www.youtube-nocookie.com/embed/' + id } : null;
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    return VIMEO_ID.test(lastSegment) ? { kind: 'embed', src: 'https://player.vimeo.com/video/' + lastSegment } : null;
  }

  return VIDEO_FILE.test(parsed.pathname) ? { kind: 'file', src: url } : null;
}
