<script lang="ts">
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import Columns2Icon from '@lucide/svelte/icons/columns-2';
  import Columns3Icon from '@lucide/svelte/icons/columns-3';
  import Columns4Icon from '@lucide/svelte/icons/columns-4';
  import LockIcon from '@lucide/svelte/icons/lock';
  import SearchIcon from '@lucide/svelte/icons/search';
  import SquareIcon from '@lucide/svelte/icons/square';
  import { SvelteSet } from 'svelte/reactivity';
  import * as InputGroup from '@cio/ui/base/input-group';
  import { SITE_BLOCK_COMPONENTS, SiteIcon } from '@cio/ui/custom/site-builder';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { toSiteBlockTranslationKey } from '../../utils/labels';
  import { buildLibraryGroups, type LibraryBlockSource, type LibraryTile } from './utils/add-library';

  const session = getSiteEditorContext();

  const blockSources: LibraryBlockSource[] = Object.values(SITE_BLOCK_COMPONENTS).map((entry) => ({
    type: entry.type,
    category: entry.category,
    plan: entry.plan,
    icon: entry.icon,
    label: entry.label
  }));

  const layoutIcons = [SquareIcon, Columns2Icon, Columns3Icon, Columns4Icon];

  let search = $state('');
  let searchInput = $state<HTMLInputElement | null>(null);
  const collapsedGroups = new SvelteSet<string>();

  const isSearching = $derived(search.trim() !== '');
  const groups = $derived(
    buildLibraryGroups({
      blocks: blockSources,
      query: search,
      showCourseTemplateBlocks: session.page?.kind === 'COURSE_TEMPLATE',
      isPaid: session.isPaid,
      translate: (key, values) => $t(key, values),
      translateBlockName: (label) => $t(toSiteBlockTranslationKey(label))
    })
  );

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;

    const target = event.target;

    if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable]')) return;

    event.preventDefault();
    searchInput?.focus();
  }

  function toggleGroup(groupId: string) {
    if (collapsedGroups.has(groupId)) collapsedGroups.delete(groupId);
    else collapsedGroups.add(groupId);
  }

  function insertTile(tile: LibraryTile) {
    if (tile.kind === 'layout') {
      session.store?.insertSectionWithColumns(tile.columns);

      return;
    }

    if (tile.isLocked) {
      snackbar.info('site.rail.add.upgrade_required');

      return;
    }

    session.store?.insertBlockOfType(tile.blockType);
  }

  function startDrag(event: DragEvent, tile: LibraryTile) {
    if (!event.dataTransfer) return;

    if (tile.kind === 'block' && tile.isLocked) {
      event.preventDefault();

      return;
    }

    if (tile.kind === 'layout') event.dataTransfer.setData('application/x-site-layout', String(tile.columns));
    else event.dataTransfer.setData('application/x-site-block', tile.blockType);

    event.dataTransfer.effectAllowed = 'copy';
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex flex-col gap-3 p-3 pb-2">
    <h2 class="text-sm font-semibold">{$t('site.rail.add.heading')}</h2>

    <InputGroup.Root>
      <InputGroup.Input
        bind:ref={searchInput}
        bind:value={search}
        type="search"
        placeholder={$t('site.rail.add.search_placeholder')}
        aria-label={$t('site.rail.add.search_label')}
        aria-keyshortcuts="/"
      />
      <InputGroup.Addon>
        <SearchIcon />
      </InputGroup.Addon>
    </InputGroup.Root>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
    {#if groups.length === 0}
      <p class="ui:text-muted-foreground py-10 text-center text-sm">
        {$t('site.rail.add.empty_search', { query: search.trim() })}
      </p>
    {:else}
      {#each groups as group (group.id)}
        {@const isOpen = isSearching || !collapsedGroups.has(group.id)}
        <section class="mb-3">
          <button
            type="button"
            class="ui:text-foreground ui:focus-visible:ring-ring flex w-full items-center gap-1.5 rounded-sm py-1.5 text-left text-xs font-semibold outline-none focus-visible:ring-2"
            aria-expanded={isOpen}
            onclick={() => toggleGroup(group.id)}
          >
            {#if isOpen}
              <ChevronDownIcon class="size-3.5" />
            {:else}
              <ChevronRightIcon class="size-3.5" />
            {/if}
            <span class="flex-1">{$t(`site.rail.add.groups.${group.id}`)}</span>
            <span class="ui:text-muted-foreground font-normal">{group.tiles.length}</span>
          </button>

          {#if isOpen}
            <div class="mt-1.5 grid grid-cols-2 gap-2">
              {#each group.tiles as tile (tile.id)}
                <button
                  type="button"
                  draggable={tile.kind === 'layout' || !tile.isLocked}
                  class="ui:bg-card ui:hover:border-primary ui:hover:bg-accent/40 ui:focus-visible:ring-ring relative flex min-h-16 cursor-grab flex-col items-start justify-between gap-2 rounded-lg border p-2.5 text-left text-xs outline-none focus-visible:ring-2 active:cursor-grabbing"
                  title={tile.kind === 'block' && tile.isLocked ? $t('site.rail.add.upgrade_required') : undefined}
                  ondragstart={(event) => startDrag(event, tile)}
                  onclick={() => insertTile(tile)}
                >
                  {#if tile.kind === 'layout'}
                    {@const LayoutIcon = layoutIcons[tile.columns - 1]}
                    <LayoutIcon class="ui:text-muted-foreground size-5" />
                  {:else}
                    <span class="ui:text-muted-foreground"><SiteIcon name={tile.icon} class="size-5" /></span>
                  {/if}
                  <span class="line-clamp-2 font-medium">{tile.name}</span>

                  {#if tile.kind === 'block' && tile.isLocked}
                    <span
                      class="ui:bg-muted ui:text-muted-foreground absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full"
                    >
                      <LockIcon class="size-3" />
                      <span class="sr-only">{$t('site.rail.add.locked')}</span>
                    </span>
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {/if}
  </div>
</div>
