import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/assets', () => ({ getAssetsByIds: vi.fn() }));
vi.mock('@cio/db/queries/course', () => ({ getOrgIdByCourseId: vi.fn() }));
vi.mock('@cio/core/services/assets/assets', () => ({
  getVimeoMetadataService: vi.fn(),
  getYouTubeMetadataService: vi.fn(),
  signHlsPlaybackUrl: vi.fn()
}));
vi.mock('@cio/core/utils/s3', () => ({ generateVideoDownloadPresignedUrls: vi.fn() }));

import { getAssetsByIds } from '@cio/db/queries/assets';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { getYouTubeMetadataService, signHlsPlaybackUrl } from '@cio/core/services/assets/assets';
import { generateVideoDownloadPresignedUrls } from '@cio/core/utils/s3';
import {
  assertHeroVideoInOrg,
  buildHeroVideoFromInput,
  resolveCourseLandingPageHeroVideo,
  resolvePublicHeroVideo
} from '@api/services/assets/hero-video';

const ORG_ID = 'org-1';
const COURSE_ID = 'course-1';
const ASSET_ID = '55555555-5555-4555-8555-555555555555';
const YOUTUBE_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

const hlsAsset = (overrides: Record<string, unknown> = {}) =>
  ({
    id: ASSET_ID,
    kind: 'video',
    provider: 'upload',
    title: 'Welcome',
    thumbnailUrl: 'https://cdn.test/thumb.jpg',
    hlsManifestKey: `${ASSET_ID}/hls/master.m3u8`,
    storageKey: `${ASSET_ID}/source.mp4`,
    sourceUrl: null,
    ...overrides
  }) as never;

const storedUpload = { type: 'upload' as const, link: `/hls/${ASSET_ID}/hls/master.m3u8`, assetId: ASSET_ID };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOrgIdByCourseId).mockResolvedValue(ORG_ID);
});

describe('resolvePublicHeroVideo', () => {
  it('signs the HLS manifest of an upload in the organization', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([hlsAsset()]);
    vi.mocked(signHlsPlaybackUrl).mockResolvedValue({ url: 'https://cdn.test/signed.m3u8' } as never);

    const result = await resolvePublicHeroVideo(storedUpload, ORG_ID);

    expect(getAssetsByIds).toHaveBeenCalledWith([ASSET_ID], ORG_ID);
    expect(signHlsPlaybackUrl).toHaveBeenCalledWith(ASSET_ID, 'hls/master.m3u8');
    expect(result).toEqual({
      type: 'upload',
      url: 'https://cdn.test/signed.m3u8',
      hls: true,
      thumbnailUrl: 'https://cdn.test/thumb.jpg',
      title: 'Welcome'
    });
  });

  it('presigns a plain upload', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([hlsAsset({ hlsManifestKey: null })]);
    vi.mocked(generateVideoDownloadPresignedUrls).mockResolvedValue({
      [`${ASSET_ID}/source.mp4`]: 'https://cdn.test/source.mp4?sig'
    });

    const result = await resolvePublicHeroVideo(storedUpload, ORG_ID);

    expect(result).toMatchObject({ url: 'https://cdn.test/source.mp4?sig', hls: false });
  });

  it('plays nothing when the upload belongs to another organization', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([]);

    await expect(resolvePublicHeroVideo(storedUpload, ORG_ID)).resolves.toBeNull();
    expect(signHlsPlaybackUrl).not.toHaveBeenCalled();
  });

  it('passes a YouTube link through with its thumbnail', async () => {
    const result = await resolvePublicHeroVideo({ type: 'youtube', link: YOUTUBE_URL }, ORG_ID);

    expect(result).toEqual({
      type: 'youtube',
      url: YOUTUBE_URL,
      hls: false,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      title: null
    });
    expect(getAssetsByIds).not.toHaveBeenCalled();
  });
});

