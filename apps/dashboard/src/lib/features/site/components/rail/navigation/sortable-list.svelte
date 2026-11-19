<script lang="ts" generics="TItem extends { id: string }">
  import { dndzone } from 'svelte-dnd-action';
  import type { Snippet } from 'svelte';
  import { moveListItem, type DragHandleProps } from './navigation-utils';

  interface Props {
    items: TItem[];
    type: string;
    onreorder: (items: TItem[]) => void;
    row: Snippet<[TItem, number, DragHandleProps]>;
  }

  const FLIP_DURATION_MS = 150;

  let { items, type, onreorder, row }: Props = $props();

  let draggingItems = $state.raw<TItem[] | null>(null);
  let dragDisabled = $state(true);

  const displayedItems = $derived(draggingItems ?? items);

  function createHandleProps(index: number): DragHandleProps {
    return {
      onmousedown: (event) => {
        event.preventDefault();
        dragDisabled = false;
      },
      ontouchstart: () => {
        dragDisabled = false;
      },
      onkeydown: (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

        event.preventDefault();
        onreorder(moveListItem(items, index, event.key === 'ArrowUp' ? index - 1 : index + 1));
      }
    };
  }

  function handleConsider(event: CustomEvent<{ items: TItem[] }>) {
    draggingItems = event.detail.items;
  }

  function handleFinalize(event: CustomEvent<{ items: TItem[] }>) {
    draggingItems = null;
    dragDisabled = true;
    onreorder(event.detail.items);
  }
</script>

<div
  class="flex flex-col gap-2"
  use:dndzone={{ items: displayedItems, flipDurationMs: FLIP_DURATION_MS, dragDisabled, type, dropTargetStyle: {} }}
  onconsider={handleConsider}
  onfinalize={handleFinalize}
>
  {#each displayedItems as item, index (item.id)}
    {@render row(item, index, createHandleProps(index))}
  {/each}
</div>
