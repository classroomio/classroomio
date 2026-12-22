<script lang="ts">
  import CornerLeftUpIcon from '@lucide/svelte/icons/corner-left-up';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import * as Command from '@cio/ui/base/command';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { listKbPageAncestors, listKbPageMoveTargets, searchKbPages } from '../utils/kb-page-navigation-utils';
  import type { SidebarKbPageItem } from '../utils/types';

  interface Props {
    open?: boolean;
    kbPageId: string;
    pages: SidebarKbPageItem[];
    currentParentId: string | null;
    onMove: (parentId: string | null) => void | Promise<void>;
  }

  let { open = $bindable(false), kbPageId, pages, currentParentId, onMove }: Props = $props();

  let query = $state('');

  const targets = $derived(listKbPageMoveTargets(pages, kbPageId));
  const visibleTargets = $derived(query.trim() ? searchKbPages(targets, query, { limit: 50 }) : targets.slice(0, 50));

  function parentPath(kbPage: SidebarKbPageItem) {
    return listKbPageAncestors(pages, kbPage.id)
      .map((ancestor) => displayKbPageTitle(ancestor.title))
      .join(' / ');
  }

  async function handleSelect(parentId: string | null) {
    open = false;
    await onMove(parentId);
  }

  $effect(() => {
    if (!open) query = '';
  });
</script>

<Command.Dialog bind:open shouldFilter={false} title={$t('kb.move.title')} description={$t('kb.move.title')}>
  <Command.Input bind:value={query} placeholder={$t('kb.move.search')} />
  <Command.List class="ui:max-h-[360px] ui:p-1.5">
    {#if currentParentId && !query.trim()}
      <Command.Item value="top-level" onSelect={() => handleSelect(null)}>
        <CornerLeftUpIcon class="ui:size-4 ui:text-muted-foreground" />
        <span>{$t('kb.move.top_level')}</span>
      </Command.Item>
    {/if}

    {#if visibleTargets.length === 0}
      <Command.Empty>{$t('kb.move.empty')}</Command.Empty>
    {:else}
      <Command.Group heading={$t('kb.move.pages')}>
        {#each visibleTargets as target (target.id)}
          {@const path = parentPath(target)}
          <Command.Item
            value={target.id}
            disabled={target.id === currentParentId}
            onSelect={() => handleSelect(target.id)}
          >
            {#if target.icon}
              <span class="ui:w-4 ui:text-center ui:text-sm" aria-hidden="true">{target.icon}</span>
            {:else}
              <FileTextIcon class="ui:size-4 ui:text-muted-foreground" />
            {/if}
            <span class="ui:truncate">{displayKbPageTitle(target.title)}</span>
            {#if path}
              <span class="ui:text-muted-foreground ui:ml-auto ui:truncate ui:text-xs">{path}</span>
            {/if}
          </Command.Item>
        {/each}
      </Command.Group>
    {/if}
  </Command.List>
</Command.Dialog>
