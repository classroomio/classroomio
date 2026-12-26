<script lang="ts">
  import { onMount } from 'svelte';
  import { sidePanel, SidePanelRail } from '$features/side-panel';
  import { useSidebar } from '@cio/ui/base/sidebar';
  import KbPageListSidebar from '$features/kb/components/kb-page-list-sidebar.svelte';
  import { searchStore } from '$features/search/store/search-store.svelte';
  import KbShortcuts from '$features/kb/components/kb-shortcuts.svelte';
  import { kbPageCommentsPanelDefinition } from '$features/kb/panel';
  import { kbApi } from '$features/kb/api';
  import { isOrgTeamMember } from '$lib/utils/store/org';

  let { children } = $props();

  const sidebar = useSidebar();

  sidePanel.register(kbPageCommentsPanelDefinition);

  let workspaceElement = $state<HTMLDivElement>();

  function handleVisibilityChange() {
    if (document.visibilityState !== 'visible') return;

    void kbApi.ensureSidebar();
    void kbApi.listSpaces();

    if ($isOrgTeamMember) {
      void kbApi.ensureReview();
    }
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

<svelte:document onvisibilitychange={handleVisibilityChange} />

<KbShortcuts />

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

<style>
  .kb-workspace :global([data-slot='sidebar-menu-button']) {
    height: 1.75rem;
  }

  .kb-workspace :global([data-slot='sidebar-group-label']) {
    height: 1.75rem;
  }
</style>
