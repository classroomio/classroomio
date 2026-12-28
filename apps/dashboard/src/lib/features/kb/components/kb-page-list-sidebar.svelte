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
  import { onDestroy, onMount, untrack } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { Spinner } from '@cio/ui/base/spinner';
  import { snackbar } from '$features/ui/snackbar/store';
  import { cn } from '@cio/ui/tools';
  import { currentOrgId, currentOrgPath, isOrgTeamMember } from '$lib/utils/store/org';
  import { profileId } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { startResizablePanelDrag } from '$lib/utils/functions/resizable-panel';
  import { kbApi } from '../api';
  import KbSidebarTree from './kb-sidebar-tree.svelte';
  import KbSpaceDialog from './kb-space-dialog.svelte';
  import KbSidebarDropLine from './kb-sidebar-drop-line.svelte';
  import { KbSidebarDrag } from '../utils/kb-sidebar-drag.svelte';
  import {
    climbKbPageDropAnchor,
    moveKbSpaceId,
    planKbPageMove,
    type KbSidebarDropTarget
  } from '../utils/kb-sidebar-dnd-utils';
  import {
    buildKbPageTree,
    kbSpaceCollapsedKey,
    partitionSidebarSections,
    revealKbPageInTree,
    readExpandedKbPageIds,
    writeExpandedKbPageIds,
    type KbPageTreeNode
  } from '../utils/kb-page-tree-utils';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import {
    KB_SIDEBAR_ACTIVE_ROW_CLASS,
    KB_SIDEBAR_DEFAULT_WIDTH,
    KB_SIDEBAR_WIDTH_STORAGE_KEY,
    clampKbSidebarWidth
  } from '../utils/kb-sidebar-layout';
  import { kbSpaceReaderLabelKey } from '../utils/kb-space-utils';
  import type { KbSpace } from '../utils/types';

  const selectedKbPageId = $derived(page.params.kbPageId ?? null);
  const listTab = $derived(page.url.searchParams.get('tab'));
  const isListRoute = $derived(page.url.pathname.endsWith('/kb'));
  let isCreating = $state(false);
  let expandedIds = $state<Set<string>>(new Set());
  let spaceDialogOpen = $state(false);
  let editingSpace = $state<KbSpace | null>(null);

  const sections = $derived(partitionSidebarSections(kbApi.sidebarKbPages, $profileId ?? ''));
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
  const dragViewer = $derived({ userId: $profileId ?? '', isTeamMember: $isOrgTeamMember });
  let scrollContainer = $state<HTMLElement | null>(null);
  let sidebarElement = $state<HTMLElement | null>(null);
  let sidebarWidth = $state(KB_SIDEBAR_DEFAULT_WIDTH);
  let hasLoadedSidebarWidth = $state(false);
  let stopSidebarResize: (() => void) | null = null;

  const drag = new KbSidebarDrag({
    canDropPage: (kbPageId, target) => planKbPageMove(kbApi.sidebarKbPages, kbPageId, target, dragViewer) !== null,
    dropPage: (kbPageId, target) => void dropKbPage(kbPageId, target),
    canDropSpace: (spaceId, targetSpaceId, position) =>
      $isOrgTeamMember && moveKbSpaceId(spaceIds(), spaceId, targetSpaceId, position) !== null,
    dropSpace: (spaceId, targetSpaceId, position) => void dropKbSpace(spaceId, targetSpaceId, position),
    climbPage: (kbPageId, levels) => climbKbPageDropAnchor(kbApi.sidebarKbPages, kbPageId, levels),
    expandPage: (kbPageId) => expand(kbPageId),
    expandSpace: (spaceId) => expand(kbSpaceCollapsedKey(spaceId))
  });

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

  function persistExpanded(next: Set<string>) {
    expandedIds = next;

    if ($currentOrgId) {
      writeExpandedKbPageIds($currentOrgId, next);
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

  function expand(key: string) {
    const isSpaceKey = key.startsWith(kbSpaceCollapsedKey(''));
    if (isSpaceKey ? !expandedIds.has(key) : expandedIds.has(key)) return;

    const next = new Set(expandedIds);
    if (isSpaceKey) {
      next.delete(key);
    } else {
      next.add(key);
    }

    persistExpanded(next);
  }

  function spaceIds() {
    return kbApi.spaces.map((space) => space.id);
  }

  async function dropKbPage(kbPageId: string, target: KbSidebarDropTarget) {
    const move = planKbPageMove(kbApi.sidebarKbPages, kbPageId, target, dragViewer);
    if (!move) return;

    if (move.parentId) expand(move.parentId);
    if (move.spaceId) expand(kbSpaceCollapsedKey(move.spaceId));

    const moved = await kbApi.moveKbPage(move);
    if (!moved) {
      snackbar.error(kbApi.error || 'kb.move.error');
    }
  }

  async function dropKbSpace(spaceId: string, targetSpaceId: string, position: 'before' | 'after') {
    const next = moveKbSpaceId(spaceIds(), spaceId, targetSpaceId, position);
    if (!next) return;

    const reordered = await kbApi.reorderSpaces(next);
    if (!reordered) {
      snackbar.error('kb.spaces.reorder_error');
    }
  }

  function clearSidebarResizeListeners() {
    stopSidebarResize?.();
    stopSidebarResize = null;
  }

  function previewSidebarWidth(width: number) {
    sidebarElement?.style.setProperty('--kb-sidebar-width', `${width}px`);
  }

  function handleRailPointerDown(event: PointerEvent) {
    event.preventDefault();
    event.stopPropagation();

    clearSidebarResizeListeners();

    stopSidebarResize = startResizablePanelDrag({
      event,
      startWidth: sidebarWidth,
      resolveWidth: ({ startWidth, deltaX }) => clampKbSidebarWidth(startWidth + deltaX),
      onPreview: previewSidebarWidth,
      onCommit: ({ hasDragged, width }) => {
        if (hasDragged) {
          sidebarWidth = width;
        }
      },
      onDragEnd: () => {
        previewSidebarWidth(sidebarWidth);
        stopSidebarResize = null;
      }
    });
  }

  function handleRailClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
  }

  onMount(() => {
    try {
      const storedWidth = Number(localStorage.getItem(KB_SIDEBAR_WIDTH_STORAGE_KEY));

      if (storedWidth > 0) {
        sidebarWidth = clampKbSidebarWidth(storedWidth);
      }
    } catch {
      // localStorage unavailable
    }

    hasLoadedSidebarWidth = true;
  });

  $effect(() => {
    if (!hasLoadedSidebarWidth) return;

    try {
      localStorage.setItem(KB_SIDEBAR_WIDTH_STORAGE_KEY, String(Math.round(sidebarWidth)));
    } catch {
      // localStorage unavailable
    }
  });

  onDestroy(() => {
    clearSidebarResizeListeners();
  });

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
    void createKbPage({ spaceId: kbApi.newKbPageSpaceId(selectedKbPageId) });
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
    drag.attach(scrollContainer);
  });

  $effect(() => {
    if ($currentOrgId) {
      expandedIds = readExpandedKbPageIds($currentOrgId);
      void kbApi.listSpaces();

      if ($isOrgTeamMember) {
        void kbApi.ensureReview();
      }
    }
  });

  let revealedKbPageId: string | null = null;

  $effect(() => {
    const kbPageId = selectedKbPageId;
    const kbPages = kbApi.sidebarKbPages;
    if (!kbPageId || kbPageId === revealedKbPageId || !kbPages.some((kbPage) => kbPage.id === kbPageId)) return;

    revealedKbPageId = kbPageId;
    const next = revealKbPageInTree(
      kbPages,
      kbPageId,
      untrack(() => expandedIds)
    );
    if (next) expandedIds = next;
  });
