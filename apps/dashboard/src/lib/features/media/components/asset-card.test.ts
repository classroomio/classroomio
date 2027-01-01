// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/svelte/svelte5';
import { afterEach, describe, expect, it, vi } from 'vitest';

const passthrough = vi.hoisted(
  () => (anchor: unknown, props: { children?: (anchor: unknown) => void }) => props.children?.(anchor)
);

vi.mock('@cio/ui/base/dropdown-menu', () => ({
  Root: passthrough,
  Trigger: passthrough,
  Content: passthrough,
  Item: passthrough,
  Separator: () => {}
}));
vi.mock('@cio/ui', () => ({
  Tooltip: { Provider: passthrough, Root: passthrough, Trigger: passthrough, Content: passthrough }
}));
vi.mock('$features/media/utils', () => ({
  formatBytes: String,
  formatUsageDate: String,
  getAssetDisplayName: ({ title }: { title: string }) => title,
  getKindIcon: () => () => {},
  isUnfinishedVideoUpload: () => false,
  isVideoMakerAsset: () => false
}));
vi.mock('$features/course/components/lesson/video/video-card-utils', () => ({ formatVideoDuration: () => '0:34' }));
vi.mock('$lib/utils/functions/translations', () => {
  const translate = (key: string) => key;

  return {
    t: Object.assign(translate, {
      get: translate,
      subscribe: (run: (value: typeof translate) => void) => {
        run(translate);

        return () => {};
      }
    })
  };
});

import AssetCard from './asset-card.svelte';

const asset = { id: 'asset-1', kind: 'document', provider: 'upload', status: 'active', title: 'Guide.pdf' };

describe('AssetCard', () => {
  afterEach(cleanup);

  it('offers Delete only when the viewer may delete media', () => {
    const forTutor = render(AssetCard, { props: { asset } as never });
    expect(forTutor.queryByText('media_manager.actions.edit')).not.toBeNull();
    expect(forTutor.queryByText('media_manager.actions.delete')).toBeNull();
    cleanup();

    const forAdmin = render(AssetCard, { props: { asset, onDelete: vi.fn() } as never });
    expect(forAdmin.queryByText('media_manager.actions.delete')).not.toBeNull();
  });
});
