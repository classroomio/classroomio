<script lang="ts">
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import FilesIcon from '@lucide/svelte/icons/files';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import LayoutTemplateIcon from '@lucide/svelte/icons/layout-template';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import PlugIcon from '@lucide/svelte/icons/plug';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import SearchIcon from '@lucide/svelte/icons/search';
  import SquarePenIcon from '@lucide/svelte/icons/square-pen';
  import StarIcon from '@lucide/svelte/icons/star';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import UsersIcon from '@lucide/svelte/icons/users';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { Spinner } from '@cio/ui/base/spinner';
  import { cn } from '@cio/ui/tools';
  import { currentOrg, currentOrgPath, isOrgTeamMember } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbSidebarTree from './kb-sidebar-tree.svelte';
  import KbSpaceDialog from './kb-space-dialog.svelte';
  import {
    buildKbPageTree,
    partitionSidebarSections,
    readExpandedKbPageIds,
    writeExpandedKbPageIds,
    type KbPageTreeNode
  } from '../utils/kb-page-tree-utils';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { kbSpaceReaderLabelKey } from '../utils/kb-space-utils';
  import type { KbSpace } from '../utils/types';

  const selectedKbPageId = $derived(page.params.kbPageId ?? null);
  const listTab = $derived(page.url.searchParams.get('tab'));
  const isListRoute = $derived(page.url.pathname.endsWith('/kb'));
  let isCreating = $state(false);
  let expandedIds = $state<Set<string>>(new Set());
  let spaceDialogOpen = $state(false);
  let editingSpace = $state<KbSpace | null>(null);

  const sections = $derived(partitionSidebarSections(kbApi.sidebarKbPages, $profile.id ?? ''));
  const privateTree = $derived(buildKbPageTree(sections.private));
  const sharedTree = $derived(buildKbPageTree(sections.shared));
  const spaceTrees = $derived(
    kbApi.spaces.map((space) => {
      const spaceKbPages = kbApi.sidebarKbPages.filter((kbPage) => kbPage.spaceId === space.id);
      const tree = buildKbPageTree(spaceKbPages);

      return { space, tree };
    })
  );
  const reviewCount = $derived(kbApi.reviewKbPages.length);
  const currentKbPage = $derived(kbApi.sidebarKbPages.find((kbPage) => kbPage.id === selectedKbPageId) ?? null);

  const allPagesHref = $derived(resolve(`${$currentOrgPath}/kb`, {}));
  const reviewHref = $derived(`${allPagesHref}?tab=review`);
  const helpSiteHref = $derived(resolve(`${$currentOrgPath}/kb/site`, {}));
  const sourcesHref = $derived(resolve(`${$currentOrgPath}/kb/sources`, {}));
  const templatesHref = $derived(resolve(`${$currentOrgPath}/kb/templates`, {}));
  const trashHref = $derived(resolve(`${$currentOrgPath}/kb/trash`, {}));

  const navRowClass = 'ui:hover:bg-muted flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px]';
  const labelClass =
    'group/label ui:text-muted-foreground mt-3.5 flex h-7 items-center px-2 text-xs font-medium select-none';
  const iconButtonClass =
    'ui:text-muted-foreground ui:hover:bg-muted-foreground/15 ui:hover:text-foreground grid size-5 shrink-0 place-items-center rounded';

  function kbPageHref(kbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${kbPageId}`, {});
  }

  function spaceKey(spaceId: string) {
    return `collapsed:space:${spaceId}`;
  }

  function persistExpanded(next: Set<string>) {
    expandedIds = next;

    if ($currentOrg.id) {
      writeExpandedKbPageIds($currentOrg.id, next);
    }
  }

  function toggleExpanded(key: string) {
    const next = new Set(expandedIds);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }

    persistExpanded(next);
  }

  function openSearch() {
    window.dispatchEvent(new Event('kb:open-search'));
  }

  async function createKbPage(params: { spaceId?: string | null; parentId?: string | null }) {
    isCreating = true;
    const kbPage = await kbApi.createOrganizationKbPage(
      t.get('kb.org.new_page_title'),
      params.parentId ?? null,
      params.spaceId ?? null
    );
    isCreating = false;

    if (!kbPage) return;

    await goto(kbPageHref(kbPage.id));
  }

  function handleNewPage() {
    const spaceId = currentKbPage?.spaceId ?? kbApi.spaces[0]?.id ?? null;
    void createKbPage({ spaceId: $isOrgTeamMember ? spaceId : null });
  }

  function handleAddInside(node: KbPageTreeNode) {
    if (!expandedIds.has(node.id)) {
      persistExpanded(new Set([...expandedIds, node.id]));
    }

    void createKbPage({ parentId: node.id });
  }

  function openSpaceDialog(space: KbSpace | null) {
    editingSpace = space;
    spaceDialogOpen = true;
  }

  $effect(() => {
    if ($currentOrg.id) {
      expandedIds = readExpandedKbPageIds($currentOrg.id);
      void kbApi.listSpaces();

      if ($isOrgTeamMember) {
        void kbApi.listReview();
      }
    }
  });

  $effect(() => {
    if (!currentKbPage) return;

    const byId = new Map(kbApi.sidebarKbPages.map((kbPage) => [kbPage.id, kbPage]));
    const ancestors: string[] = [];
    let parentId = currentKbPage.parentId;
    while (parentId && byId.has(parentId) && !ancestors.includes(parentId)) {
      ancestors.push(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }

    const collapsedSpace = currentKbPage.spaceId ? spaceKey(currentKbPage.spaceId) : null;
    const missing = ancestors.some((id) => !expandedIds.has(id)) || (collapsedSpace && expandedIds.has(collapsedSpace));
    if (!missing) return;

    const next = new Set([...expandedIds, ...ancestors]);
    if (collapsedSpace) next.delete(collapsedSpace);
    expandedIds = next;
  });
</script>

{#snippet sectionTree(title: string, nodes: KbPageTreeNode[], emptyHint: string | null)}
  {#if nodes.length > 0 || emptyHint}
    <div class={labelClass}>{title}</div>
    {#if nodes.length === 0}
      <p class="ui:text-muted-foreground px-2 pb-1 text-xs">{emptyHint}</p>
    {:else}
      <KbSidebarTree
        {nodes}
        depth={0}
        {selectedKbPageId}
        {expandedIds}
        {kbPageHref}
        onToggleExpanded={toggleExpanded}
        onAddInside={handleAddInside}
      />
    {/if}
  {/if}
{/snippet}

<aside class="ui:bg-sidebar flex h-full w-[244px] shrink-0 flex-col border-r px-2 pt-2 pb-2.5 select-none">
  <div class="flex items-center gap-1 pb-2 pl-2">
    <h2 class="min-w-0 flex-1 truncate text-[13px] font-semibold">{$t('kb.workspace_page_title')}</h2>
    <button
      type="button"
      class={cn(iconButtonClass, 'size-7 rounded-md')}
      aria-label={$t('kb.sidebar.new_page')}
      title={$t('kb.sidebar.new_page')}
      disabled={isCreating}
      onclick={handleNewPage}
    >
      {#if isCreating}
        <Spinner class="size-4" />
      {:else}
        <SquarePenIcon size={16} />
      {/if}
    </button>
  </div>

  <div class="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
    <button type="button" class={navRowClass} onclick={openSearch}>
      <SearchIcon size={16} class="ui:text-muted-foreground" />
      <span class="flex-1">{$t('kb.sidebar.search_placeholder')}</span>
    </button>
    <a href={allPagesHref} class={cn(navRowClass, isListRoute && listTab !== 'review' && 'ui:bg-muted font-medium')}>
      <FilesIcon size={16} class="ui:text-muted-foreground" />
      <span>{$t('kb.sidebar.all_pages')}</span>
    </a>
    {#if $isOrgTeamMember}
      <a href={reviewHref} class={cn(navRowClass, isListRoute && listTab === 'review' && 'ui:bg-muted font-medium')}>
        <CircleAlertIcon size={16} class="ui:text-muted-foreground" />
        <span class="flex-1">{$t('kb.sidebar.needs_review')}</span>
        {#if reviewCount > 0}
          <span class="ui:text-muted-foreground text-xs">{reviewCount}</span>
        {/if}
      </a>
      <a
        href={helpSiteHref}
        class={cn(navRowClass, page.url.pathname.endsWith('/kb/site') && 'ui:bg-muted font-medium')}
      >
        <GlobeIcon size={16} class="ui:text-muted-foreground" />
        <span>{$t('kb.sidebar.help_site')}</span>
      </a>
    {/if}

    {#if !kbApi.isSidebarLoaded}
      <div class="flex justify-center py-8">
        <Spinner />
      </div>
    {:else}
      {#if sections.favorites.length > 0}
        <div class={labelClass}>{$t('kb.sidebar.sections.favorites')}</div>
        {#each sections.favorites as kbPage (kbPage.id)}
          <a
            href={kbPageHref(kbPage.id)}
            class={cn(navRowClass, 'gap-1.5', selectedKbPageId === kbPage.id && 'ui:bg-muted font-medium')}
          >
            <StarIcon size={14} class="shrink-0 text-amber-500" />
            <span class="truncate">{displayKbPageTitle(kbPage.title)}</span>
          </a>
        {/each}
      {/if}

      {#if kbApi.spaces.length > 0 || $isOrgTeamMember}
        <div class={labelClass}>
          <span class="flex-1">{$t('kb.sidebar.spaces')}</span>
          {#if $isOrgTeamMember}
            <button
              type="button"
              class={cn(iconButtonClass, 'opacity-0 group-hover/label:opacity-100 focus-visible:opacity-100')}
              aria-label={$t('kb.spaces.new')}
              title={$t('kb.spaces.new')}
              onclick={() => openSpaceDialog(null)}
            >
              <PlusIcon size={14} />
            </button>
          {/if}
        </div>

        {#each spaceTrees as { space, tree } (space.id)}
          {@const isOpen = !expandedIds.has(spaceKey(space.id))}
          <div class="group/row ui:hover:bg-muted flex h-7 items-center gap-1 rounded-md pr-1 pl-1 text-[13px]">
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-1"
              aria-expanded={isOpen}
              onclick={() => toggleExpanded(spaceKey(space.id))}
            >
              <span
                class={cn(
                  'ui:text-muted-foreground grid size-[18px] shrink-0 place-items-center transition-transform',
                  isOpen && 'rotate-90'
                )}
              >
                <ChevronRightIcon size={12} />
              </span>
              <span class="w-4 shrink-0 text-center leading-none">{space.icon ?? '📁'}</span>
              <span class="truncate">{space.name}</span>
            </button>
            {#if $isOrgTeamMember}
              <div class="hidden items-center group-focus-within/row:flex group-hover/row:flex">
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    {#snippet child({ props })}
                      <button {...props} type="button" class={iconButtonClass} aria-label={$t('kb.spaces.options')}>
                        <EllipsisIcon size={14} />
                      </button>
                    {/snippet}
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="start" class="w-56">
                    <DropdownMenu.Item onclick={() => createKbPage({ spaceId: space.id })}>
                      <SquarePenIcon size={14} />
                      {$t('kb.sidebar.new_page')}
                    </DropdownMenu.Item>
                    <DropdownMenu.Item onclick={() => openSpaceDialog(space)}>
                      <UsersIcon size={14} />
                      <span class="flex-1">{$t('kb.spaces.who_can_read')}</span>
                      <span class="ui:text-muted-foreground text-xs">{$t(kbSpaceReaderLabelKey(space.visibility))}</span
                      >
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item onclick={() => openSpaceDialog(space)}>
                      <PencilIcon size={14} />
                      {$t('kb.spaces.rename')}
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
                <button
                  type="button"
                  class={iconButtonClass}
                  aria-label={$t('kb.sidebar.new_page')}
                  title={$t('kb.sidebar.new_page')}
                  onclick={() => createKbPage({ spaceId: space.id })}
                >
                  <PlusIcon size={14} />
                </button>
              </div>
            {/if}
          </div>
          {#if isOpen}
            {#if tree.length === 0}
              <p class="ui:text-muted-foreground py-1 pl-[42px] text-xs">{$t('kb.spaces.empty')}</p>
            {:else}
              <KbSidebarTree
                nodes={tree}
                {selectedKbPageId}
                {expandedIds}
                {kbPageHref}
                onToggleExpanded={toggleExpanded}
                onAddInside={handleAddInside}
              />
            {/if}
          {/if}
        {/each}

        {#if $isOrgTeamMember}
          <button
            type="button"
            class={cn(navRowClass, 'ui:text-muted-foreground pl-1.5')}
            onclick={() => openSpaceDialog(null)}
          >
            <PlusIcon size={14} />
            <span>{$t('kb.spaces.new')}</span>
          </button>
        {/if}
      {/if}

      {@render sectionTree($t('kb.sidebar.sections.private'), privateTree, $t('kb.sidebar.private_empty'))}
      {@render sectionTree($t('kb.sidebar.sections.shared_with_me'), sharedTree, null)}
    {/if}
  </div>

  <div class="-mx-2 mt-1.5 border-t px-2 pt-1.5">
    {#if $isOrgTeamMember}
      <a href={sourcesHref} class={cn(navRowClass, page.url.pathname.includes('/kb/sources') && 'ui:bg-muted')}>
        <PlugIcon size={16} class="ui:text-muted-foreground" />
        <span>{$t('kb.sources.title')}</span>
      </a>
    {/if}
    <a href={templatesHref} class={cn(navRowClass, page.url.pathname.endsWith('/kb/templates') && 'ui:bg-muted')}>
      <LayoutTemplateIcon size={16} class="ui:text-muted-foreground" />
      <span>{$t('kb.sidebar.footer.templates')}</span>
    </a>
    <a href={trashHref} class={cn(navRowClass, page.url.pathname.endsWith('/kb/trash') && 'ui:bg-muted')}>
      <Trash2Icon size={16} class="ui:text-muted-foreground" />
      <span>{$t('kb.sidebar.footer.trash')}</span>
    </a>
  </div>
</aside>

<KbSpaceDialog bind:open={spaceDialogOpen} space={editingSpace} />
