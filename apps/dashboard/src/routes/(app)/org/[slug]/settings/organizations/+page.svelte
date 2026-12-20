<script lang="ts">
  import * as Page from '@cio/ui/base/page';

  import { OrganizationsPage } from '$features/account';
  import { t } from '$lib/utils/functions/translations';
</script>

<svelte:head>
  <title>{$t('account.organizations.page_title')} - ClassroomIO</title>
</svelte:head>

<Page.Header>
  <Page.HeaderContent>
    <Page.Title>{$t('account.organizations.page_title')}</Page.Title>
    <Page.Subtitle>{$t('account.organizations.page_description')}</Page.Subtitle>
  </Page.HeaderContent>
</Page.Header>
<Page.Body>
  {#snippet child()}
    <OrganizationsPage />
  {/snippet}
</Page.Body>
