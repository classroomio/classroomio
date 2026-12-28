<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import BookmarkIcon from '@lucide/svelte/icons/bookmark';
  import GraduationCapIcon from '@lucide/svelte/icons/graduation-cap';
  import LayoutGridIcon from '@lucide/svelte/icons/layout-grid';
  import LifeBuoyIcon from '@lucide/svelte/icons/life-buoy';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import UsersIcon from '@lucide/svelte/icons/users';
  import type { Component } from 'svelte';
  import * as SplitPicker from '@cio/ui/custom/split-picker';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import {
    buildKbTemplatePickerItems,
    countKbTemplatePickerItems,
    filterKbTemplatePickerItems
  } from '../utils/kb-page-template-utils';
  import type { KbSpace, KbTemplatePickerCategory, KbTemplatePickerItem } from '../utils/types';
  import KbPageTemplateCard from './kb-page-template-card.svelte';
  import KbPageTemplateDestinationSelect from './kb-page-template-destination-select.svelte';
  import KbPageTemplatePreview from './kb-page-template-preview.svelte';

  interface Props {
    /** Key of the template being applied, while a request runs. */
    applyingKey: string | null;
    onUse: (item: KbTemplatePickerItem) => void;
    /** Where a new page is created: `private` or a space id. Leave unset when the template fills an existing page. */
    destination?: string;
    /** Spaces offered as destinations. */
    destinationSpaces?: KbSpace[];
    onDestinationChange?: (destination: string) => void;
    class?: string;
  }

  let {
    applyingKey,
    onUse,
    destination,
    destinationSpaces = [],
    onDestinationChange,
    class: className = ''
  }: Props = $props();

  const categories: { id: KbTemplatePickerCategory; icon: Component }[] = [
    { id: 'all', icon: LayoutGridIcon },
    { id: 'classroomio', icon: SparklesIcon },
    { id: 'product_docs', icon: BookOpenIcon },
    { id: 'help_center', icon: LifeBuoyIcon },
    { id: 'team', icon: UsersIcon },
    { id: 'training', icon: GraduationCapIcon },
    { id: 'saved', icon: BookmarkIcon }
  ];

  let query = $state('');
  let category = $state<KbTemplatePickerCategory>('all');
  let selectedKey = $state<string | null>(null);

  const items = $derived(buildKbTemplatePickerItems(kbApi.templates, $t('kb.org.new_page_title')));
  const visibleItems = $derived(filterKbTemplatePickerItems(items, category, query));
  const selectedItem = $derived(visibleItems.find((item) => item.key === selectedKey) ?? visibleItems[0] ?? null);
  const destinationIsPublic = $derived(
    destinationSpaces.some((space) => space.id === destination && space.visibility === 'anyone')
  );
  const isLoadingSaved = $derived(category === 'saved' && kbApi.isLoading && kbApi.templates.length === 0);

  function selectCategory(nextCategory: KbTemplatePickerCategory) {
    category = nextCategory;
    selectedKey = null;
  }

  function use(item: KbTemplatePickerItem) {
    if (applyingKey) return;

    onUse(item);
  }
</script>

<SplitPicker.Root class={cn('rounded-none border-0 border-solid', className)}>
  {#snippet sidebar()}
    <SplitPicker.Search placeholder={$t('kb.templates.search')} bind:value={query} />

    <SplitPicker.Nav label={$t('kb.templates.categories_label')}>
      {#each categories as entry (entry.id)}
        {@const Icon = entry.icon}
        <SplitPicker.NavItem
          active={category === entry.id}
          label={$t(`kb.templates.categories.${entry.id}`)}
          count={countKbTemplatePickerItems(items, entry.id, query)}
          onclick={() => selectCategory(entry.id)}
        >
          {#snippet icon()}
            <Icon size={16} class="ui:text-muted-foreground shrink-0" />
          {/snippet}
        </SplitPicker.NavItem>
      {/each}
    </SplitPicker.Nav>
  {/snippet}

  <div class="flex min-h-0 flex-1 flex-col lg:flex-row">
    <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4">
      <div class="mb-3">
        <h2 class="text-sm font-semibold">{$t(`kb.templates.categories.${category}`)}</h2>
        <p class="ui:text-muted-foreground text-xs">{$t(`kb.templates.category_descriptions.${category}`)}</p>
      </div>

      {#if isLoadingSaved}
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {#each [0, 1] as placeholder (placeholder)}
            <Skeleton class="aspect-[16/9] w-full rounded-lg" />
          {/each}
        </div>
      {:else if visibleItems.length === 0}
        <p class="ui:text-muted-foreground py-10 text-center text-sm">
          {query.trim()
            ? $t('kb.templates.no_match', { query: query.trim() })
            : $t('kb.templates.your_templates_empty')}
        </p>
      {:else}
        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {#each visibleItems as item (item.key)}
            <li class="min-w-0">
              <KbPageTemplateCard
                {item}
                selected={selectedItem?.key === item.key}
                onSelect={() => (selectedKey = item.key)}
                onUse={() => use(item)}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    {#if selectedItem}
      {@const previewItem = selectedItem}
      <aside
        class="flex max-h-[50%] min-h-0 shrink-0 flex-col border-t lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l"
        aria-label={$t('kb.templates.preview')}
      >
        <KbPageTemplatePreview
          item={previewItem}
          loading={applyingKey === previewItem.key}
          disabled={Boolean(applyingKey) && applyingKey !== previewItem.key}
          onUse={() => use(previewItem)}
          note={destinationIsPublic ? $t('kb.templates.destination.public_draft_note') : undefined}
        >
          {#snippet options()}
            {#if destination !== undefined}
              <KbPageTemplateDestinationSelect
                value={destination}
                spaces={destinationSpaces}
                disabled={Boolean(applyingKey)}
                onValueChange={(value) => onDestinationChange?.(value)}
              />
            {/if}
          {/snippet}
        </KbPageTemplatePreview>
      </aside>
    {/if}
  </div>
</SplitPicker.Root>
