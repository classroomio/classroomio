<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import type { BlockViewProps } from '../../utils/types';
  import { getImageViewLabels } from '../image/image-labels';
  import { t } from '$lib/utils/functions/translations';
  import { getProcessLabels } from './process-labels';

  let { block }: BlockViewProps<'process'> = $props();

  const imageLabels = $derived(getImageViewLabels($t));
</script>

<Block.Process
  steps={block.data.steps}
  labels={getProcessLabels($t)}
  enlargeLabel={imageLabels.enlargeLabel}
  lightboxLabels={imageLabels.lightboxLabels}
  testId="block-process"
/>
