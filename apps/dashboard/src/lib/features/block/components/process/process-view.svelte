<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import type { BlockViewProps } from '../../utils/types';
  import { getImageViewLabels } from '../image/image-labels';
  import { getProcessLabels } from './process-labels';

  let { block }: BlockViewProps<'process'> = $props();

  const imageLabels = getImageViewLabels();
</script>

<Block.Process
  steps={block.data.steps}
  labels={getProcessLabels()}
  enlargeLabel={imageLabels.enlargeLabel}
  lightboxLabels={imageLabels.lightboxLabels}
  testId="block-process"
/>
