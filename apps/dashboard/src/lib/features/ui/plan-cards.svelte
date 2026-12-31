<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { PricingCard } from '@cio/ui/custom/pricing-card';
  import { PricingToggle } from '@cio/ui/custom/pricing-toggle';
  import {
    CLOUD_PLANS,
    CLOUD_PRICING_PLANS,
    PLAN,
    PLAN_NAMES,
    PURCHASABLE_PLAN_NAMES,
    type BillingInterval
  } from '@cio/utils/plans';

  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { currentOrg, currentOrgPlan, isOrgAdmin, isSecondaryOrganization, managedOrgs } from '$lib/utils/store/org';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import {
    UPGRADE_CONFIRMATION_PARAM,
    UPGRADE_PLAN_PARAM,
    UPGRADE_PARAM,
    runUpgradeCheckoutHandoffs
  } from '$lib/utils/store/upgrade-modal';
  import { getPrimaryOrgName } from '$features/org/utils/add-organization-utils';
  import { buildPolarPortalUrl } from '$features/settings/utils/billing-portal-utils';
  import PlanDowngradeDialog from './plan-downgrade-dialog.svelte';
  import { FREE_PLAN_KEY, getFreePlanCard } from './utils/plan-cards-utils';
  import { getDowngradePath } from './utils/plan-downgrade-utils';
  import {
    getDefaultBillingInterval,
    getUpgradePlanAction,
    needsEarlyAdopterSwitchConfirmation,
    type UpgradePlanAction
  } from './utils/upgrade-plan-utils';

  type CloudPlanName = keyof typeof CLOUD_PLANS;

  type PendingSwitch = { planName: CloudPlanName; action: UpgradePlanAction };

  type PendingDowngrade = {
    confirmKind: 'portal' | 'contact_support';
    planName: typeof FREE_PLAN_KEY | CloudPlanName;
  };

  interface Props {
    showFree?: boolean;
    /** Plans to offer, in display order. Defaults to every purchasable plan; Enterprise is quoted per customer. */
    plans?: CloudPlanName[];
    /** Hide the Early Adopter switch warning when the cards are not a switch. */
    showEarlyAdopterWarning?: boolean;
  }

  let { showFree = false, plans = [...PURCHASABLE_PLAN_NAMES], showEarlyAdopterWarning = true }: Props = $props();

  const planNames = $derived(plans);
  const primaryName = $derived(getPrimaryOrgName($currentOrg, $managedOrgs));
  const freePlanCard = getFreePlanCard();

  let isLoadingPlan: string | null = $state(null);
  const hasPolarSubscription = $derived(
    $currentOrgPlan?.provider === 'polar' && Boolean($currentOrgPlan?.subscriptionId)
  );
  let isYearlyPlan = $derived(getDefaultBillingInterval(hasPolarSubscription) === 'yearly');
  let pendingSwitch = $state<PendingSwitch | null>(null);
  let pendingDowngrade = $state<PendingDowngrade | null>(null);

  const billingInterval: BillingInterval = $derived(isYearlyPlan ? 'yearly' : 'monthly');
  const currentPlanName = $derived($currentOrgPlan?.planName ?? FREE_PLAN_KEY);
  const isEarlyAdopterPlan = $derived(showEarlyAdopterWarning && currentPlanName === PLAN.EARLY_ADOPTER);
  const priceSuffix = $derived(isYearlyPlan ? $t('pricing.modal.per_year') : $t('pricing.modal.per_month_billed'));

  function yearlyMonthlyNote(planName: CloudPlanName): string {
    if (!isYearlyPlan) return '';

    const pricing = CLOUD_PRICING_PLANS.find((entry) => entry.plan === planName);
    const yearlyPrice = pricing?.yearlyPrice ?? null;

    if (!yearlyPrice) return '';

    const currency = CLOUD_PLANS[planName]?.PRICE.CURRENCY ?? '$';

    return $t('pricing.modal.per_month_note', { currency, price: Math.round(yearlyPrice / 12) });
  }
  const orgContext = $derived({
    currentPlanName,
    hasPolarSubscription,
    isAdmin: $isOrgAdmin === true,
    isSecondaryOrganization: $isSecondaryOrganization
  });
  const pendingPlanLabel = $derived(pendingSwitch ? PLAN_NAMES[pendingSwitch.planName] : '');
  const freePlanAction = $derived(getUpgradePlanAction(FREE_PLAN_KEY, freePlanCard, billingInterval, orgContext));
  const downgradePath = $derived(
    getDowngradePath({
      currentPlanName,
      provider: $currentOrgPlan?.provider,
      customerId: $currentOrgPlan?.customerId,
      isAdmin: orgContext.isAdmin,
      isSecondaryOrganization: orgContext.isSecondaryOrganization
    })
  );

  function getAction(planName: CloudPlanName) {
    return getUpgradePlanAction(planName, CLOUD_PLANS[planName], billingInterval, orgContext);
  }

  function getCtaLabel(action: UpgradePlanAction, planName: CloudPlanName) {
    switch (action.kind) {
      case 'current':
        return $t('pricing.modal.cta.current');
      case 'contact':
        return $t('pricing.modal.cta.contact');
      case 'unavailable':
        return $t('pricing.modal.cta.unavailable');
      case 'admin_only':
        return $t('pricing.modal.cta.admin_only');
      case 'change':
      case 'downgrade':
        return $t('pricing.modal.cta.switch', { plan: PLAN_NAMES[planName] });
      case 'checkout':
        return $t('pricing.modal.cta.upgrade');
    }
  }

  function getFreeCtaLabel() {
    if (freePlanAction.kind === 'current') return $t('pricing.modal.cta.current');
    if (downgradePath !== 'none') return $t('pricing.modal.downgrade.cta_free');

    return $t('pricing.modal.cta.free');
  }

  function isActionDisabled(action: UpgradePlanAction) {
    return action.kind === 'current' || action.kind === 'unavailable' || action.kind === 'admin_only';
  }

  function getReturnPath() {
    return `${window.location.pathname}${window.location.search}`;
  }

  function startCheckout(productId: string) {
    const checkoutURL = new URL('/api/polar/subscribe', window.location.origin);

    checkoutURL.searchParams.set('products', productId);
    checkoutURL.searchParams.set('orgId', $currentOrg.id);
    checkoutURL.searchParams.set('returnTo', getReturnPath());

    requestAnimationFrame(() => {
      window.location.href = checkoutURL.toString();
    });
  }

  async function changeSubscription(productId: string, planName: string) {
    const response = await fetch('/api/polar/change-plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orgId: $currentOrg.id, productId })
    });

    if (!response.ok) {
      throw new Error(`Plan change failed with status ${response.status}`);
    }

    const confirmationURL = new URL(getReturnPath(), window.location.origin);

    confirmationURL.searchParams.set(UPGRADE_PARAM, 'true');
    confirmationURL.searchParams.set(UPGRADE_CONFIRMATION_PARAM, 'true');
    confirmationURL.searchParams.set(UPGRADE_PLAN_PARAM, planName);
    window.location.href = confirmationURL.toString();
  }

  async function runPlanAction(planName: CloudPlanName, action: UpgradePlanAction) {
    if (action.kind !== 'checkout' && action.kind !== 'change') return;

    capturePosthogEvent(
      'upgrade_checkout_started',
      {
        plan: planName,
        billing_period: billingInterval,
        checkout_type: action.kind === 'change' ? 'polar_change' : 'polar'
      },
      { send_instantly: true, transport: 'sendBeacon' }
    );

    isLoadingPlan = planName;

    try {
      runUpgradeCheckoutHandoffs();

      if (action.kind === 'change') {
        await changeSubscription(action.productId, planName);

        return;
      }

      startCheckout(action.productId);
    } catch (error) {
      isLoadingPlan = null;
      console.error('Error subscribing', error);

      snackbar.error('snackbar.upgrade.failed');
    }
  }

  function handleClick(_plan: unknown, planName: string) {
    if (!$profile.id || !$profile.email || !$currentOrg.memberId) return;

    if (planName === FREE_PLAN_KEY) {
      if (downgradePath !== 'none') pendingDowngrade = { confirmKind: downgradePath, planName: FREE_PLAN_KEY };

      return;
    }

    const cloudPlanName = planName as CloudPlanName;
    const action = getAction(cloudPlanName);

    if (action.kind === 'contact') {
      capturePosthogEvent('upgrade_checkout_started', {
        plan: planName,
        billing_period: billingInterval,
        checkout_type: 'contact_sales'
      });
      window.open(action.link, '_blank');

      return;
    }

    if (action.kind === 'downgrade') {
      if (downgradePath !== 'none') pendingDowngrade = { confirmKind: downgradePath, planName: cloudPlanName };

      return;
    }

    proceedWithPlanAction(cloudPlanName, action);
  }

  function proceedWithPlanAction(planName: CloudPlanName, action: UpgradePlanAction) {
    if (needsEarlyAdopterSwitchConfirmation(action, currentPlanName)) {
      pendingSwitch = { planName, action };

      return;
    }

    void runPlanAction(planName, action);
  }

  function confirmDowngrade() {
    if (!pendingDowngrade) return;

    const downgrade = pendingDowngrade;

    pendingDowngrade = null;

    if (downgrade.confirmKind === 'portal') {
      window.open(buildPolarPortalUrl($currentOrg.id, window.location.origin), '_blank');
    }
  }

  function cancelDowngrade() {
    pendingDowngrade = null;
  }

  function confirmSwitch() {
    if (!pendingSwitch) return;

    const { planName, action } = pendingSwitch;

    pendingSwitch = null;
    void runPlanAction(planName, action);
  }

  function cancelSwitch() {
    pendingSwitch = null;
  }

  function handleSwitchOpenChange(isOpen: boolean) {
    if (!isOpen) cancelSwitch();
  }
