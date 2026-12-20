<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { CompactLoader } from '@cio/ui/custom/compact-loader';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';

  import { accountApi } from '$features/account/api/account.svelte';
  import CreateOrganizationDialog from '$features/account/components/create-organization-dialog.svelte';
  import { currentOrg, isPrimaryOrganization } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { t } from '$lib/utils/functions/translations';

  let isCreateOpen = $state(false);
  let confirmDeleteId = $state<string | null>(null);

  $effect(() => {
    if (!$currentOrg.id) return;

    accountApi.listOrganizations();
    accountApi.loadUsage();
  });

  const limits = $derived(accountApi.limits);
  const usage = $derived(accountApi.usage);
  const organizations = $derived(accountApi.organizations);

  const ctaState = $derived.by(() => {
    if (!limits) return { kind: 'loading' as const };

    if (limits.requiresUpgrade) {
      return { kind: 'upgrade' as const };
    }

    if (!limits.canCreate) {
      return { kind: 'limit' as const, allowance: limits.allowance };
    }

    return { kind: 'create' as const, used: limits.used, allowance: limits.allowance };
  });

  async function onDelete(id: string) {
    await accountApi.deleteOrganization(id);
    confirmDeleteId = null;
  }
</script>

{#if !$isPrimaryOrganization}
  <div class="ui:text-muted-foreground rounded border p-4">
    {$t('account.organizations.secondary_billing_notice', { primaryName: $currentOrg.name })}
  </div>
{:else}
  <Field.Group class="w-full max-w-2xl px-2">
    {#if usage}
      <Field.Set>
        <div class="rounded border p-4">
          <p class="text-sm">
            {$t('account.organizations.usage_banner', {
              students: usage.learnerCount,
              tokens: usage.tokensUsedThisMonth,
              organizations: usage.organizationCount
            })}
          </p>
        </div>
      </Field.Set>
      <Field.Separator />
    {/if}

    <Field.Set>
      <div class="flex items-center justify-between">
        <Field.Legend>{$t('account.organizations.page_title')}</Field.Legend>

        {#if ctaState.kind === 'create'}
          <Button onclick={() => (isCreateOpen = true)}>
            {$t('account.organizations.create_cta')}
            {#if Number.isFinite(ctaState.allowance)}
              <span class="ui:text-muted-foreground ml-2">
                {$t('account.organizations.create_cta_used', { used: ctaState.used, allowance: ctaState.allowance })}
              </span>
            {/if}
          </Button>
        {:else if ctaState.kind === 'limit'}
          <Button variant="outline" onclick={() => openLimitReachedPrompt('academies')}>
            {$t('account.organizations.create_cta_disabled_limit', { allowance: ctaState.allowance })}
            <span class="ml-2 underline">{$t('account.organizations.upgrade_link')}</span>
          </Button>
        {:else if ctaState.kind === 'upgrade'}
          <Button variant="outline" onclick={() => openLimitReachedPrompt('academies')}>
            {$t('account.organizations.create_cta_disabled_upgrade')}
            <span class="ml-2 underline">{$t('account.organizations.upgrade_link')}</span>
          </Button>
        {/if}
      </div>

      <Field.Group>
        {#if accountApi.isLoading && organizations.length === 0}
          <CompactLoader label={$t('common.loading')} />
        {:else}
          {#each organizations as organization}
            <Field.Field>
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-3">
                  <p class="text-sm font-medium">{organization.name}</p>
                  <span class="ui:text-muted-foreground text-xs">{organization.siteName}</span>
                  {#if organization.isPrimary}
                    <Badge variant="secondary">{$t('account.organizations.primary_badge')}</Badge>
                  {/if}
                  {#if organization.readOnlyUntil}
                    <Badge variant="outline" class="text-yellow-700"
                      >{$t('account.organizations.read_only_badge')}</Badge
                    >
                  {/if}
                </div>

                {#if !organization.isPrimary}
                  <Button
                    variant="ghost"
                    class="text-red-500 hover:text-red-700"
                    onclick={() => (confirmDeleteId = organization.id)}
                  >
                    {$t('account.organizations.delete_action')}
                  </Button>
                {/if}
              </div>
            </Field.Field>
          {/each}
        {/if}
      </Field.Group>
    </Field.Set>
  </Field.Group>
{/if}

<CreateOrganizationDialog bind:open={isCreateOpen} />

<Dialog.Root open={confirmDeleteId !== null} onOpenChange={(open) => !open && (confirmDeleteId = null)}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>{$t('account.organizations.delete_confirm_title')}</Dialog.Title>
    </Dialog.Header>
    <p class="ui:text-muted-foreground">{$t('account.organizations.delete_confirm_body')}</p>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (confirmDeleteId = null)}>{$t('account.organizations.cancel')}</Button>
      <Button
        variant="destructive"
        onclick={() => confirmDeleteId && onDelete(confirmDeleteId)}
        loading={accountApi.isLoading}
        disabled={accountApi.isLoading}
      >
        {$t('account.organizations.delete_action')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