describe('assertHeroVideoInOrg', () => {
  it('accepts a video asset of the organization', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([hlsAsset()]);

    await expect(assertHeroVideoInOrg(storedUpload, ORG_ID)).resolves.toBeUndefined();
  });

  it.each([
    ['an asset of another organization', []],
    ['an asset that is not a video', [hlsAsset({ kind: 'image' })]]
  ])('rejects %s with 400', async (_label, assets) => {
    vi.mocked(getAssetsByIds).mockResolvedValue(assets as never);

    await expect(assertHeroVideoInOrg(storedUpload, ORG_ID)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('skips link videos', async () => {
    await expect(assertHeroVideoInOrg({ type: 'youtube', link: YOUTUBE_URL }, ORG_ID)).resolves.toBeUndefined();
    expect(getAssetsByIds).not.toHaveBeenCalled();
  });
});

describe('buildHeroVideoFromInput', () => {
  it('builds an HLS upload from a library video', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([hlsAsset()]);

    const video = await buildHeroVideoFromInput({ assetId: ASSET_ID }, ORG_ID);

    expect(video).toMatchObject({
      type: 'upload',
      link: `/hls/${ASSET_ID}/hls/master.m3u8`,
      assetId: ASSET_ID,
      metadata: { hls: true, title: 'Welcome' }
    });
  });

  it('keeps a Google Drive library video as a Drive video', async () => {
    const driveUrl = 'https://drive.google.com/file/d/abc123/preview';
    vi.mocked(getAssetsByIds).mockResolvedValue([
      hlsAsset({ provider: 'google_drive', hlsManifestKey: null, storageKey: null, sourceUrl: driveUrl })
    ]);

    const video = await buildHeroVideoFromInput({ assetId: ASSET_ID }, ORG_ID);

    expect(video).toMatchObject({ type: 'google_drive', link: driveUrl, assetId: ASSET_ID });
  });

  it('rejects a library id from another organization', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([]);

    await expect(buildHeroVideoFromInput({ assetId: ASSET_ID }, ORG_ID)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('builds a YouTube video from a link', async () => {
    vi.mocked(getYouTubeMetadataService).mockResolvedValue({
      sourceUrl: YOUTUBE_URL,
      title: 'Intro',
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'
    } as never);

    const video = await buildHeroVideoFromInput({ url: YOUTUBE_URL }, ORG_ID);

    expect(video).toMatchObject({ type: 'youtube', link: YOUTUBE_URL, metadata: { title: 'Intro' } });
  });

  it('keeps another link as a generic video', async () => {
    const video = await buildHeroVideoFromInput({ url: 'https://cdn.test/intro.mp4' }, ORG_ID);

    expect(video).toMatchObject({ type: 'generic', link: 'https://cdn.test/intro.mp4' });
  });

  it('returns null to remove the video', async () => {
    await expect(buildHeroVideoFromInput(null, ORG_ID)).resolves.toBeNull();
  });
});

describe('resolveCourseLandingPageHeroVideo', () => {
  it('moves heroVideo into metadata.heroVideo', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([hlsAsset()]);

    const payload = await resolveCourseLandingPageHeroVideo(COURSE_ID, {
      title: 'Course',
      heroVideo: { assetId: ASSET_ID },
      metadata: { goals: 'Learn' }
    });

    expect(payload).not.toHaveProperty('heroVideo');
    expect(payload.title).toBe('Course');
    expect(payload.metadata).toMatchObject({ goals: 'Learn', heroVideo: { type: 'upload', assetId: ASSET_ID } });
  });

  it('clears the hero video with null', async () => {
    const payload = await resolveCourseLandingPageHeroVideo(COURSE_ID, { heroVideo: null });

    expect(payload.metadata).toEqual({ heroVideo: null });
  });

  it('rejects a stored metadata.heroVideo whose asset is in another organization', async () => {
    vi.mocked(getAssetsByIds).mockResolvedValue([]);

    await expect(
      resolveCourseLandingPageHeroVideo(COURSE_ID, { metadata: { heroVideo: storedUpload } })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('leaves an update without a hero video alone', async () => {
    const payload = await resolveCourseLandingPageHeroVideo(COURSE_ID, { title: 'Course' });

    expect(payload).toEqual({ title: 'Course' });
    expect(getOrgIdByCourseId).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing course', async () => {
    vi.mocked(getOrgIdByCourseId).mockResolvedValue(null as never);

    await expect(resolveCourseLandingPageHeroVideo(COURSE_ID, { heroVideo: null })).rejects.toMatchObject({
      statusCode: 404
    });
  });
});