</script>

{#snippet sectionTree(title: string, nodes: KbPageTreeNode[], emptyHint: string | null, acceptsDrop: boolean)}
  {#if nodes.length > 0 || emptyHint}
    {@const isDropTarget = acceptsDrop && drag.indicator?.rowKey === 'private'}
    <div
      class={cn(labelClass, 'rounded-md', isDropTarget && 'ui:bg-primary/15')}
      data-kb-row={acceptsDrop ? 'private' : undefined}
    >
      {title}
    </div>
    {#if nodes.length === 0}
      <p
        class={cn('ui:text-muted-foreground rounded-md px-2 pb-1 text-xs', isDropTarget && 'ui:bg-primary/15')}
        data-kb-row={acceptsDrop ? 'private' : undefined}
      >
        {emptyHint}
      </p>
    {:else}
      <KbSidebarTree
        {nodes}
        depth={0}
        {selectedKbPageId}
        {expandedIds}
        {kbPageHref}
        onToggleExpanded={toggleExpanded}
        onAddInside={handleAddInside}
        {drag}
      />
    {/if}
  {/if}
{/snippet}

<aside
  bind:this={sidebarElement}
  class="ui:group ui:bg-background relative flex h-full w-[244px] shrink-0 flex-col border-r px-2 pt-2 pb-2.5 select-none sm:w-(--kb-sidebar-width)"
  style={`--kb-sidebar-width: ${sidebarWidth}px;`}
  data-side="left"
  data-state="expanded"
>
  <div class="flex items-center gap-1 pb-2 pl-2">
    <h2 class="min-w-0 flex-1 truncate text-[13px] font-semibold">{$t('kb.workspace_page_title')}</h2>
    <button
      type="button"
      class={cn(iconButtonClass, 'size-7 rounded-md')}
      aria-label={$t('kb.sidebar.new_page')}
      title={$t('kb.sidebar.new_page')}
      disabled={isCreating}
      data-testid="kb-sidebar-new-page"
      onclick={handleNewPage}
    >
      {#if isCreating}
        <Spinner class="size-4" />
      {:else}
        <SquarePenIcon size={16} />
      {/if}
    </button>
  </div>

  <div
    bind:this={scrollContainer}
    class="-mx-2 min-h-0 flex-1 overflow-y-auto px-2"
    role="presentation"
    onpointerdown={drag.handlePointerDown}
    ondragstart={(event) => event.preventDefault()}
  >
    <button type="button" class={navRowClass} onclick={openSearch}>
      <SearchIcon size={16} class="ui:text-muted-foreground" />
      <span class="flex-1">{$t('kb.sidebar.search_placeholder')}</span>
    </button>
    <a href={allPagesHref} class={cn(navRowClass, isListRoute && listTab !== 'review' && KB_SIDEBAR_ACTIVE_ROW_CLASS)}>
      <FilesIcon size={16} class="ui:text-muted-foreground" />
      <span>{$t('kb.sidebar.all_pages')}</span>
    </a>
    {#if $isOrgTeamMember}
      <a href={reviewHref} class={cn(navRowClass, isListRoute && listTab === 'review' && KB_SIDEBAR_ACTIVE_ROW_CLASS)}>
        <CircleAlertIcon size={16} class="ui:text-muted-foreground" />
        <span class="flex-1">{$t('kb.sidebar.needs_review')}</span>
        {#if reviewCount > 0}
          <span class="ui:text-muted-foreground text-xs">{reviewCount}</span>
        {/if}
      </a>
      <a
        href={helpSiteHref}
        class={cn(navRowClass, page.url.pathname.endsWith('/kb/site') && KB_SIDEBAR_ACTIVE_ROW_CLASS)}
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
            class={cn(navRowClass, 'gap-1.5', selectedKbPageId === kbPage.id && KB_SIDEBAR_ACTIVE_ROW_CLASS)}
          >
            <StarIcon size={14} class="custom shrink-0 text-amber-500" />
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
          {@const isOpen = !expandedIds.has(kbSpaceCollapsedKey(space.id))}
          {@const blockIndicator = drag.indicator?.rowKey === `space:${space.id}` ? drag.indicator : null}
          <div
            class={cn('relative', drag.item?.kind === 'space' && drag.item.id === space.id && 'opacity-40')}
            data-kb-space-block
            data-id={space.id}
          >
            {#if blockIndicator && blockIndicator.position !== 'inside'}
              <KbSidebarDropLine position={blockIndicator.position} inset={4} />
            {/if}
            <div
              class={cn(
                'group/row ui:hover:bg-muted flex h-7 items-center gap-1 rounded-md pr-1 pl-1 text-[13px]',
                drag.indicator?.rowKey === `space-row:${space.id}` && 'ui:bg-primary/15 ui:hover:bg-primary/15'
              )}
              data-kb-row="space"
              data-id={space.id}
              data-draggable={$isOrgTeamMember}
              data-collapsed={!isOpen}
              data-label={space.name}
              data-icon={space.icon ?? '📁'}
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-1"
                aria-expanded={isOpen}
                onclick={() => toggleExpanded(kbSpaceCollapsedKey(space.id))}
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
                <div
                  class="hidden items-center group-focus-within/row:flex group-hover/row:flex has-data-[state=open]:flex"
                  data-kb-no-drag
                >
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
                        <span class="ui:text-muted-foreground text-xs"
                          >{$t(kbSpaceReaderLabelKey(space.visibility))}</span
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
                  {drag}
                />
              {/if}
            {/if}
          </div>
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

      {@render sectionTree($t('kb.sidebar.sections.private'), privateTree, $t('kb.sidebar.private_empty'), true)}
      {@render sectionTree($t('kb.sidebar.sections.shared_with_me'), sharedTree, null, false)}
    {/if}
  </div>

  <div class="-mx-2 mt-1.5 border-t px-2 pt-1.5">
    {#if $isOrgTeamMember}
      <a
        href={sourcesHref}
        class={cn(navRowClass, page.url.pathname.includes('/kb/sources') && KB_SIDEBAR_ACTIVE_ROW_CLASS)}
      >
        <PlugIcon size={16} class="ui:text-muted-foreground" />
        <span>{$t('kb.sources.title')}</span>
      </a>
    {/if}
    <a
      href={templatesHref}
      class={cn(navRowClass, page.url.pathname.endsWith('/kb/templates') && KB_SIDEBAR_ACTIVE_ROW_CLASS)}
    >
      <LayoutTemplateIcon size={16} class="ui:text-muted-foreground" />
      <span>{$t('kb.sidebar.footer.templates')}</span>
    </a>
    <a href={trashHref} class={cn(navRowClass, page.url.pathname.endsWith('/kb/trash') && KB_SIDEBAR_ACTIVE_ROW_CLASS)}>
      <Trash2Icon size={16} class="ui:text-muted-foreground" />
      <span>{$t('kb.sidebar.footer.trash')}</span>
    </a>
  </div>

  <Sidebar.Rail
    onclick={handleRailClick}
    onpointerdown={handleRailPointerDown}
    aria-label={$t('side_panel.resize_panel_aria_label')}
    title={$t('side_panel.resize_panel_aria_label')}
  />
</aside>

{#if drag.item}
  <div
    class="ui:bg-background ui:text-foreground pointer-events-none fixed z-50 flex max-w-[220px] items-center gap-1.5 rounded-md border px-2 py-1 text-[13px] shadow-md"
    style={`left: ${drag.pointer.x + 12}px; top: ${drag.pointer.y + 8}px`}
  >
    <span class="w-4 shrink-0 text-center leading-none">{drag.item.icon}</span>
    <span class="truncate">{drag.item.label}</span>
  </div>
{/if}

<KbSpaceDialog bind:open={spaceDialogOpen} space={editingSpace} />
