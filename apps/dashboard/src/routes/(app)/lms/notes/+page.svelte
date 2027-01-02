<script lang="ts">
  import { MyNotesPage } from '$features/kb/pages';
  import { t } from '$lib/utils/functions/translations';
  import * as Page from '@cio/ui/base/page';
</script>

<svelte:head>
  <title>{$t('kb.page_title')} - ClassroomIO</title>
</svelte:head>

<Page.Root class="w-full">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('kb.heading')}</Page.Title>
      <Page.Subtitle>{$t('kb.description')}</Page.Subtitle>
    </Page.HeaderContent>
  </Page.Header>
  <Page.Body>
    {#snippet child()}
      <MyNotesPage />
    {/snippet}
  </Page.Body>
</Page.Root>
