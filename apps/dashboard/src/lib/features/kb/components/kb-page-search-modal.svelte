<script lang="ts">
  import ClockIcon from '@lucide/svelte/icons/clock';
  import CornerDownLeftIcon from '@lucide/svelte/icons/corner-down-left';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import ZapIcon from '@lucide/svelte/icons/zap';
  import * as Command from '@cio/ui/base/command';
  import { Badge } from '@cio/ui/base/badge';
  import { Kbd } from '@cio/ui/base/kbd';
  import { goto } from '$app/navigation';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { tagApi } from '$features/tag/api';
  import { kbApi } from '../api';
  import type { KbPaletteAction, SidebarKbPageItem } from '../utils/types';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import {
    listKbPageAncestors,
    pickRecentKbPages,
    readRecentKbPageIds,
    searchKbPages
  } from '../utils/kb-page-navigation-utils';

  interface Props {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    kbPageHref: (kbPageId: string) => string;
    actions?: KbPaletteAction[];
    /** Shows the Ask entry for a typed query; off until Ask AI ships. */
    askEnabled?: boolean;
    onAsk?: (question: string) => void;
  }

  let { open = $bindable(false), onOpenChange, kbPageHref, actions = [], askEnabled = false, onAsk }: Props = $props();

  let query = $state('');
  let selectedTagId = $state<string>('all');
  let recentIds = $state<string[]>([]);

  const trimmedQuery = $derived(query.trim());

  const tagOptions = $derived.by(() => {
    const options = [{ id: 'all', name: t.get('kb.tags.filter_all') }];

    for (const group of tagApi.tagGroups) {
      for (const tag of group.tags) {
        options.push({ id: tag.id, name: tag.name });
      }
    }

    return options;
  });

  const taggedPages = $derived(
    selectedTagId === 'all'
      ? kbApi.sidebarKbPages
      : kbApi.sidebarKbPages.filter((kbPage) => kbPage.tags?.some((tag) => tag.id === selectedTagId))
  );

  const pageResults = $derived(
    trimmedQuery
      ? searchKbPages(taggedPages, trimmedQuery, { limit: 8, extraText: wherePage })
      : pickRecentKbPages(taggedPages, recentIds, 5)
  );

  const actionResults = $derived(
    trimmedQuery ? actions.filter((action) => action.label.toLowerCase().includes(trimmedQuery.toLowerCase())) : actions
  );

  function wherePage(kbPage: SidebarKbPageItem) {
    return listKbPageAncestors(kbApi.sidebarKbPages, kbPage.id)
      .map((ancestor) => displayKbPageTitle(ancestor.title))
      .join(' / ');
  }

  function handleSelect(kbPage: SidebarKbPageItem) {
    open = false;
    void goto(kbPageHref(kbPage.id));
  }

  function runAction(action: KbPaletteAction) {
    open = false;
    action.run();
  }

  function handleAsk() {
    const question = trimmedQuery;
    open = false;
    onAsk?.(question);
  }

  $effect(() => {
    if (!open) {
      query = '';
      selectedTagId = 'all';
      return;
    }

    recentIds = $currentOrg.id ? readRecentKbPageIds($currentOrg.id) : [];
    void tagApi.getTagGroups();
    void kbApi.listSidebar();
  });
</script>

<Command.Dialog
  bind:open
  {onOpenChange}
  shouldFilter={false}
  title={$t('kb.palette.title')}
  description={$t('kb.palette.title')}
>
  <Command.Input bind:value={query} placeholder={$t('kb.palette.placeholder')} />

  {#if tagOptions.length > 1}
    <div class="flex flex-wrap gap-1.5 border-b px-3 py-2">
      {#each tagOptions as tag (tag.id)}
        <button type="button" onclick={() => (selectedTagId = tag.id)}>
          <Badge variant={selectedTagId === tag.id ? 'default' : 'secondary'}>{tag.name}</Badge>
        </button>
      {/each}
    </div>
  {/if}

  <Command.List class="ui:max-h-[420px] ui:p-1.5" data-testid="kb-palette">
    {#if kbApi.isLoading && kbApi.sidebarKbPages.length === 0}
      <div class="ui:text-muted-foreground ui:px-3 ui:py-8 ui:text-center ui:text-sm">
        {$t('kb.editor.loading')}
      </div>
    {:else if pageResults.length === 0 && actionResults.length === 0 && !(askEnabled && trimmedQuery)}
      <Command.Empty>{$t('kb.palette.empty')}</Command.Empty>
    {:else}
      {#if pageResults.length > 0}
        <Command.Group heading={trimmedQuery ? $t('kb.palette.pages') : $t('kb.palette.recent')}>
          {#each pageResults as kbPage (kbPage.id)}
            {@const where = wherePage(kbPage)}
            <Command.Item value={`page-${kbPage.id}`} onSelect={() => handleSelect(kbPage)}>
              {#if kbPage.icon}
                <span class="ui:w-4 ui:text-center ui:text-sm" aria-hidden="true">{kbPage.icon}</span>
              {:else if trimmedQuery}
                <FileTextIcon class="ui:size-4 ui:text-muted-foreground" />
              {:else}
                <ClockIcon class="ui:size-4 ui:text-muted-foreground" />
              {/if}
              <span class="ui:truncate">{displayKbPageTitle(kbPage.title)}</span>
              {#if where}
                <span class="ui:text-muted-foreground ui:ml-auto ui:max-w-[45%] ui:truncate ui:text-xs">{where}</span>
              {/if}
            </Command.Item>
          {/each}
        </Command.Group>
      {/if}

      {#if actionResults.length > 0}
        <Command.Group heading={$t('kb.palette.actions')}>
          {#each actionResults as action (action.id)}
            <Command.Item value={`action-${action.id}`} onSelect={() => runAction(action)}>
              <ZapIcon class="ui:size-4 ui:text-muted-foreground" />
              <span>{action.label}</span>
              {#if action.hint}
                <Kbd class="ui:ml-auto">{action.hint}</Kbd>
              {/if}
            </Command.Item>
          {/each}
        </Command.Group>
      {/if}

      {#if askEnabled && trimmedQuery}
        <Command.Group heading={$t('kb.palette.ask_section')}>
          <Command.Item value="ask" onSelect={handleAsk}>
            <SparklesIcon class="ui:size-4 ui:text-muted-foreground" />
            <span class="ui:truncate">{$t('kb.palette.ask', { query: trimmedQuery })}</span>
          </Command.Item>
        </Command.Group>
      {/if}
    {/if}
  </Command.List>

  <div class="ui:text-muted-foreground flex h-9 items-center gap-3.5 border-t px-3.5 text-xs">
    <span class="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd>{$t('kb.palette.move')}</span>
    <span class="flex items-center gap-1.5"
      ><Kbd><CornerDownLeftIcon class="size-3" /></Kbd>{$t('kb.palette.open')}</span
    >
    <span class="flex items-center gap-1.5"><Kbd>esc</Kbd>{$t('kb.palette.close')}</span>
  </div>
</Command.Dialog>
