<script lang="ts">
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { pickDefaultKbPageEmoji } from '../utils/kb-page-emoji';
  import type { KbPageTreeNode } from '../utils/kb-page-tree-utils';
  import KbSidebarTree from './kb-sidebar-tree.svelte';

  interface Props {
    nodes: KbPageTreeNode[];
    depth?: number;
    selectedKbPageId?: string | null;
    expandedIds: Set<string>;
    kbPageHref: (kbPageId: string) => string;
    onToggleExpanded: (kbPageId: string) => void;
    onAddInside?: (node: KbPageTreeNode) => void;
  }

  let {
    nodes,
    depth = 1,
    selectedKbPageId = null,
    expandedIds,
    kbPageHref,
    onToggleExpanded,
    onAddInside
  }: Props = $props();
</script>

{#each nodes as node (node.id)}
  {@const isOpen = expandedIds.has(node.id)}
  <div
    class={cn(
      'group/row ui:hover:bg-muted relative flex h-7 items-center gap-1 rounded-md pr-1 text-[13px]',
      selectedKbPageId === node.id && 'ui:bg-muted font-medium'
    )}
    style={`padding-left: ${4 + depth * 14}px`}
  >
    <button
      type="button"
      class={cn(
        'ui:text-muted-foreground ui:hover:bg-muted-foreground/15 relative z-10 grid size-[18px] shrink-0 place-items-center rounded transition-transform',
        isOpen && 'rotate-90',
        node.children.length === 0 && 'invisible'
      )}
      aria-label={isOpen ? $t('kb.sidebar.collapse') : $t('kb.sidebar.expand')}
      onclick={() => onToggleExpanded(node.id)}
    >
      <ChevronRightIcon size={12} />
    </button>
    <a
      href={kbPageHref(node.id)}
      aria-current={selectedKbPageId === node.id ? 'page' : undefined}
      class="flex min-w-0 flex-1 items-center gap-1.5 rounded-md after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[var(--ring)]"
    >
      <span class="w-4 shrink-0 text-center text-[13px] leading-none"
        >{node.icon ?? pickDefaultKbPageEmoji(node.id)}</span
      >
      <span class="truncate">{displayKbPageTitle(node.title)}</span>
    </a>
    {#if onAddInside && node.canWrite}
      <button
        type="button"
        class="ui:text-muted-foreground ui:hover:bg-muted-foreground/15 ui:hover:text-foreground relative z-10 hidden size-5 shrink-0 place-items-center rounded group-focus-within/row:grid group-hover/row:grid"
        aria-label={$t('kb.sidebar.add_inside')}
        title={$t('kb.sidebar.add_inside')}
        onclick={() => onAddInside(node)}
      >
        <PlusIcon size={14} />
      </button>
    {/if}
  </div>

  {#if isOpen && node.children.length > 0}
    <KbSidebarTree
      nodes={node.children}
      depth={depth + 1}
      {selectedKbPageId}
      {expandedIds}
      {kbPageHref}
      {onToggleExpanded}
      {onAddInside}
    />
  {/if}
{/each}
