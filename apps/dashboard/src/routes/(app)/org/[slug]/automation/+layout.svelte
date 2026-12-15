<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { Badge } from '@cio/ui/base/badge';
  import { currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import type { Snippet } from 'svelte';

  let { children }: { children?: Snippet } = $props();

  const tabs = [
    { value: 'mcp', href: '/automation/mcp', label: 'automation.tabs.mcp' },
    { value: 'api', href: '/automation/api', label: 'automation.tabs.api' },
    { value: 'zapier', href: '/automation/zapier', label: 'automation.tabs.zapier' },
    { value: 'data', href: '/automation/data', label: 'automation.tabs.data', isNew: true, adminOnly: true },
    { value: 'webhooks', href: '/automation/webhooks', label: 'automation.tabs.webhooks' }
  ] as const;

  const visibleTabs = $derived(tabs.filter((tab) => !('adminOnly' in tab) || $isOrgAdmin !== false));

  function getCurrentTab(pathname: string) {
    if (pathname.includes('/automation/mcp')) return 'mcp';
    if (pathname.includes('/automation/api')) return 'api';
    if (pathname.includes('/automation/zapier')) return 'zapier';
    if (pathname.includes('/automation/webhooks')) return 'webhooks';
    if (pathname.includes('/automation/data')) return 'data';
    return 'mcp';
  }

  let currentTab = $derived(getCurrentTab(page.url.pathname));

  function handleTabChange(value: string) {
    const nextTab = tabs.find((tab) => tab.value === value);
    if (!nextTab || value === currentTab) return;
    goto($currentOrgPath + nextTab.href);
  }
</script>

<div class="mx-auto mt-4 w-full {currentTab === 'data' ? 'max-w-7xl' : 'max-w-4xl'}">
  <div class="mb-2 px-2">
    <UnderlineTabs.Root value={currentTab} onValueChange={(event) => handleTabChange(event)}>
      <UnderlineTabs.List class="flex flex-wrap gap-2 border-b">
        {#each visibleTabs as tab (tab.value)}
          <UnderlineTabs.Trigger value={tab.value}>
            {$t(tab.label)}
            {#if 'isNew' in tab}
              <Badge variant="secondary" class="ml-1.5">{$t('automation.tabs.new_badge')}</Badge>
            {/if}
          </UnderlineTabs.Trigger>
        {/each}
      </UnderlineTabs.List>
    </UnderlineTabs.Root>
  </div>
  {@render children?.()}
</div>
