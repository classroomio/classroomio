import { describe, expect, it } from 'vitest';

import { applyShownVideo } from './lesson-video-utils';

describe('applyShownVideo', () => {
  const blocks = () => [
    { data: { text: 'A note' } },
    {
      data: { language: 'en', videoId: 'video-1', status: 'published', playback: { token: 'old', posterUrl: 'still' } }
    }
  ];

  it('keeps the block on the same video when it is unpublished', () => {
    const list = blocks();

    expect(applyShownVideo(list, { videoId: 'video-1', status: 'draft', token: 'new' })).toBe(true);
    expect(list[1].data).toEqual({
      language: 'en',
      videoId: 'video-1',
      status: 'draft',
      playback: { token: 'new', posterUrl: 'still' }
    });
    expect(list[0]).toEqual(blocks()[0]);
  });

  it('changes every block that shows the video', () => {
    const list = [...blocks(), blocks()[1]];
    applyShownVideo(list, { videoId: 'video-1', status: 'draft', token: 'new' });

    expect(list.slice(1).map(({ data }) => data.status)).toEqual(['draft', 'draft']);
  });

  it('leaves the list alone when no block shows the video', () => {
    const list = blocks();

    expect(applyShownVideo(list, { videoId: 'video-2', status: 'draft', token: 'new' })).toBe(false);
    expect(list).toEqual(blocks());
  });

  it('asks for the blocks again when the one that shows the video has nothing to play', () => {
    const list = [{ data: { language: 'en', videoId: 'video-1', status: 'draft' } }];

    expect(applyShownVideo(list, { videoId: 'video-1', status: 'published', token: 'new' })).toBe(false);
    expect(list[0].data).not.toHaveProperty('playback');
  });
});
