<script lang="ts">
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import type { KbPageTreeNode } from '../utils/kb-page-tree-utils';
  import KbPageSidebarTree from './kb-page-sidebar-tree.svelte';

  interface Props {
    nodes: KbPageTreeNode[];
    selectedKbPageId?: string | null;
    expandedIds: Set<string>;
    kbPageHref: (kbPageId: string) => string;
    onToggleExpanded: (kbPageId: string) => void;
  }

  let { nodes, selectedKbPageId = null, expandedIds, kbPageHref, onToggleExpanded }: Props = $props();
</script>

{#each nodes as node (node.id)}
  <Sidebar.MenuItem>
    <Sidebar.MenuButton isActive={selectedKbPageId === node.id}>
      {#snippet child({ props })}
        <a href={kbPageHref(node.id)} {...props}>
          {#if node.visibility === 'public'}
            <GlobeIcon aria-label={$t('kb.page.visibility_public')} />
          {:else}
            <FileTextIcon />
          {/if}
          <span>{displayKbPageTitle(node.title)}</span>
        </a>
      {/snippet}
    </Sidebar.MenuButton>

    {#if node.children.length > 0}
      <Sidebar.MenuAction
        aria-label={expandedIds.has(node.id) ? 'Collapse' : 'Expand'}
        onclick={() => onToggleExpanded(node.id)}
      >
        <ChevronRightIcon class={cn('transition-transform', expandedIds.has(node.id) && 'rotate-90')} />
      </Sidebar.MenuAction>

      {#if expandedIds.has(node.id)}
        <Sidebar.MenuSub>
          <KbPageSidebarTree nodes={node.children} {selectedKbPageId} {expandedIds} {kbPageHref} {onToggleExpanded} />
        </Sidebar.MenuSub>
      {/if}
    {/if}
  </Sidebar.MenuItem>
{/each}
