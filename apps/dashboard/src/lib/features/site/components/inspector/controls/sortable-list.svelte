<script lang="ts" generics="TItem extends { id: string }">
  import type { Snippet } from 'svelte';
  import { dndzone } from 'svelte-dnd-action';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';

  import { t } from '$lib/utils/functions/translations';

  interface Props {
    items: TItem[];
    onreorder: (items: TItem[]) => void;
    row: Snippet<[TItem, number]>;
  }

  type DndEvent = CustomEvent<{ items: TItem[] }>;

  const FLIP_DURATION_MS = 150;

  let { items, onreorder, row }: Props = $props();

  let draggingItems = $state<TItem[] | null>(null);
  let isDragEnabled = $state(false);

  const visibleItems = $derived(draggingItems ?? items);

  function handleConsider(event: DndEvent) {
    draggingItems = event.detail.items;
  }

  function handleFinalize(event: DndEvent) {
    draggingItems = null;
    isDragEnabled = false;
    onreorder(event.detail.items);
  }
</script>

<div
  class="flex flex-col gap-2"
  use:dndzone={{
    items: visibleItems,
    flipDurationMs: FLIP_DURATION_MS,
    dragDisabled: !isDragEnabled,
    dropTargetStyle: {}
  }}
  onconsider={handleConsider}
  onfinalize={handleFinalize}
>
  {#each visibleItems as item, index (item.id)}
    <div class="ui:bg-background flex items-start gap-1 rounded-md border p-1">
      <button
        type="button"
        class="ui:text-muted-foreground mt-1.5 shrink-0 cursor-grab"
        aria-label={$t('site.inspector.reorder')}
        onmousedown={() => (isDragEnabled = true)}
        ontouchstart={() => (isDragEnabled = true)}
        onmouseup={() => (isDragEnabled = false)}
      >
        <GripVerticalIcon class="size-4" />
      </button>
      <div class="min-w-0 flex-1">
        {@render row(item, index)}
      </div>
    </div>
  {/each}
</div>
