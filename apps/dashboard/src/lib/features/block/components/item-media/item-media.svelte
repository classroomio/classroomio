<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import type { TBlockItemMedia, TVideoBlockData } from '@cio/utils/validation/block';
  import { findBlockViewHost } from '../../utils/block-host';
  import type { BlockViewModel } from '../../utils/types';
  import { t } from '$lib/utils/functions/translations';
  import { getImageViewLabels } from '../image/image-labels';

  interface Props {
    media: TBlockItemMedia | undefined;
    blockId: string;
    itemId: string;
    index: number;
    testId: string;
  }

  let { media, blockId, itemId, index, testId }: Props = $props();

  const host = findBlockViewHost();
  const imageLabels = $derived(getImageViewLabels($t));

  function videoModel(data: TVideoBlockData): BlockViewModel<'video'> {
    return { id: `${blockId}-${itemId}`, type: 'video', data, content: '' };
  }
</script>

{#if media?.kind === 'image'}
  <div class="flex flex-col gap-2" data-testid={`${testId}-image`}>
    <Block.Image
      url={media.data.url}
      alt={media.data.alt ?? ''}
      fit={media.data.fit ?? 'cover'}
      enlargeLabel={imageLabels.enlargeLabel}
      lightboxLabels={imageLabels.lightboxLabels}
    />
  </div>
{:else if media?.kind === 'video' && host}
  <div class="flex flex-col gap-2" data-testid={`${testId}-video`}>
    {@render host.videoPlayer({ block: videoModel(media.data), index })}
  </div>
{/if}
