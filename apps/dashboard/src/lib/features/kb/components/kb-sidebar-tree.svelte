<script lang="ts">
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { pickDefaultKbPageEmoji } from '../utils/kb-page-emoji';
  import { KB_SIDEBAR_ACTIVE_ROW_CLASS } from '../utils/kb-sidebar-layout';
  import type { KbPageTreeNode } from '../utils/kb-page-tree-utils';
  import type { KbSidebarDrag } from '../utils/kb-sidebar-drag.svelte';
  import KbSidebarDropLine from './kb-sidebar-drop-line.svelte';
  import KbSidebarTree from './kb-sidebar-tree.svelte';

  interface Props {
    nodes: KbPageTreeNode[];
    depth?: number;
    selectedKbPageId?: string | null;
    expandedIds: Set<string>;
    kbPageHref: (kbPageId: string) => string;
    onToggleExpanded: (kbPageId: string) => void;
    onAddInside?: (node: KbPageTreeNode) => void;
    drag?: KbSidebarDrag;
  }

  let {
    nodes,
    depth = 1,
    selectedKbPageId = null,
    expandedIds,
    kbPageHref,
    onToggleExpanded,
    onAddInside,
    drag
  }: Props = $props();
</script>

{#each nodes as node, index (node.id)}
  {@const isOpen = expandedIds.has(node.id)}
  {@const hasChildren = node.children.length > 0}
  {@const icon = node.icon ?? pickDefaultKbPageEmoji(node.id)}
  {@const indicator = drag?.indicator?.rowKey === `page:${node.id}` ? drag.indicator : null}
  <div
    class={cn(
      'group/row ui:hover:bg-muted relative flex h-7 items-center gap-1 rounded-md pr-1 text-[13px]',
      selectedKbPageId === node.id && KB_SIDEBAR_ACTIVE_ROW_CLASS,
      drag?.item?.id === node.id && 'opacity-40',
      indicator?.position === 'inside' && 'ui:bg-primary/15 ui:hover:bg-primary/15'
    )}
    style={`padding-left: ${4 + depth * 14}px`}
    data-kb-row="page"
    data-id={node.id}
    data-depth={depth}
    data-draggable={node.canWrite}
    data-can-nest={node.canWrite}
    data-collapsed={hasChildren && !isOpen}
    data-first-child-id={isOpen && hasChildren ? node.children[0].id : undefined}
    data-last={index === nodes.length - 1}
    data-label={displayKbPageTitle(node.title)}
    data-icon={icon}
  >
    {#if indicator && indicator.position !== 'inside'}
      <KbSidebarDropLine position={indicator.position} inset={4 + indicator.depth * 14 + 18} />
    {/if}
    <button
      type="button"
      data-kb-no-drag
      class={cn(
        'ui:text-muted-foreground ui:hover:bg-muted-foreground/15 relative z-10 grid size-[18px] shrink-0 place-items-center rounded transition-transform',
        isOpen && 'rotate-90',
        !hasChildren && 'invisible'
      )}
      aria-label={isOpen ? $t('kb.sidebar.collapse') : $t('kb.sidebar.expand')}
      onclick={() => onToggleExpanded(node.id)}
    >
      <ChevronRightIcon size={12} />
    </button>
    <a
      href={kbPageHref(node.id)}
      aria-current={selectedKbPageId === node.id ? 'page' : undefined}
      draggable="false"
      class="flex min-w-0 flex-1 items-center gap-1.5 rounded-md after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[var(--ring)]"
    >
      <span class="w-4 shrink-0 text-center text-[13px] leading-none">{icon}</span>
      <span class="truncate">{displayKbPageTitle(node.title)}</span>
    </a>
    {#if onAddInside && node.canWrite}
      <button
        type="button"
        data-kb-no-drag
        class="ui:text-muted-foreground ui:hover:bg-muted-foreground/15 ui:hover:text-foreground relative z-10 hidden size-5 shrink-0 place-items-center rounded group-focus-within/row:grid group-hover/row:grid"
        aria-label={$t('kb.sidebar.add_inside')}
        title={$t('kb.sidebar.add_inside')}
        onclick={() => onAddInside(node)}
      >
        <PlusIcon size={14} />
      </button>
    {/if}
  </div>

  {#if isOpen && hasChildren}
    <KbSidebarTree
      nodes={node.children}
      depth={depth + 1}
      {selectedKbPageId}
      {expandedIds}
      {kbPageHref}
      {onToggleExpanded}
      {onAddInside}
      {drag}
    />
  {/if}
{/each}
