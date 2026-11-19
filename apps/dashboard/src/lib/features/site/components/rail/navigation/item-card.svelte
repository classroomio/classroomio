<script lang="ts">
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import type { Snippet } from 'svelte';
  import type { DragHandleProps } from './navigation-utils';

  interface Props {
    title: string;
    subtitle?: string;
    handle?: DragHandleProps;
    collapsible?: boolean;
    defaultOpen?: boolean;
    onremove?: () => void;
    children: Snippet;
  }

  let { title, subtitle, handle, collapsible = false, defaultOpen = false, onremove, children }: Props = $props();

  let isOpen = $state(defaultOpen);

  const showBody = $derived(!collapsible || isOpen);
</script>

<div class="ui:border-border ui:bg-card flex min-w-0 flex-col rounded-md border">
  <div class="flex items-center gap-1 p-1.5">
    {#if handle}
      <Button
        variant="secondary"
        size="icon-xs"
        class="cursor-grab"
        aria-label={$t('site.navigation.reorder')}
        title={$t('site.navigation.reorder_hint')}
        {...handle}
      >
        <GripVerticalIcon />
      </Button>
    {/if}

    {#if collapsible}
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center justify-between gap-2 px-1 text-left"
        aria-expanded={isOpen}
        onclick={() => (isOpen = !isOpen)}
      >
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium">{title}</span>
          {#if subtitle}
            <span class="ui:text-muted-foreground block truncate text-xs">{subtitle}</span>
          {/if}
        </span>
        <ChevronDownIcon class={['size-4 shrink-0 transition-transform', isOpen ? 'rotate-180' : '']} />
      </button>
    {:else}
      <span class="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</span>
    {/if}

    {#if onremove}
      <Button variant="secondary" size="icon-xs" aria-label={$t('site.navigation.remove')} onclick={onremove}>
        <Trash2Icon />
      </Button>
    {/if}
  </div>

  {#if showBody}
    <div class="ui:border-border flex flex-col gap-3 border-t p-2">
      {@render children()}
    </div>
  {/if}
</div>
