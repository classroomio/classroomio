<script lang="ts">
  import { onMount } from 'svelte';
  import { sidePanel, SidePanelRail } from '$features/side-panel';
  import { useSidebar } from '@cio/ui/base/sidebar';
  import KbPageListSidebar from '$features/kb/components/kb-page-list-sidebar.svelte';
  import { searchStore } from '$features/search/store/search-store.svelte';
  import { kbPageCommentsPanelDefinition } from '$features/kb/panel';

  let { children } = $props();

  const sidebar = useSidebar();

  sidePanel.register(kbPageCommentsPanelDefinition);

  let workspaceElement = $state<HTMLDivElement>();

  function handleSearchShortcut(event: KeyboardEvent) {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    searchStore.close();
    window.dispatchEvent(new CustomEvent('kb:open-search'));
  }

  onMount(() => {
    searchStore.close();

    const wasSidebarOpen = sidebar.open;
    sidebar.setOpen(false);

    return () => {
      sidebar.setOpen(wasSidebarOpen);
    };
  });
</script>

<svelte:window onkeydown={handleSearchShortcut} />

<div
  bind:this={workspaceElement}
  class="kb-workspace flex h-full min-h-0 w-full overflow-hidden"
  style={`--side-panel-width: ${sidePanel.width}px;`}
>
  <KbPageListSidebar />

  <div class="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    {@render children?.()}
  </div>
  <SidePanelRail onWidthPreview={(width) => workspaceElement?.style.setProperty('--side-panel-width', `${width}px`)} />
</div>
