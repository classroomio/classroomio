<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import type { BlockViewProps } from '../../utils/types';
  import { getImageViewLabels } from './image-labels';

  let { block }: BlockViewProps<'image'> = $props();

  const labels = getImageViewLabels();
</script>

<Block.Image
  url={block.data.url}
  alt={block.data.alt ?? ''}
  fit={block.data.fit ?? 'cover'}
  editable={false}
  enlargeLabel={labels.enlargeLabel}
  lightboxLabels={labels.lightboxLabels}
/>
