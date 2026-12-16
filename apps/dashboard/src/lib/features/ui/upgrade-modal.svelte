<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { page } from '$app/state';
  import { Progress } from '@cio/ui/base/progress';
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';

  import { PLAN, PLAN_NAMES } from '@cio/utils/plans';
  import { t } from '$lib/utils/functions/translations';
  import { toggleConfetti } from './confetti/store';
  import { currentOrg, currentOrgPlan } from '$lib/utils/store/org';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import {
    UPGRADE_PARAM,
    clearUpgradeSearchParams,
    closeUpgradeModal,
    isUpgradeModalOpen,
    openUpgradeModal,
    readUpgradeEntry
  } from '$lib/utils/store/upgrade-modal';
  import PlanCards from './plan-cards.svelte';
  import Confetti from './confetti/confetti.svelte';
  import UpgradeCompleteContent from './upgrade-complete-content.svelte';
  import { appInitApi } from '$features/app/init.svelte';
  import { getUpgradeConfirmationPollDelay } from './utils/upgrade-plan-utils';

  const PURCHASABLE_PLAN_NAMES: string[] = [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE];

  let upgraded = $state(false);
  let isConfirming = $state(false);
  let requestedPlan = $state<string | null>(null);
  let handledUpgradeParamFor: string | null = null;
  let wasModalOpen = false;
  let openedFromLink = false;

  const currentPlanName = $derived($currentOrgPlan?.planName ?? null);
  const completedPlanLabel = $derived(PLAN_NAMES[currentPlanName ?? ''] ?? '');
  const orgDashboardPath = $derived(resolve('/org/[slug]', { slug: $currentOrg.siteName ?? '' }));
  const billingPlansPath = $derived(
    `${resolve('/org/[slug]/settings/billing', { slug: $currentOrg.siteName ?? '' })}#plans`
  );

  let isMounted = $state(false);

  onMount(() => {
    isMounted = true;
  });

  // Billing emails and the post-checkout return URL open the modal with `?upgrade=true`.
  // The params are consumed once here so that closing the modal never has to navigate, and only after mount:
  // rewriting the URL during the first render runs before the router exists.
  $effect(() => {
    if (!isMounted) return;

    const currentHref = page.url.href;
    if (page.url.searchParams.get(UPGRADE_PARAM) !== 'true') return;
    if (handledUpgradeParamFor === currentHref) return;

    untrack(() => {
      handledUpgradeParamFor = currentHref;
      const entry = readUpgradeEntry(page.url.searchParams);
      isConfirming = entry.isConfirming;
      requestedPlan = entry.requestedPlan;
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
    if (!isConfirming || !$isUpgradeModalOpen || upgraded) return;

    let pollsDone = 0;
    let isPollingStopped = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    const scheduleNextPoll = () => {
      pollTimer = setTimeout(async () => {
        pollsDone += 1;

        try {
          await appInitApi.refreshAccountDataInBackground();
        } finally {
          if (!isPollingStopped) scheduleNextPoll();
        }
      }, getUpgradeConfirmationPollDelay(pollsDone));
    };

    scheduleNextPoll();

    return () => {
      isPollingStopped = true;
      clearTimeout(pollTimer);
    };
  });

  $effect(() => {
    handleUpgradeSuccess(
      Boolean(
        $currentOrg.id &&
          isConfirming &&
          $isUpgradeModalOpen &&
          PURCHASABLE_PLAN_NAMES.includes(currentPlanName ?? '') &&
          (requestedPlan === null || requestedPlan === currentPlanName)
      )
    );
  });
</script>

{#if upgraded}
  <Confetti />
{/if}

<Dialog.Root open={$isUpgradeModalOpen} onOpenChange={handleOpenChange}>
  {#if upgraded}
    <UpgradeCompleteContent
      planLabel={completedPlanLabel}
      startHref={orgDashboardPath}
      plansHref={billingPlansPath}
      onClose={handleClose}
    />
  {:else}
    <Dialog.Content
      overlayClass="ui:z-dialog-elevated!"
      class="ui:z-dialog-elevated! top-[4dvh]! max-h-[92dvh] w-[96vw] translate-y-0! overflow-y-auto p-4 sm:top-[50%]! sm:max-h-[92dvh] sm:translate-y-[-50%]! sm:p-6 {isConfirming
        ? 'max-w-[min(600px,96vw)]!'
        : 'max-w-6xl!'}"
    >
      <Dialog.Header>
        <Dialog.Title>{$t('pricing.modal.heading')}</Dialog.Title>
      </Dialog.Header>
      {#if isConfirming}
        <div class="items-center">
          <div class="flex w-full flex-col items-center justify-center py-8">
            <Progress />
          </div>
        </div>
      {:else}
        <PlanCards />
      {/if}
    </Dialog.Content>
  {/if}
</Dialog.Root>
