<script lang="ts">
  import { untrack } from 'svelte';
  import { page } from '$app/state';
  import { Progress } from '@cio/ui/base/progress';
  import RocketIcon from '@lucide/svelte/icons/rocket';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { PricingCard } from '@cio/ui/custom/pricing-card';
  import { PricingToggle } from '@cio/ui/custom/pricing-toggle';

  import { CLOUD_PLANS, PLAN, PLAN_NAMES, type BillingInterval } from '@cio/utils/plans';
  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { toggleConfetti } from './confetti/store';
  import { currentOrg, currentOrgPlan, isOrgAdmin, isSecondaryWorkspace } from '$lib/utils/store/org';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import {
    UPGRADE_CONFIRMATION_PARAM,
    UPGRADE_PARAM,
    clearUpgradeSearchParams,
    closeUpgradeModal,
    isUpgradeModalOpen,
    openUpgradeModal,
    runUpgradeCheckoutHandoffs
  } from '$lib/utils/store/upgrade-modal';
  import {
    getUpgradePlanAction,
    needsEarlyAdopterSwitchConfirmation,
    type UpgradePlanAction
  } from './utils/upgrade-plan-utils';
  import Confetti from './confetti/confetti.svelte';

  type CloudPlanName = keyof typeof CLOUD_PLANS;

  type PendingSwitch = { planName: CloudPlanName; action: UpgradePlanAction };

  const planNames = Object.keys(CLOUD_PLANS) as CloudPlanName[];
  const PURCHASABLE_PLAN_NAMES: string[] = [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE];

  let isLoadingPlan: string | null = $state(null);
  let upgraded = $state(false);
  let isYearlyPlan = $state(false);
  let isConfirming = $state(false);
  let pendingSwitch = $state<PendingSwitch | null>(null);
  let handledUpgradeParamFor: string | null = null;
  let wasModalOpen = false;
  let openedFromLink = false;

  const billingInterval: BillingInterval = $derived(isYearlyPlan ? 'yearly' : 'monthly');
  const currentPlanName = $derived($currentOrgPlan?.planName ?? null);
  const orgContext = $derived({
    currentPlanName,
    hasPolarSubscription: $currentOrgPlan?.provider === 'polar' && Boolean($currentOrgPlan?.subscriptionId),
    isAdmin: $isOrgAdmin === true,
    isSecondaryWorkspace: $isSecondaryWorkspace
  });
  const pendingPlanLabel = $derived(pendingSwitch ? PLAN_NAMES[pendingSwitch.planName] : '');

  // Billing emails and the post-checkout return URL open the modal with `?upgrade=true`.
  // The params are consumed once here so that closing the modal never has to navigate.
  $effect(() => {
    const currentHref = page.url.href;
    if (page.url.searchParams.get(UPGRADE_PARAM) !== 'true') return;
    if (handledUpgradeParamFor === currentHref) return;

    untrack(() => {
      handledUpgradeParamFor = currentHref;
      isConfirming = page.url.searchParams.get(UPGRADE_CONFIRMATION_PARAM) === 'true';
      openedFromLink = true;
      clearUpgradeSearchParams();
      openUpgradeModal();
    });
  });

  $effect(() => {
    const isOpen = $isUpgradeModalOpen;

    untrack(() => {
      if (isOpen && !wasModalOpen && !isConfirming) {
        capturePosthogEvent('upgrade_modal_opened', {
          page: page.route.id,
          opened_from: openedFromLink ? 'link' : 'app'
        });
      }

      if (!isOpen) openedFromLink = false;
      wasModalOpen = isOpen;
    });
  });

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
        return $t('pricing.modal.cta.switch', { plan: PLAN_NAMES[planName] });
      case 'checkout':
        return $t('pricing.modal.cta.upgrade');
    }
  }

  function isActionDisabled(action: UpgradePlanAction) {
    return action.kind === 'current' || action.kind === 'unavailable' || action.kind === 'admin_only';
  }

  function getReturnPath() {
    // Read the address bar rather than `page.url`: shallow routing leaves `page.url`
    // holding upgrade params that were already stripped from the URL.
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

  async function changeSubscription(productId: string) {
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
      // Checkout unloads the page, so editors holding unsaved work stash it first.
      runUpgradeCheckoutHandoffs();

      if (action.kind === 'change') {
        await changeSubscription(action.productId);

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

    if (needsEarlyAdopterSwitchConfirmation(action, currentPlanName)) {
      pendingSwitch = { planName: cloudPlanName, action };

      return;
    }

    void runPlanAction(cloudPlanName, action);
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

  function onUpgrade() {
    untrack(() => {
      upgraded = true;
    });
    toggleConfetti();

    setTimeout(() => {
      toggleConfetti();
    }, 1000);
  }

  function handleClose() {
    isConfirming = false;
    upgraded = false;
    isLoadingPlan = null;
    pendingSwitch = null;
    closeUpgradeModal();
  }

  function handleOpenChange(newOpen: boolean) {
    if (newOpen) return;

    handleClose();
  }

  function handleUpgradeSuccess(upgradeSuccessful: boolean) {
    if (upgradeSuccessful) {
      onUpgrade();
    }
  }

  $effect(() => {
    handleUpgradeSuccess(
      Boolean(
        $currentOrg.id && isConfirming && $isUpgradeModalOpen && PURCHASABLE_PLAN_NAMES.includes(currentPlanName ?? '')
      )
    );
  });
</script>

{#if upgraded}
  <Confetti />
{/if}

<Dialog.Root open={$isUpgradeModalOpen} onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="top-[4dvh]! max-h-[92dvh] w-[96vw] translate-y-0! overflow-y-auto p-4 sm:top-[50%]! sm:max-h-[92dvh] sm:translate-y-[-50%]! sm:p-6 {upgraded ||
    isConfirming ||
    pendingSwitch
      ? 'max-w-[min(600px,96vw)]!'
      : 'max-w-6xl!'}"
  >
    <Dialog.Header>
      <Dialog.Title>
        {pendingSwitch ? $t('pricing.modal.early_adopter_switch.title') : $t('pricing.modal.heading')}
      </Dialog.Title>
    </Dialog.Header>
    {#if upgraded}
      <div class="animate-icon flex w-full flex-col items-center justify-center gap-4 px-1">
        <RocketIcon class="rocket-launch my-3 size-6" color="var(--primary)" />
        <p class="text-center text-lg">{$t('pricing.modal.thanks')}</p>
        <p class="mb-4 text-center">
          {$t('pricing.modal.plan_active', { plan: PLAN_NAMES[currentPlanName ?? ''] ?? '' })}
        </p>
        <Button class="w-full sm:w-auto" variant="outline" onclick={handleClose}>
          {$t('pricing.modal.close')}
        </Button>
      </div>
    {:else if isConfirming}
      <div class="items-center">
        <div class="flex w-full flex-col items-center justify-center py-8">
          <Progress />
        </div>
      </div>
    {:else if pendingSwitch}
      <div class="flex flex-col gap-3">
        <p class="text-sm">{$t('pricing.modal.early_adopter_switch.body', { plan: pendingPlanLabel })}</p>
        <p class="ui:text-muted-foreground text-sm">
          {pendingSwitch.action.kind === 'change'
            ? $t('pricing.modal.early_adopter_switch.billing_change', { plan: pendingPlanLabel })
            : $t('pricing.modal.early_adopter_switch.billing_checkout')}
        </p>
      </div>
      <Dialog.Footer>
        <Button size="sm" variant="outline" onclick={cancelSwitch}>
          {$t('pricing.modal.early_adopter_switch.cancel')}
        </Button>
        <Button size="sm" onclick={confirmSwitch}>
          {$t('pricing.modal.early_adopter_switch.confirm', { plan: pendingPlanLabel })}
        </Button>
      </Dialog.Footer>
    {:else}
      <div class="flex flex-col items-center">
        <div class="mb-4 w-full max-w-sm px-2 sm:mb-6 sm:max-w-none sm:px-4">
          <PricingToggle
            bind:isYearly={isYearlyPlan}
            monthlyLabel={$t('pricing.modal.monthly')}
            yearlyLabel={$t('pricing.modal.annually')}
            saveLabel={$t('pricing.modal.save')}
          />
        </div>
        {#if $isSecondaryWorkspace}
          <p class="ui:text-muted-foreground mb-4 text-center text-sm sm:mb-6">
            {$t('account.workspaces.secondary_billing_notice', { primaryName: $currentOrg.name })}
          </p>
        {/if}
        <div class="grid w-full grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-4">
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
            />
          {/each}
        </div>
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
