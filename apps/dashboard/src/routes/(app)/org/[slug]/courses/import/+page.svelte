<script lang="ts">
  import { BackButton } from '@cio/ui';
  import * as Page from '@cio/ui/base/page';
  import { MigrationImport } from '$features/migration/pages';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
</script>

<svelte:head>
  <title>{$t('migration.page_title')} - ClassroomIO</title>
</svelte:head>

<Page.Root class="mx-auto w-full max-w-4xl px-4">
  <Page.Header>
    <Page.HeaderContent>
      <BackButton href={`${$currentOrgPath}/courses`} label={$t('migration.back_to_courses')} class="p-0!" />
      <Page.Title>{$t('migration.page_title')}</Page.Title>
      <Page.Subtitle>{$t('migration.page_subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
  </Page.Header>
  <Page.Body>
    {#snippet child()}
      <MigrationImport />
    {/snippet}
  </Page.Body>
</Page.Root>
