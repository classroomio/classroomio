<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { EXTRA_ORGANIZATION_ADDON, EXTRA_ORGANIZATION_ADDON_PRODUCT_ID } from '@cio/utils/plans';

  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPlan, isOrgAdmin } from '$lib/utils/store/org';
  import { closeLimitReachedPrompt, limitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import { ENTERPRISE_SALES_LINK, getLimitPromptAction } from './utils/limit-reached-utils';

  const prompt = $derived($limitReachedPrompt);
  const resource = $derived(prompt?.resource ?? null);
  const resourceKey = $derived(resource ?? 'feature');
  const action = $derived(getLimitPromptAction(resource, $currentOrgPlan?.planName));
  const isAddonAvailable = $derived(
    action !== 'buy_extra_organization' || Boolean(EXTRA_ORGANIZATION_ADDON_PRODUCT_ID)
  );
  const canAct = $derived(isAddonAvailable && (action === 'contact_sales' || $isOrgAdmin === true));

  function startExtraOrganizationCheckout() {
    const checkoutURL = new URL('/api/polar/addon', window.location.origin);

    checkoutURL.searchParams.set('orgId', $currentOrg.id);
    checkoutURL.searchParams.set('addon', 'extra-organization');
    checkoutURL.searchParams.set('returnTo', `${window.location.pathname}${window.location.search}`);

    window.location.href = checkoutURL.toString();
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
      startExtraOrganizationCheckout();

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

    {#if !canAct}
      <p class="ui:text-muted-foreground text-sm">{$t('limit_reached.admin_only')}</p>
    {/if}

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={closeLimitReachedPrompt}>{$t('limit_reached.dismiss')}</Button>
      {#if canAct}
        <Button size="sm" onclick={handleAction}>{$t(`limit_reached.cta.${action}`)}</Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
