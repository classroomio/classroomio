<script lang="ts">
  import * as Page from '@cio/ui/base/page';

  import { OrganizationsPage } from '$features/account';
  import CreateOrganizationButton from '$features/account/components/create-organization-button.svelte';
  import { accountApi } from '$features/account/api/account.svelte';
  import { t } from '$lib/utils/functions/translations';

  const limits = $derived(accountApi.limits);
</script>

<svelte:head>
  <title>{$t('account.organizations.page_title')} - ClassroomIO</title>
</svelte:head>

<Page.Header>
  <Page.HeaderContent>
    <Page.Title>
      {$t('account.organizations.page_title')}
      {#if limits && Number.isFinite(limits.allowance)}
        <span class="ml-2 text-sm">({limits.used} / {limits.allowance})</span>
      {/if}
    </Page.Title>
    <Page.Subtitle>{$t('account.organizations.page_description')}</Page.Subtitle>
  </Page.HeaderContent>
  <Page.Action>
    <CreateOrganizationButton />
  </Page.Action>
</Page.Header>
<Page.Body>
  {#snippet child()}
    <OrganizationsPage />
  {/snippet}
</Page.Body>
