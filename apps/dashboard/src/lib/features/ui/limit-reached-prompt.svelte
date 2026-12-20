<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import {
    EXTRA_ORGANIZATION_ADDON,
    EXTRA_ORGANIZATION_ADDON_PRODUCT_ID,
    EXTRA_STORAGE_ADDON,
    EXTRA_STORAGE_ADDON_PRODUCT_ID,
    formatStorageBytes
  } from '@cio/utils/plans';

  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPlan, isOrgAdmin, isSecondaryOrganization } from '$lib/utils/store/org';
  import { closeLimitReachedPrompt, limitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import type { AddonCheckoutKey } from '$features/settings/utils/types';
  import { buildAddonCheckoutUrl } from '$features/settings/utils/billing-portal-utils';
  import { ENTERPRISE_SALES_LINK, canOfferExtraStorage, getLimitPromptAction } from './utils/limit-reached-utils';

  const prompt = $derived($limitReachedPrompt);
  const resource = $derived(prompt?.resource ?? null);
  const resourceKey = $derived(resource ?? 'feature');
  const action = $derived(getLimitPromptAction(resource, $currentOrgPlan?.planName));
  const isAddonAvailable = $derived(
    action !== 'buy_extra_organization' || Boolean(EXTRA_ORGANIZATION_ADDON_PRODUCT_ID)
  );
  const canAct = $derived(isAddonAvailable && (action === 'contact_sales' || $isOrgAdmin === true));
  const canBuyStorage = $derived(
    canOfferExtraStorage(resource, $currentOrgPlan?.planName) &&
      Boolean(EXTRA_STORAGE_ADDON_PRODUCT_ID) &&
      $isOrgAdmin === true &&
      !$isSecondaryOrganization
  );
  const extraStorageAmount = formatStorageBytes(EXTRA_STORAGE_ADDON.AMOUNT);

  function startAddonCheckout(addon: AddonCheckoutKey) {
    const returnTo = `${window.location.pathname}${window.location.search}`;

    window.location.href = buildAddonCheckoutUrl(addon, $currentOrg.id, returnTo, window.location.origin);
  }

  function handleExtraStorage() {
    capturePosthogEvent('limit_reached_prompt_action', { resource: resourceKey, action: 'buy_extra_storage' });
    closeLimitReachedPrompt();
    startAddonCheckout('extra-storage');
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
      startAddonCheckout('extra-organization');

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
      <Dialog.Title>{$t(`limit_reached.title.${resourceKey}`)}</Dialog.Title>
      <Dialog.Description>{$t(`limit_reached.body.${resourceKey}`)}</Dialog.Description>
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

    {#if !canAct}
      <p class="ui:text-muted-foreground text-sm">{$t('limit_reached.admin_only')}</p>
    {/if}

    <Dialog.Footer>
      {#if canBuyStorage}
        <Button size="sm" variant="secondary" testId="limit-reached-add-storage" onclick={handleExtraStorage}>
          {$t('limit_reached.extra_storage_cta', { amount: extraStorageAmount })}
        </Button>
      {/if}
      <Button size="sm" variant="outline" onclick={closeLimitReachedPrompt}>{$t('limit_reached.dismiss')}</Button>
      {#if canAct}
        <Button size="sm" onclick={handleAction}>{$t(`limit_reached.cta.${action}`)}</Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
