<script lang="ts">
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import * as Command from '@cio/ui/base/command';
  import { Badge } from '@cio/ui/base/badge';
  import { goto } from '$app/navigation';
  import { t } from '$lib/utils/functions/translations';
  import { tagApi } from '$features/tag/api';
  import { kbApi } from '../api';
  import type { SidebarKbPageItem } from '../utils/types';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';

  interface Props {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    kbPageHref: (kbPageId: string) => string;
  }

  let { open = $bindable(false), onOpenChange, kbPageHref }: Props = $props();

  let query = $state('');
  let selectedTagId = $state<string>('all');

  const tagOptions = $derived.by(() => {
    const options = [{ id: 'all', name: t.get('kb.tags.filter_all') }];

    for (const group of tagApi.tagGroups) {
      for (const tag of group.tags) {
        options.push({ id: tag.id, name: tag.name });
      }
    }

    return options;
  });

  const results = $derived.by(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return kbApi.sidebarKbPages.filter((kbPage) => {
      if (selectedTagId !== 'all' && !kbPage.tags?.some((tag) => tag.id === selectedTagId)) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return (
        kbPage.title.toLowerCase().includes(normalizedQuery) || kbPage.plainText.toLowerCase().includes(normalizedQuery)
      );
    });
  });

  function handleSelect(kbPage: SidebarKbPageItem) {
    open = false;
    void goto(kbPageHref(kbPage.id));
  }

  $effect(() => {
    if (!open) {
      query = '';
      selectedTagId = 'all';
      return;
    }

    void tagApi.getTagGroups();
    void kbApi.listSidebar();
  });
</script>

<Command.Dialog
  bind:open
  {onOpenChange}
  shouldFilter={false}
  title={$t('kb.sidebar.search_modal_title')}
  description={$t('kb.sidebar.search_modal_title')}
>
  <Command.Input bind:value={query} placeholder={$t('kb.sidebar.search_modal_title')} />

  <div class="flex flex-wrap gap-2 border-b px-2 py-2">
    {#each tagOptions as tag (tag.id)}
      <button type="button" onclick={() => (selectedTagId = tag.id)}>
        <Badge variant={selectedTagId === tag.id ? 'default' : 'secondary'}>{tag.name}</Badge>
      </button>
    {/each}
  </div>

  <Command.List class="ui:max-h-[360px] ui:p-2">
    {#if kbApi.isLoading && kbApi.sidebarKbPages.length === 0}
      <div class="ui:text-muted-foreground ui:px-3 ui:py-8 ui:text-center ui:text-sm">
        {$t('kb.editor.loading')}
      </div>
    {:else if results.length === 0}
      <Command.Empty>{$t('kb.workspace.empty_filtered')}</Command.Empty>
    {:else}
      <Command.Group heading={$t('kb.heading')}>
        {#each results as kbPage (kbPage.id)}
          <Command.Item value={kbPage.id} onSelect={() => handleSelect(kbPage)}>
            <FileTextIcon class="ui:size-4 ui:text-muted-foreground" />
            <span class="truncate">{displayKbPageTitle(kbPage.title)}</span>
          </Command.Item>
        {/each}
      </Command.Group>
    {/if}
  </Command.List>
</Command.Dialog>
