<script lang="ts">
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import {
    EXTRA_ORGANIZATION_ADDON,
    EXTRA_ORGANIZATION_ADDON_PRODUCT_ID,
    EXTRA_STORAGE_ADDON,
    formatStorageBytes
  } from '@cio/utils/plans';

  import { t } from '$lib/utils/functions/translations';
  import {
    currentOrg,
    currentOrgPath,
    currentOrgPlan,
    isOrgAdmin,
    isSecondaryOrganization
  } from '$lib/utils/store/org';
  import { closeLimitReachedPrompt, limitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import { canPurchaseExtraStorage, startAddonCheckout } from '$features/settings/utils/billing-portal-utils';
  import {
    ENTERPRISE_SALES_LINK,
    getLimitPromptAction,
    getLimitPromptBlockedReason
  } from './utils/limit-reached-utils';

  const prompt = $derived($limitReachedPrompt);
  const resource = $derived(prompt?.resource ?? null);
  const resourceKey = $derived(resource ?? 'feature');
  const action = $derived(getLimitPromptAction(resource, $currentOrgPlan?.planName));
  const blockedReason = $derived(
    getLimitPromptBlockedReason({
      action,
      isAdmin: $isOrgAdmin === true,
      isExtraOrganizationAddonConfigured: Boolean(EXTRA_ORGANIZATION_ADDON_PRODUCT_ID)
    })
  );
  const canAct = $derived(blockedReason === null);
  const canBuyStorage = $derived(
    resource === 'storageBytes' &&
      canPurchaseExtraStorage({
        isAdmin: $isOrgAdmin === true,
        isSecondaryOrganization: $isSecondaryOrganization,
        planName: $currentOrgPlan?.planName
      })
  );
  const canBuyCredits = $derived(resource === 'aiTokens' && $isOrgAdmin === true && $currentOrgPath !== '#');
  const extraStorageAmount = formatStorageBytes(EXTRA_STORAGE_ADDON.AMOUNT);

  function handleExtraStorage() {
    capturePosthogEvent('limit_reached_prompt_action', { resource: resourceKey, action: 'buy_extra_storage' });
    closeLimitReachedPrompt();
    startAddonCheckout('extra-storage', $currentOrg.id);
  }

  function handleBuyCredits() {
    capturePosthogEvent('limit_reached_prompt_action', { resource: resourceKey, action: 'buy_ai_credits' });
    closeLimitReachedPrompt();
  }

  function handleAction() {
    const selectedAction = action;

    capturePosthogEvent('limit_reached_prompt_action', { resource: resourceKey, action: selectedAction });
    closeLimitReachedPrompt();

    if (selectedAction === 'upgrade') {
      openUpgradeModal();

      return;
    }

    if (selectedAction === 'buy_extra_organization') {
      startAddonCheckout('extra-organization', $currentOrg.id);

      return;
    }

    window.open(ENTERPRISE_SALES_LINK, '_blank');
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) closeLimitReachedPrompt();
  }
</script>

<Dialog.Root open={prompt !== null} onOpenChange={handleOpenChange}>
  <Dialog.Content class="max-w-md">
    <Dialog.Header>
      <Dialog.Title>{prompt?.message?.title ?? $t(`limit_reached.title.${resourceKey}`)}</Dialog.Title>
      <Dialog.Description>{prompt?.message?.body ?? $t(`limit_reached.body.${resourceKey}`)}</Dialog.Description>
    </Dialog.Header>

    {#if action === 'buy_extra_organization'}
      <p class="ui:text-muted-foreground text-sm">
        {$t('limit_reached.extra_organization_price', { price: EXTRA_ORGANIZATION_ADDON.MONTHLY_PRICE_USD })}
      </p>
    {/if}

    {#if canBuyStorage}
      <p class="ui:text-muted-foreground text-sm">
        {$t('limit_reached.extra_storage_price', {
          price: EXTRA_STORAGE_ADDON.MONTHLY_PRICE_USD,
          amount: extraStorageAmount
        })}
      </p>
    {/if}

    {#if blockedReason}
      <p class="ui:text-muted-foreground text-sm">{$t(`limit_reached.${blockedReason}`)}</p>
    {/if}

    <Dialog.Footer>
      {#if canBuyStorage}
        <Button size="sm" variant="secondary" testId="limit-reached-add-storage" onclick={handleExtraStorage}>
          {$t('limit_reached.extra_storage_cta', { amount: extraStorageAmount })}
        </Button>
      {/if}
      <Button size="sm" variant="outline" onclick={closeLimitReachedPrompt}>{$t('limit_reached.dismiss')}</Button>
      {#if canAct}
        <Button size="sm" variant={canBuyCredits ? 'secondary' : 'default'} onclick={handleAction}>
          {$t(`limit_reached.cta.${action}`)}
        </Button>
      {/if}
      {#if canBuyCredits}
        <Button
          size="sm"
          href={`${resolve(`${$currentOrgPath}/settings/ai-credits`, {})}#buy-tokens`}
          testId="limit-reached-buy-credits"
          onclick={handleBuyCredits}
        >
          {$t('ai_assistant.tokens_exhausted_buy_more')}
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
