<script lang="ts">
  import FilesIcon from '@lucide/svelte/icons/files';
  import ImageIcon from '@lucide/svelte/icons/image';
  import LayersIcon from '@lucide/svelte/icons/layers';
  import PaletteIcon from '@lucide/svelte/icons/palette';
  import PanelTopIcon from '@lucide/svelte/icons/panel-top';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import type { SiteRailPanel } from '../../utils/types';
  import AddPanel from './add-panel.svelte';
  import AssetsPanel from './assets-panel.svelte';
  import LayersPanel from './layers-panel.svelte';
  import NavigationPanel from './navigation-panel.svelte';
  import PagesPanel from './pages-panel.svelte';
  import ThemePanel from './theme-panel.svelte';

  const session = getSiteEditorContext();

  const railItems: { id: SiteRailPanel; icon: typeof PlusIcon; labelKey: string }[] = [
    { id: 'add', icon: PlusIcon, labelKey: 'site.rail.tabs.add' },
    { id: 'layers', icon: LayersIcon, labelKey: 'site.rail.tabs.layers' },
    { id: 'pages', icon: FilesIcon, labelKey: 'site.rail.tabs.pages' },
    { id: 'theme', icon: PaletteIcon, labelKey: 'site.rail.tabs.theme' },
    { id: 'navigation', icon: PanelTopIcon, labelKey: 'site.rail.tabs.navigation' },
    { id: 'assets', icon: ImageIcon, labelKey: 'site.rail.tabs.assets' }
  ];

  function togglePanel(panel: SiteRailPanel) {
    session.railPanel = session.railPanel === panel ? null : panel;
  }
</script>

<div class="flex h-full min-h-0">
  <Tooltip.Provider delayDuration={300}>
    <nav
      class="ui:bg-background flex w-14 shrink-0 flex-col items-center gap-1 border-r py-2"
      aria-label={$t('site.rail.label')}
    >
      {#each railItems as item (item.id)}
        {@const isActive = session.railPanel === item.id}
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                aria-pressed={isActive}
                aria-controls="site-rail-panel"
                class="ui:text-muted-foreground ui:hover:text-foreground ui:focus-visible:ring-ring flex w-12 flex-col items-center gap-0.5 rounded-md px-1 py-2 text-[10px] font-medium outline-none focus-visible:ring-2 {isActive
                  ? 'ui:bg-accent ui:text-accent-foreground'
                  : 'ui:hover:bg-accent/60'}"
                onclick={() => togglePanel(item.id)}
              >
                <item.icon class="size-5" />
                <span>{$t(item.labelKey)}</span>
              </button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="right" sideOffset={6}>
            {isActive ? $t('site.rail.collapse', { panel: $t(item.labelKey) }) : $t(item.labelKey)}
          </Tooltip.Content>
        </Tooltip.Root>
      {/each}
    </nav>
  </Tooltip.Provider>

  {#if session.railPanel}
    <section
      id="site-rail-panel"
      class="ui:bg-background flex min-h-0 w-70 min-w-0 shrink-0 flex-col overflow-y-auto border-r"
    >
      {#if session.railPanel === 'add'}
        <AddPanel />
      {:else if session.railPanel === 'layers'}
        <LayersPanel />
      {:else if session.railPanel === 'pages'}
        <PagesPanel />
      {:else if session.railPanel === 'theme'}
        <ThemePanel />
      {:else if session.railPanel === 'navigation'}
        <NavigationPanel />
      {:else if session.railPanel === 'assets'}
        <AssetsPanel />
      {/if}
    </section>
  {/if}
</div>
