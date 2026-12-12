import { describe, expect, it } from 'vitest';
import { getThumbnailSourceKey, resolveVideoThumbnailUrl, youtubeThumbnailUrl } from '../src/functions/video-thumbnail';

describe('youtubeThumbnailUrl', () => {
  it('derives the hqdefault image from a watch link', () => {
    expect(youtubeThumbnailUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );
  });

  it('returns null for non-YouTube links', () => {
    expect(youtubeThumbnailUrl('https://vimeo.com/123')).toBeNull();
    expect(youtubeThumbnailUrl(null)).toBeNull();
  });
});

describe('resolveVideoThumbnailUrl', () => {
  const link = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

  it('prefers the asset thumbnail', () => {
    expect(resolveVideoThumbnailUrl({ link }, 'https://cdn/x.jpg')).toBe('https://cdn/x.jpg');
  });

  it('falls back to the YouTube image', () => {
    expect(resolveVideoThumbnailUrl({ link }, null)).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  });

  it('returns null when nothing resolves', () => {
    expect(resolveVideoThumbnailUrl({ link: 'https://cdn/video.mp4' }, null)).toBeNull();
  });
});

describe('getThumbnailSourceKey', () => {
  const base = { kind: 'video', provider: 'upload' };

  it('uses the uploaded file when there is one', () => {
    expect(getThumbnailSourceKey({ ...base, storageKey: 'a/source.mp4' })).toBe('a/source.mp4');
  });

  it('uses the lowest HLS rendition for an HLS-only upload', () => {
    expect(
      getThumbnailSourceKey({
        ...base,
        hlsManifestKey: 'abc/master.m3u8',
        metadata: { hlsRenditions: ['p360', 'p720', 'p1080'] }
      })
    ).toBe('abc/p360/playlist.m3u8');
  });

  it('returns null for an upload with no source object', () => {
    expect(getThumbnailSourceKey({ ...base })).toBeNull();
    expect(getThumbnailSourceKey({ ...base, hlsManifestKey: 'abc/master.m3u8', metadata: {} })).toBeNull();
  });

  it('returns null for videos that are not uploads', () => {
    expect(getThumbnailSourceKey({ kind: 'video', provider: 'youtube', storageKey: 'x' })).toBeNull();
  });
});
