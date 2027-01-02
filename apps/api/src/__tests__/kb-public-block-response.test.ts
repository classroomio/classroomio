import { describe, expect, it } from 'vitest';

import type { LessonBlock } from '@cio/core/services/block/block-view';
import { toPublicKbBlock } from '@api/services/v1/kb/responses';

function blockOf(type: string, data: Record<string, unknown>) {
  return {
    id: 'block-1',
    placementId: 'placement-1',
    type,
    position: 'a0',
    version: 1,
    data,
    contents: {}
  } as unknown as LessonBlock;
}

describe('toPublicKbBlock', () => {
  it('drops the storage key from a video block', () => {
    const block = blockOf('video', {
      type: 'upload',
      link: 'https://cdn.test/v.mp4',
      assetId: 'asset-1',
      key: 'org/v.mp4'
    });

    const publicBlock = toPublicKbBlock(block);

    expect(publicBlock.data).toMatchObject({ assetId: 'asset-1', link: 'https://cdn.test/v.mp4' });
    expect(publicBlock.data).not.toHaveProperty('key');
  });

  it('drops storage keys from videos nested in tabs and keeps the other tabs as they are', () => {
    const block = blockOf('tabs', {
      tabs: [
        {
          id: 't1',
          title: 'Intro',
          content: '',
          media: {
            kind: 'video',
            data: { type: 'upload', link: 'https://cdn.test/a.mp4', assetId: 'asset-a', key: 'org/a.mp4' }
          }
        },
        { id: 't2', title: 'Notes', content: '' }
      ]
    });

    const publicBlock = toPublicKbBlock(block);
    const tabs = (publicBlock.data as { tabs: Array<{ media?: { data: Record<string, unknown> } }> }).tabs;

    expect(tabs[0].media?.data).toMatchObject({ assetId: 'asset-a', link: 'https://cdn.test/a.mp4' });
    expect(tabs[0].media?.data).not.toHaveProperty('key');
    expect(tabs[1]).toEqual({ id: 't2', title: 'Notes', content: '' });
  });
});
