<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Command from '@cio/ui/base/command';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import CheckIcon from '@lucide/svelte/icons/check';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { t } from '$lib/utils/functions/translations';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { snackbar } from '$features/ui/snackbar/store';
  import type { SidebarSwitcherConfig, SidebarSwitcherOption } from './utils/types';

  interface Props {
    config: SidebarSwitcherConfig;
    onNavigate: () => void;
  }

  let { config, onNavigate }: Props = $props();

  const search = new DebouncedSearch({ onApply: (value) => config.onSearch?.(value) });

  const visibleOptions = $derived.by(() => {
    if (!config.options || config.onSearch) return config.options;

    const needle = search.draft.trim().toLowerCase();
    if (!needle) return config.options;

    return config.options.filter((option) => option.title.toLowerCase().includes(needle));
  });

  async function navigateTo(href: string) {
    try {
      await goto(resolve(href, {}));
      onNavigate();
    } catch {
      snackbar.error('sidebar_switcher.navigation_failed');
    }
  }

  function openOption(option: SidebarSwitcherOption) {
    if (option.isLocked) return;

    if (option.id === config.currentId) {
      onNavigate();
      return;
    }

    void navigateTo(option.href);
  }

  function retryLoad() {
    if (config.onSearch && search.draft.trim()) {
      config.onSearch(search.draft);
      return;
    }

    config.onOpen();
  }

  onDestroy(() => search.destroy());
</script>

<div class="sidebar-switcher">
  <Command.Root shouldFilter={false} loop class="bg-transparent">
    <div
      class="switcher-search ui:border-border mb-1.5 rounded-[10px] border [&_[data-slot=command-input-wrapper]]:h-10 [&_[data-slot=command-input-wrapper]]:border-b-0 [&_[data-slot=command-input-wrapper]]:pr-3"
    >
      <Command.Input
        value={search.draft}
        oninput={(event) => search.input(event.currentTarget.value)}
        placeholder={config.searchPlaceholder}
        aria-label={config.searchPlaceholder}
      />
    </div>

    <Command.List class="max-h-64">
      {#if config.failed}
        <div class="flex items-center justify-between gap-2 px-3 py-2">
          <p class="ui:text-muted-foreground text-sm">{$t('sidebar_switcher.load_failed')}</p>
          <Button size="sm" variant="outline" onclick={retryLoad}>{$t('sidebar_switcher.retry')}</Button>
        </div>
      {:else if visibleOptions === null}
        <div class="flex flex-col gap-2 px-3 py-2">
          <Skeleton class="h-4 w-40" />
          <Skeleton class="h-4 w-32" />
          <Skeleton class="h-4 w-36" />
        </div>
      {:else if visibleOptions.length === 0}
        <p class="ui:text-muted-foreground px-3 py-2.5 text-sm">{$t('sidebar_switcher.no_matches')}</p>
      {:else}
        {#each visibleOptions as option (option.id)}
          {@const isCurrent = option.id === config.currentId}
          <Command.Item
            value={option.id}
            disabled={option.isLocked}
            onSelect={() => openOption(option)}
            aria-current={isCurrent ? 'page' : undefined}
            class={['h-9 cursor-pointer gap-2 rounded-lg px-3', isCurrent && 'switcher-current font-medium']}
          >
            <span class="flex size-4 flex-none">
              {#if isCurrent}
                <CheckIcon class="custom ui:text-primary size-4" strokeWidth={2.4} />
              {/if}
            </span>
            <span class="truncate">{option.title}</span>
            {#if isCurrent}
              <span class="sr-only">{$t('sidebar_switcher.current')}</span>
            {/if}
            {#if option.isLocked}
              <LockIcon class="ml-auto size-3.5" aria-label={$t('generic.locked')} />
            {/if}
          </Command.Item>
        {/each}
      {/if}
    </Command.List>

    <Command.Separator forceMount class="mx-1 my-1.5" />

    <Command.Item
      value="sidebar-switcher-footer"
      onSelect={() => void navigateTo(config.footerHref)}
      class="switcher-footer h-9 cursor-pointer rounded-lg px-3 font-medium"
    >
      {config.footerLabel}
    </Command.Item>
  </Command.Root>
</div>

<style>
  .sidebar-switcher :global(.switcher-current),
  .sidebar-switcher :global(.switcher-footer) {
    color: var(--primary);
  }

  .sidebar-switcher :global(.switcher-current) {
    background-color: color-mix(in oklch, var(--primary) 10%, transparent);
  }

  .sidebar-switcher :global(.switcher-current[aria-selected='true']) {
    background-color: color-mix(in oklch, var(--primary) 15%, transparent);
  }

  .switcher-search:focus-within {
    border-color: color-mix(in oklch, var(--primary) 45%, transparent);
  }
</style>
