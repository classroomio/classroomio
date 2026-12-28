import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ completeVideoUpload: vi.fn() }));

vi.mock('@cio/core/services/assets/video-upload', () => ({ completeVideoUpload: mocks.completeVideoUpload }));

import { AppError, ErrorCodes } from '@api/utils/errors';
import { resolveItemVideos } from './videos';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const ASSET_ID = '11111111-1111-4111-8111-111111111111';
const youtube = { type: 'youtube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };

beforeEach(() => {
  mocks.completeVideoUpload.mockReset();
});

describe('resolveItemVideos', () => {
  it('resolves an uploaded video through the organization asset check', async () => {
    mocks.completeVideoUpload.mockResolvedValue({ storageKey: 'videos/a.mp4' });
    const items = [{ id: 'a', video: { type: 'upload', assetId: ASSET_ID } }, { id: 'b' }];

    const resolved = await resolveItemVideos(ORG_ID, ACTOR_ID, 'accordion', { items });

    expect(mocks.completeVideoUpload).toHaveBeenCalledWith(ORG_ID, ACTOR_ID, ASSET_ID, 'queued');
    expect(resolved).toEqual({
      items: [{ id: 'a', video: { type: 'upload', link: '', key: 'videos/a.mp4', assetId: ASSET_ID } }, { id: 'b' }]
    });
  });

  it('rejects a video that is not in the organization', async () => {
    mocks.completeVideoUpload.mockRejectedValue(new AppError('Not found', ErrorCodes.ASSET_NOT_FOUND, 404));
    const tabs = [{ id: 'a', video: { type: 'upload', assetId: ASSET_ID } }];

    await expect(resolveItemVideos(ORG_ID, ACTOR_ID, 'tabs', { tabs })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('keeps a null video, so the item video is removed', async () => {
    const items = [
      { id: 'a', video: null },
      { id: 'b', video: youtube }
    ];

    expect(await resolveItemVideos(ORG_ID, ACTOR_ID, 'accordion', { items })).toEqual({ items });
  });

  it('leaves blocks without item media alone', async () => {
    const input = { cards: [{ id: 'a' }] };

    expect(await resolveItemVideos(ORG_ID, ACTOR_ID, 'flashcards', input)).toBe(input);
  });
});
