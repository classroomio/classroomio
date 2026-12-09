<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import { Button } from '@cio/ui/base/button';
  import * as Page from '@cio/ui/base/page';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { VisitOrgSiteButton } from '$features/ui';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { isSiteBuilderEnabled } from '$features/site/utils/feature-flag';
  import type { Snippet } from 'svelte';

  let { children }: { children?: Snippet } = $props();

  const tabs = [
    { value: 'pages', path: '/site', label: 'site.manage.tabs.pages' },
    { value: 'posts', path: '/site/posts', label: 'site.manage.tabs.posts' },
    { value: 'forms', path: '/site/forms', label: 'site.manage.tabs.forms' },
    { value: 'templates', path: '/site/templates', label: 'site.manage.tabs.templates' },
    { value: 'history', path: '/site/history', label: 'site.manage.tabs.history' }
  ] as const;

  const currentTab = $derived.by(() => {
    const pathname = page.url.pathname;

    if (pathname.endsWith('/site/posts')) return 'posts';

    if (pathname.endsWith('/site/forms')) return 'forms';

    if (pathname.endsWith('/site/templates')) return 'templates';

    if (pathname.endsWith('/site/history')) return 'history';

    return 'pages';
  });

  $effect(() => {
    const isOrgLoaded = Boolean($currentOrg.id && $currentOrg.roleId) && $currentOrg.siteName === page.params.slug;

    if (!isOrgLoaded || isSiteBuilderEnabled($currentOrg, page.url)) return;

    void goto(resolve(`${$currentOrgPath}/landingpage`, {}));
  });

  function handleTabChange(value: string) {
    const nextTab = tabs.find((tab) => tab.value === value);

    if (!nextTab || nextTab.value === currentTab) return;

    goto(resolve(`${$currentOrgPath}${nextTab.path}`, {}));
  }
</script>

<svelte:head>
  <title>{$t('site.manage.title')} - ClassroomIO</title>
</svelte:head>

<Page.Root class="w-full gap-2 pb-10 md:max-w-6xl lg:mx-auto">
  <Page.Header class="my-1 py-1">
    <Page.HeaderContent>
      <Page.Title>{$t('site.manage.title')}</Page.Title>
      <Page.Subtitle>{$t('site.manage.subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
    <Page.Action>
      <VisitOrgSiteButton labelKey="site.manage.view_site" variant="secondary" />
      <Button href={resolve(`${$currentOrgPath}/site/edit`, {})} class="ml-2" data-testid="site-open-builder">
        <PencilIcon class="size-4" />
        {$t('site.manage.open_builder')}
      </Button>
    </Page.Action>
  </Page.Header>

  <div class="mb-2">
    <UnderlineTabs.Root value={currentTab} onValueChange={handleTabChange}>
      <UnderlineTabs.List class="flex flex-wrap gap-2 border-b">
        {#each tabs as tab (tab.value)}
          <UnderlineTabs.Trigger value={tab.value}>{$t(tab.label)}</UnderlineTabs.Trigger>
        {/each}
      </UnderlineTabs.List>
    </UnderlineTabs.Root>
  </div>

  {@render children?.()}
</Page.Root>