</script>

<div class="flex flex-col items-center">
  <div class="mb-4 w-full max-w-sm px-2 sm:mb-6 sm:max-w-none sm:px-4">
    <PricingToggle
      bind:isYearly={isYearlyPlan}
      monthlyLabel={$t('pricing.modal.monthly')}
      yearlyLabel={$t('pricing.modal.annually')}
      saveLabel={$t('pricing.modal.save')}
    />
  </div>
  {#if isEarlyAdopterPlan}
    <p
      class="mb-4 w-full max-w-2xl rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center text-sm sm:mb-6"
    >
      {$t('pricing.modal.early_adopter_switch.card_warning')}
    </p>
  {/if}
  {#if $isSecondaryOrganization}
    <p class="ui:text-muted-foreground mb-4 text-center text-sm sm:mb-6">
      {$t('account.organizations.secondary_billing_notice', { primaryName })}
    </p>
  {/if}
  <div class="plan-grid-wrap w-full">
    <div
      class="plan-grid"
      style={`--plan-cols: ${Math.min(planNames.length + (showFree ? 1 : 0), 4)}`}
      data-testid="plan-cards"
    >
      {#if showFree}
        <PricingCard
          plan={freePlanCard}
          planName={FREE_PLAN_KEY}
          {isYearlyPlan}
          {handleClick}
          ctaLabel={getFreeCtaLabel()}
          priceLabel={$t('pricing.modal.cta.free')}
          isDisabled={downgradePath === 'none'}
          className="w-full max-w-none!"
          perOrgLabel={$t('pricing.modal.per_org')}
          {priceSuffix}
        />
      {/if}
      {#each planNames as planName (planName)}
        {@const plan = CLOUD_PLANS[planName]}
        {@const action = getAction(planName)}
        <PricingCard
          {plan}
          {planName}
          isPopular={planName === PLAN.GROWTH}
          {isYearlyPlan}
          {isLoadingPlan}
          {handleClick}
          ctaLabel={getCtaLabel(action, planName)}
          isDisabled={isActionDisabled(action)}
          className="w-full max-w-none!"
          popularLabel={$t('pricing.modal.popular')}
          perOrgLabel={$t('pricing.modal.per_org')}
          {priceSuffix}
          priceNote={yearlyMonthlyNote(planName)}
        />
      {/each}
    </div>
  </div>
</div>

<Dialog.Root open={pendingSwitch !== null} onOpenChange={handleSwitchOpenChange}>
  <Dialog.Content overlayClass="ui:z-dialog-elevated!" class="ui:z-dialog-elevated! max-w-[min(600px,96vw)]!">
    <Dialog.Header>
      <Dialog.Title>{$t('pricing.modal.early_adopter_switch.title')}</Dialog.Title>
    </Dialog.Header>
    {#if pendingSwitch}
      <div class="flex flex-col gap-3">
        <p class="text-sm">{$t('pricing.modal.early_adopter_switch.body', { plan: pendingPlanLabel })}</p>
        <p class="ui:text-muted-foreground text-sm">
          {pendingSwitch.action.kind === 'change'
            ? $t('pricing.modal.early_adopter_switch.billing_change', { plan: pendingPlanLabel })
            : $t('pricing.modal.early_adopter_switch.billing_checkout')}
        </p>
      </div>
    {/if}
    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={cancelSwitch}>
        {$t('pricing.modal.early_adopter_switch.cancel')}
      </Button>
      <Button size="sm" onclick={confirmSwitch}>
        {$t('pricing.modal.early_adopter_switch.confirm', { plan: pendingPlanLabel })}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

{#if pendingDowngrade}
  <PlanDowngradeDialog
    open
    {currentPlanName}
    targetPlanName={pendingDowngrade.planName}
    confirmKind={pendingDowngrade.confirmKind}
    isPlanBilledByPolar={$currentOrgPlan?.provider === 'polar'}
    onConfirm={confirmDowngrade}
    onCancel={cancelDowngrade}
  />
{/if}

<style>
  .plan-grid-wrap {
    container-type: inline-size;
  }

  .plan-grid {
    display: grid;
    gap: 1.5rem;
    grid-template-columns: minmax(0, 1fr);
  }

  @media (min-width: 640px) {
    .plan-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (min-width: 1000px) {
    .plan-grid {
      grid-template-columns: repeat(var(--plan-cols, 4), minmax(0, 1fr));
    }
  }
</style>
