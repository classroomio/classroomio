<script lang="ts">
  import * as Tabs from '@cio/ui/base/tabs';
  import { Button } from '@cio/ui/base/button';
  import { SITE_BLOCK_COMPONENTS, SiteIcon } from '@cio/ui/custom/site-builder';
  import ColumnsIcon from '@lucide/svelte/icons/columns-2';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import LayoutPanelTopIcon from '@lucide/svelte/icons/layout-panel-top';
  import MegaphoneIcon from '@lucide/svelte/icons/megaphone';
  import PanelBottomIcon from '@lucide/svelte/icons/panel-bottom';
  import PanelTopIcon from '@lucide/svelte/icons/panel-top';
  import type { Component } from 'svelte';

  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { toSiteBlockTranslationKey } from '../../utils/labels';
  import PageSettingsForm from '../rail/page-settings-form.svelte';
  import type { InspectorTab } from './inspector-utils';
  import AdvancedTab from './tabs/advanced-tab.svelte';
  import ContentTab from './tabs/content-tab.svelte';
  import StyleTab from './tabs/style-tab.svelte';

  const CHROME_ID_PREFIX = 'chrome:';
  const CHROME_ICONS: Record<string, Component<{ class?: string }>> = {
    header: PanelTopIcon,
    footer: PanelBottomIcon,
    announcement: MegaphoneIcon
  };

  const session = getSiteEditorContext();

  let chosenTab = $state<InspectorTab>('content');

  const store = $derived(session.store!);
  const selectedId = $derived(store.selectedId);
  const location = $derived(store.selectedLocation);
  const chromeKey = $derived(
    selectedId?.startsWith(CHROME_ID_PREFIX) ? selectedId.slice(CHROME_ID_PREFIX.length) : null
  );
  const tabs = $derived<InspectorTab[]>(
    location?.kind === 'block'
      ? ['content', 'style', 'advanced']
      : location?.kind === 'section'
        ? ['style', 'advanced']
        : ['advanced']
  );
  const activeTab = $derived(tabs.includes(chosenTab) ? chosenTab : tabs[0]);
  const blockEntry = $derived(location?.kind === 'block' ? SITE_BLOCK_COMPONENTS[location.node.type] : null);
  const isLocked = $derived(selectedId ? store.isLocked(selectedId) : false);
  const title = $derived.by(() => {
    if (blockEntry) return $t(toSiteBlockTranslationKey(blockEntry.label));

    if (location?.kind === 'section') {
      return $t('site.inspector.node.section', { number: location.sectionIndex + 1 });
    }

    if (location?.kind === 'column') return $t('site.inspector.node.column', { number: location.columnIndex + 1 });

    return '';
  });
</script>

<div class="ui:bg-background flex h-full min-h-0 w-80 shrink-0 flex-col border-l">
  {#if chromeKey}
    {@const ChromeIcon = CHROME_ICONS[chromeKey] ?? PanelTopIcon}
    <div class="flex items-center gap-2 border-b px-4 py-3">
      <ChromeIcon class="size-4" />
      <h2 class="truncate text-sm font-semibold">{$t(`site.inspector.chrome.${chromeKey}`)}</h2>
    </div>

    <div class="p-4">
      <div class="flex flex-col items-start gap-3 rounded-md border p-4">
        <p class="ui:text-muted-foreground text-sm">{$t('site.inspector.chrome.description')}</p>
        <Button size="sm" onclick={() => (session.railPanel = 'navigation')}>
          {$t('site.inspector.chrome.open_navigation')}
        </Button>
      </div>
    </div>
  {:else if !location}
    <div class="flex items-center gap-2 border-b px-4 py-3">
      <FileTextIcon class="size-4" />
      <h2 class="truncate text-sm font-semibold">{$t('site.inspector.page_settings')}</h2>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-4">
      <PageSettingsForm pageId={store.pageId} />
    </div>
  {:else}
    <div class="flex items-center gap-2 border-b px-4 py-3">
      {#if blockEntry}
        <SiteIcon name={blockEntry.icon} class="size-4" />
      {:else if location.kind === 'section'}
        <LayoutPanelTopIcon class="size-4" />
      {:else}
        <ColumnsIcon class="size-4" />
      {/if}
      <h2 class="truncate text-sm font-semibold">{title}</h2>
    </div>

    <Tabs.Root
      value={activeTab}
      onValueChange={(next) => (chosenTab = next as InspectorTab)}
      class="min-h-0 flex-1 gap-0"
    >
      <div class="border-b px-4 py-2">
        <Tabs.List class="w-full">
          {#each tabs as tab (tab)}
            <Tabs.Trigger value={tab}>{$t(`site.inspector.tab.${tab}`)}</Tabs.Trigger>
          {/each}
        </Tabs.List>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto p-4">
        {#if isLocked}
          <p class="ui:bg-muted ui:text-muted-foreground mb-4 rounded-md px-3 py-2 text-xs">
            {$t('site.inspector.locked')}
          </p>
        {/if}

        <div inert={isLocked} class="flex flex-col gap-4">
          {#key selectedId}
            {#if activeTab === 'content' && location.kind === 'block'}
              <ContentTab block={location.node} />
            {:else if activeTab === 'style' && location.kind !== 'column'}
              <StyleTab node={location.node} />
            {:else if activeTab === 'advanced'}
              <AdvancedTab node={location.node} />
            {/if}
          {/key}
        </div>
      </div>
    </Tabs.Root>
  {/if}
</div>
