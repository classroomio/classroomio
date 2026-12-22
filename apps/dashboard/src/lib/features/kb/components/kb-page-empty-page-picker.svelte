<script lang="ts">
  import FileIcon from '@lucide/svelte/icons/file';
  import LayoutTemplateIcon from '@lucide/svelte/icons/layout-template';
  import ListTreeIcon from '@lucide/svelte/icons/list-tree';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import type { Component } from 'svelte';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';

  export type KbPageEmptyPageOption = 'empty' | 'table_of_contents' | 'templates' | 'import';

  interface PickerItem {
    id: KbPageEmptyPageOption;
    label: string;
    icon: Component;
  }

  interface Props {
    onSelect: (option: KbPageEmptyPageOption) => void;
    /** Ignores keyboard selection while something else, such as a dialog, has the keyboard. */
    paused?: boolean;
    class?: string;
  }

  let { onSelect, paused = false, class: className = '' }: Props = $props();

  const items: PickerItem[] = [
    { id: 'empty', label: 'kb.empty_page.empty', icon: FileIcon },
    { id: 'table_of_contents', label: 'kb.empty_page.with_table_of_contents', icon: ListTreeIcon },
    { id: 'templates', label: 'kb.empty_page.templates', icon: LayoutTemplateIcon },
    { id: 'import', label: 'kb.empty_page.import', icon: UploadIcon }
  ];

  let selectedIndex = $state(0);

  function selectItem(index: number) {
    selectedIndex = index;
    onSelect(items[index].id);
  }

  let listElement = $state<HTMLUListElement>();

  /** Keys typed into another control, such as a sidebar link or the title, belong to that control. */
  function isForeignTarget(target: EventTarget | null) {
    if (!(target instanceof Element) || target === document.body) return false;
    if (listElement?.contains(target)) return false;

    return Boolean(
      target.closest('a, button, input, select, [contenteditable="true"], [role="menu"], [role="dialog"]')
    );
  }

  function handleKeydown(event: KeyboardEvent) {
    if (paused || isForeignTarget(event.target)) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selectedIndex = (selectedIndex + 1) % items.length;
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      selectedIndex = (selectedIndex - 1 + items.length) % items.length;
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      onSelect(items[selectedIndex].id);
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<div class={cn('flex flex-col gap-3 py-1', className)}>
  <p class="ui:text-muted-foreground text-sm leading-relaxed">
    {$t('kb.empty_page.hint')}
  </p>

  <ul bind:this={listElement} class="flex flex-col gap-0.5" role="listbox" aria-label={$t('kb.empty_page.aria_label')}>
    {#each items as item, index (item.id)}
      {@const Icon = item.icon}
      <li role="presentation">
        <button
          type="button"
          role="option"
          aria-selected={selectedIndex === index}
          class={cn(
            'flex w-full max-w-md items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
            selectedIndex === index ? 'ui:bg-muted/70' : 'hover:ui:bg-muted/50'
          )}
          onclick={() => selectItem(index)}
        >
          <Icon size={18} class="ui:text-muted-foreground shrink-0" />
          <span class="ui:text-foreground/80">{$t(item.label)}</span>
        </button>
      </li>
    {/each}
  </ul>
</div>
