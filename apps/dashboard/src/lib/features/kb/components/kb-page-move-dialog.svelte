<script lang="ts">
  import CornerLeftUpIcon from '@lucide/svelte/icons/corner-left-up';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import * as Command from '@cio/ui/base/command';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { listKbPageAncestors, listKbPageMoveTargets, searchKbPages } from '../utils/kb-page-navigation-utils';
  import type { KbSidebarDropTarget } from '../utils/kb-sidebar-dnd-utils';
  import type { KbSpace, SidebarKbPageItem } from '../utils/types';

  interface Props {
    open?: boolean;
    kbPageId: string;
    pages: SidebarKbPageItem[];
    spaces: KbSpace[];
    canMoveToSpaces: boolean;
    currentParentId: string | null;
    onMove: (target: KbSidebarDropTarget) => void | Promise<void>;
  }

  let { open = $bindable(false), kbPageId, pages, spaces, canMoveToSpaces, currentParentId, onMove }: Props = $props();

  let query = $state('');

  const moving = $derived(pages.find((kbPage) => kbPage.id === kbPageId));
  const showSpaces = $derived(canMoveToSpaces && !!moving && moving.visibility !== 'private');
  const normalizedQuery = $derived(query.trim().toLowerCase());
  const visibleSpaces = $derived(
    showSpaces ? spaces.filter((space) => space.name.toLowerCase().includes(normalizedQuery)) : []
  );
  const targets = $derived(listKbPageMoveTargets(pages, kbPageId));
  const visibleTargets = $derived(query.trim() ? searchKbPages(targets, query, { limit: 50 }) : targets.slice(0, 50));

  function parentPath(kbPage: SidebarKbPageItem) {
    return listKbPageAncestors(pages, kbPage.id)
      .map((ancestor) => displayKbPageTitle(ancestor.title))
      .join(' / ');
  }

  async function handleSelect(target: KbSidebarDropTarget) {
    open = false;
    await onMove(target);
  }

  $effect(() => {
    if (!open) query = '';
  });
</script>

<Command.Dialog bind:open shouldFilter={false} title={$t('kb.move.title')} description={$t('kb.move.title')}>
  <Command.Input bind:value={query} placeholder={$t('kb.move.search')} />
  <Command.List class="ui:max-h-[360px] ui:p-1.5">
    {#if currentParentId && !query.trim() && !showSpaces}
      <Command.Item value="top-level" onSelect={() => handleSelect({ kind: 'private', ownerId: moving?.ownerId })}>
        <CornerLeftUpIcon class="ui:size-4 ui:text-muted-foreground" />
        <span>{$t('kb.move.top_level')}</span>
      </Command.Item>
    {/if}

    {#if visibleSpaces.length > 0}
      <Command.Group heading={$t('kb.move.spaces')}>
        {#each visibleSpaces as space (space.id)}
          <Command.Item
            value={`space:${space.id}`}
            disabled={!currentParentId && moving?.spaceId === space.id}
            onSelect={() => handleSelect({ kind: 'space', spaceId: space.id })}
          >
            <span class="ui:w-4 ui:text-center ui:text-sm" aria-hidden="true">{space.icon ?? '📁'}</span>
            <span class="ui:truncate">{space.name}</span>
            <span class="ui:text-muted-foreground ui:ml-auto ui:text-xs">{$t('kb.move.top_level')}</span>
          </Command.Item>
        {/each}
      </Command.Group>
    {/if}

    {#if visibleTargets.length === 0 && visibleSpaces.length === 0}
      <Command.Empty>{$t('kb.move.empty')}</Command.Empty>
    {:else if visibleTargets.length > 0}
      <Command.Group heading={$t('kb.move.pages')}>
        {#each visibleTargets as target (target.id)}
          {@const path = parentPath(target)}
          <Command.Item
            value={target.id}
            disabled={target.id === currentParentId}
            onSelect={() => handleSelect({ kind: 'page', kbPageId: target.id, position: 'inside' })}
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
