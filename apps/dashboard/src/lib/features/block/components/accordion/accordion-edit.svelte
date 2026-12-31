<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import {
    ACCORDION_BODY_MAX_LENGTH,
    ACCORDION_MAX_ITEMS,
    ACCORDION_TITLE_MAX_LENGTH
  } from '@cio/utils/validation/block';
  import type { BlockEditProps } from '../../utils/types';
  import { t } from '$lib/utils/functions/translations';
  import ItemMediaEdit from '../item-media/item-media-edit.svelte';
  import { getAccordionLabels, getNewItemTitle } from './accordion-labels';
  import {
    addAccordionItem,
    removeAccordionItem,
    setAccordionItemBody,
    setAccordionItemMedia,
    setAccordionItemTitle
  } from './accordion-utils';

  let { block, index, onDataChange, onRequestImage, onRequestVideo }: BlockEditProps<'accordion'> = $props();

  async function addImage(itemId: string) {
    const url = await onRequestImage();
    if (!url) return;

    onDataChange(setAccordionItemMedia(block.data, itemId, { kind: 'image', data: { url } }));
  }

  async function addVideo(itemId: string) {
    const video = await onRequestVideo();
    if (!video) return;

    onDataChange(setAccordionItemMedia(block.data, itemId, { kind: 'video', data: video }));
  }
</script>

<Block.Accordion
  editable
  items={block.data.items}
  maxItems={ACCORDION_MAX_ITEMS}
  titleMaxLength={ACCORDION_TITLE_MAX_LENGTH}
  bodyMaxLength={ACCORDION_BODY_MAX_LENGTH}
  labels={getAccordionLabels($t)}
  testId="block-accordion-edit"
  onTitleInput={(itemId, title) => onDataChange(setAccordionItemTitle(block.data, itemId, title))}
  onBodyInput={(itemId, body) => onDataChange(setAccordionItemBody(block.data, itemId, body))}
  onAddItem={() => onDataChange(addAccordionItem(block.data, getNewItemTitle()))}
  onRemoveItem={(itemId) => onDataChange(removeAccordionItem(block.data, itemId))}
>
  {#snippet content(itemId)}
    {@const item = block.data.items.find((candidate) => candidate.id === itemId)}
    <ItemMediaEdit
      media={item?.media}
      {index}
      testId="block-accordion-media"
      onAddImage={() => void addImage(itemId)}
      onAddVideo={() => void addVideo(itemId)}
      onChange={(media) => onDataChange(setAccordionItemMedia(block.data, itemId, media))}
    />
  {/snippet}
</Block.Accordion>
