<script lang="ts">
  import { PathsListing, CreatePathButton } from '$features/learning-path';
  import { learningPathApi } from '$features/learning-path/api';
  import { pathListScopeQuery } from '$features/learning-path/utils/path-list-filters';
  import * as Page from '@cio/ui/base/page';
  import * as Alert from '@cio/ui/base/alert';
  import { t } from '$lib/utils/functions/translations';
  import { UpgradeBanner } from '$features/ui';
  import { canUseLearningPaths, isOrgAdmin } from '$lib/utils/store/org';

  let { data } = $props();

  $effect(() => {
    const query = pathListScopeQuery(data.filters);
    learningPathApi.setPathList(data.paths ?? [], data.pagination, { orgId: data.orgId ?? '', query });
  });
</script>

<svelte:head>
  <title>{$t('learningPath.listing.title')} - ClassroomIO</title>
</svelte:head>

<Page.Root class="w-full">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('learningPath.listing.title')}</Page.Title>
      <Page.Subtitle>
        {$t('learningPath.listing.subtitle')}
        <a
          href="https://classroomio.com/help/learning-paths/understand-learning-paths"
          target="_blank"
          rel="noopener noreferrer"
          class="ui:text-primary underline"
          data-testid="learning-paths-help-link"
        >
          {$t('learningPath.listing.learn_more')}
        </a>
      </Page.Subtitle>
    </Page.HeaderContent>
    <Page.Action>
      <CreatePathButton isResponsive />
    </Page.Action>
  </Page.Header>
  <Page.Body>
    {#snippet child()}
      {#if data.loadError}
        <Alert.Callout
          variant="destructive"
          title={$t('learningPath.listing.load_error_title')}
          description={data.loadError}
          class="mb-6"
        />
      {:else}
        <UpgradeBanner visible={$isOrgAdmin && !$canUseLearningPaths} className="mb-6">
          {$t('upgrade.learning_paths')}
        </UpgradeBanner>
        <PathsListing loadError={data.loadError} />
      {/if}
    {/snippet}
  </Page.Body>
</Page.Root>
