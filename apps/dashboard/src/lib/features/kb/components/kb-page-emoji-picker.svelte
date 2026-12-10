<script lang="ts">
  import SearchIcon from '@lucide/svelte/icons/search';
  import type { Snippet } from 'svelte';
  import * as Popover from '@cio/ui/base/popover';
  import { Input } from '@cio/ui/base/input';
  import { Button } from '@cio/ui/base/button';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { KB_PAGE_EMOJI_GROUPS, searchKbPageEmojis } from '../utils/kb-page-emoji';

  interface Props {
    selected?: string | null;
    disabled?: boolean;
    children: Snippet;
    onSelect: (emoji: string | null) => void | Promise<void>;
  }

  let { selected = null, disabled = false, children, onSelect }: Props = $props();

  let open = $state(false);
  let query = $state('');
  let activeGroupId = $state(KB_PAGE_EMOJI_GROUPS[0].id);

  const searchResults = $derived(searchKbPageEmojis(query));
  const isSearching = $derived(query.trim().length > 0);
  const activeGroup = $derived(KB_PAGE_EMOJI_GROUPS.find((group) => group.id === activeGroupId));
  const visibleEmojis = $derived(isSearching ? searchResults : (activeGroup?.emojis ?? []));

  async function choose(emoji: string | null) {
    open = false;
    query = '';
    await onSelect(emoji);
  }
</script>

<Popover.Root bind:open>
  <Popover.Trigger {disabled}>
    {@render children()}
  </Popover.Trigger>
  <Popover.Content align="start" class="w-80 p-0">
    <div class="flex items-center gap-2 border-b px-3 py-2">
      <SearchIcon size={14} class="ui:text-muted-foreground shrink-0" />
      <Input
        bind:value={query}
        placeholder={$t('kb.page.icon_picker.search')}
        class="h-7 border-0 px-0 shadow-none focus-visible:ring-0"
      />
      {#if selected}
        <Button variant="ghost" size="sm" class="h-7 shrink-0 px-2 text-xs" onclick={() => choose(null)}>
          {$t('kb.page.icon_picker.remove')}
        </Button>
      {/if}
    </div>

    {#if !isSearching}
      <div class="flex flex-wrap gap-0.5 border-b px-2 py-1.5">
        {#each KB_PAGE_EMOJI_GROUPS as group (group.id)}
          <button
            type="button"
            class={cn(
              'ui:text-muted-foreground ui:hover:bg-muted shrink-0 rounded-md px-2 py-1 text-xs whitespace-nowrap transition-colors',
              group.id === activeGroupId && 'ui:bg-muted ui:text-foreground font-medium'
            )}
            onclick={() => (activeGroupId = group.id)}
          >
            {$t(`kb.page.emoji_groups.${group.id}`)}
          </button>
        {/each}
      </div>
    {/if}

    <div class="h-56 overflow-y-auto p-2">
      {#if visibleEmojis.length === 0}
        <p class="ui:text-muted-foreground px-1 py-6 text-center text-sm">{$t('kb.page.icon_picker.empty')}</p>
      {:else}
        <div class="grid grid-cols-8 gap-0.5">
          {#each visibleEmojis as item (item.emoji)}
            <button
              type="button"
              title={item.name}
              class={cn(
                'ui:hover:bg-muted flex size-8 items-center justify-center rounded-md text-xl transition-colors',
                item.emoji === selected && 'ui:bg-muted'
              )}
              onclick={() => choose(item.emoji)}
            >
              {item.emoji}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </Popover.Content>
</Popover.Root>
