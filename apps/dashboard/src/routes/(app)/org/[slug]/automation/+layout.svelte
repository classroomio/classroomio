<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import type { Snippet } from 'svelte';

  let { children }: { children?: Snippet } = $props();

  const tabs = [
    { value: 'mcp', route: '/(app)/org/[slug]/automation/mcp', label: 'automation.tabs.mcp' },
    { value: 'api', route: '/(app)/org/[slug]/automation/api', label: 'automation.tabs.api' },
    { value: 'zapier', route: '/(app)/org/[slug]/automation/zapier', label: 'automation.tabs.zapier' },
    { value: 'webhooks', route: '/(app)/org/[slug]/automation/webhooks', label: 'automation.tabs.webhooks' }
  ] as const;

  function getCurrentTab(pathname: string) {
    if (pathname.includes('/automation/mcp')) return 'mcp';
    if (pathname.includes('/automation/api')) return 'api';
    if (pathname.includes('/automation/zapier')) return 'zapier';
    if (pathname.includes('/automation/webhooks')) return 'webhooks';
    return 'mcp';
  }

  let currentTab = $derived(getCurrentTab(page.url.pathname));

  function handleTabChange(value: string) {
    const nextTab = tabs.find((tab) => tab.value === value);
    if (!nextTab || value === currentTab) return;
    const orgSlug = $currentOrg.siteName || page.params.slug;
    if (!orgSlug) return;
    goto(resolve(nextTab.route, { slug: encodeURIComponent(orgSlug) })).catch(() => {
      snackbar.error('snackbar.something');
    });
  }
</script>

<div class="mx-auto mt-4 w-full max-w-4xl">
  <div class="mb-2 px-2">
    <UnderlineTabs.Root value={currentTab} onValueChange={(event) => handleTabChange(event)}>
      <UnderlineTabs.List class="flex flex-wrap gap-2 border-b">
        {#each tabs as tab}
          <UnderlineTabs.Trigger value={tab.value}>
            {$t(tab.label)}
          </UnderlineTabs.Trigger>
        {/each}
      </UnderlineTabs.List>
    </UnderlineTabs.Root>
  </div>
  {@render children?.()}
</div>
