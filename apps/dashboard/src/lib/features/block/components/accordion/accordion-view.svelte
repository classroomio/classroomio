<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import type { BlockViewProps } from '../../utils/types';
  import { t } from '$lib/utils/functions/translations';
  import ItemMedia from '../item-media/item-media.svelte';
  import { getAccordionLabels } from './accordion-labels';

  let { block, index }: BlockViewProps<'accordion'> = $props();
</script>

<Block.Accordion items={block.data.items} labels={getAccordionLabels($t)} testId="block-accordion">
  {#snippet content(itemId)}
    {@const item = block.data.items.find((candidate) => candidate.id === itemId)}
    <ItemMedia media={item?.media} blockId={block.id} {itemId} {index} testId="block-accordion-media" />
  {/snippet}
</Block.Accordion>
