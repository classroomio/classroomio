<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { courseApi } from '$features/course/api';
  import { pluginsApi } from '$features/plugins';
  import { PluginHostFrame } from '$features/plugins/components';
  import { findPluginPageContribution } from '$features/plugins/utils/page-navigation';
  import type { ResolvedContributionItem } from '$features/plugins/utils/types';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import BlocksIcon from '@lucide/svelte/icons/blocks';
  import Loader2Icon from '@lucide/svelte/icons/loader-2';

  let listedOrganizationId = '';
  let navigationContributions = $state<ResolvedContributionItem[] | null>(null);
  let pageContributions = $state<ResolvedContributionItem[] | null>(null);

  const courseOrganizationId = $derived(courseApi.course?.group?.organizationId ?? '');
  const isLoading = $derived(navigationContributions === null || pageContributions === null);

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || !courseOrganizationId || organizationId !== courseOrganizationId) {
      listedOrganizationId = '';
      navigationContributions = null;
      pageContributions = null;
      return;
    }

    if (listedOrganizationId === organizationId) return;

    listedOrganizationId = organizationId;
    navigationContributions = null;
    pageContributions = null;
    void Promise.all([
      pluginsApi.listOrgContributions(organizationId, 'course.navigation'),
      pluginsApi.listOrgContributions(organizationId, 'plugin.page')
    ]).then(([navigationItems, pages]) => {
      if ($currentOrg.id !== organizationId || courseOrganizationId !== organizationId) return;

      navigationContributions = navigationItems;
      pageContributions = pages;
    });
  });

  const contribution = $derived(
    navigationContributions && pageContributions
      ? findPluginPageContribution(
          navigationContributions,
          pageContributions,
          'course.navigation',
          page.params.pluginId,
          page.params.pageId
        )
      : undefined
  );
</script>

<div class="flex h-full w-full flex-col">
  {#if isLoading}
    <div class="ui:text-muted-foreground flex h-96 flex-col items-center justify-center gap-3">
      <Loader2Icon class="ui:text-primary size-6 animate-spin" />
      <span class="text-sm">{$t('plugins.loading')}</span>
    </div>
  {:else if !contribution}
    <div class="ui:border-border ui:bg-background mx-auto mt-16 max-w-md rounded-xl border p-8 text-center">
      <div class="ui:bg-muted ui:text-muted-foreground mx-auto flex size-12 items-center justify-center rounded-full">
        <BlocksIcon class="size-6" />
      </div>
      <h3 class="ui:text-foreground mt-4 text-base font-semibold">
        {$t('plugins.not_found')}
      </h3>
      <p class="ui:text-muted-foreground mt-1 text-xs">
        {$t('plugins.not_found_desc')}
      </p>
      <a
        href={resolve(`/courses/${page.params.id}`, {})}
        class="ui:bg-primary ui:text-primary-foreground mt-6 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium"
      >
        <ArrowLeftIcon class="size-3.5" />
        <span>{$t('course.sidebar.back_to_course')}</span>
      </a>
    </div>
  {:else if contribution.artifactUrl}
    <div class="flex h-[calc(100vh-3.5rem)] w-full flex-col overflow-hidden">
      {#key `${contribution.installationId}:${contribution.contributionId}:${page.params.id}`}
        <PluginHostFrame
          installationId={contribution.installationId}
          pluginId={contribution.pluginId}
          version={contribution.version}
          contributionId={contribution.contributionId}
          grantedScopes={contribution.grantedScopes}
          availableEntrypoints={contribution.availableEntrypoints}
          organizationId={$currentOrg.id}
          srcUrl={contribution.artifactUrl}
          title={contribution.title}
          target="plugin.page"
          resource={{ type: 'course', id: page.params.id }}
          className="h-full w-full border-0"
        />
      {/key}
    </div>
  {/if}
</div>
