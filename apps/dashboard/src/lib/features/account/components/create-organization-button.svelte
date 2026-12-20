<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import ZapIcon from '@lucide/svelte/icons/zap';

  import { accountApi } from '$features/account/api/account.svelte';
  import CreateOrganizationDialog from '$features/account/components/create-organization-dialog.svelte';
  import { isPrimaryOrganization } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { t } from '$lib/utils/functions/translations';

  let isCreateOpen = $state(false);

  const limits = $derived(accountApi.limits);
  const isBlocked = $derived(limits ? limits.requiresUpgrade || !limits.canCreate : false);
</script>

{#if $isPrimaryOrganization && limits}
  {#if isBlocked}
    <Button
      title={limits.requiresUpgrade
        ? $t('account.organizations.create_cta_disabled_upgrade')
        : $t('account.organizations.create_cta_disabled_limit', { allowance: limits.allowance })}
      onclick={() => openLimitReachedPrompt('academies')}
    >
      <ZapIcon />
      {$t('account.organizations.create_cta')}
    </Button>
  {:else}
    <Button onclick={() => (isCreateOpen = true)}>
      {$t('account.organizations.create_cta')}
    </Button>
  {/if}
{/if}

<CreateOrganizationDialog bind:open={isCreateOpen} />
