<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { page } from '$app/state';
  import { Progress } from '@cio/ui/base/progress';
  import XIcon from '@lucide/svelte/icons/x';
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';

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
    <Dialog.Content
      overlayClass="ui:z-dialog-elevated!"
      showCloseButton={false}
      class="ui:z-dialog-elevated! flex! max-h-[96dvh] w-[min(520px,96vw)]! max-w-[520px]! min-w-0! flex-col gap-0! overflow-hidden overflow-y-auto rounded-2xl! border-0! bg-[#0233BD]! p-0! text-white sm:min-h-[600px]"
      data-testid="upgrade-complete"
    >
      <div class="relative h-[200px] w-full shrink-0 sm:h-[260px]">
        <img
          src="/images/upgrade-team-devfest.webp"
          alt={$t('pricing.modal.complete.photo_alt')}
          class="block size-full object-cover object-[center_42%]"
        />
        <Button
          variant="ghost"
          size="icon"
          class="absolute top-3.5 right-3.5 size-9 rounded-[10px] bg-[#FDFBF7] text-[#17140F] hover:bg-[#F1EEE7] hover:text-[#17140F]"
          aria-label={$t('pricing.modal.close')}
          onclick={handleClose}
        >
          <XIcon class="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div class="flex grow flex-col gap-6 px-6 pt-7 pb-8 sm:px-9">
        <div class="flex flex-col gap-3">
          <p class="font-mono text-xs font-medium tracking-[0.12em] text-[#ADC3FF] uppercase">
            {$t('pricing.modal.complete.label')}
          </p>
          <Dialog.Title class="text-[30px] leading-[1.12] font-bold tracking-[-0.03em] text-white">
            {$t('pricing.modal.complete.title', { plan: completedPlanLabel })}
          </Dialog.Title>
          <Dialog.Description class="text-[15px] leading-[1.55] text-[#D6DEFF]">
            {$t('pricing.modal.complete.body')}
          </Dialog.Description>
        </div>
        <div class="mt-auto flex flex-wrap items-center gap-5">
          <Button
            size="lg"
            variant="secondary"
            class="bg-[#F4F4F5] text-[#17140F] hover:bg-[#E4E4E7]"
            href={orgDashboardPath}
            onclick={handleClose}
          >
            {$t('pricing.modal.complete.start')}
          </Button>
          <Button
            variant="link"
            class="h-auto p-0 text-sm font-medium text-white no-underline! transition-colors hover:text-[#ADC3FF]"
            href={billingPlansPath}
            onclick={handleClose}
          >
            {$t('pricing.modal.complete.see_included')}
          </Button>
        </div>
      </div>
    </Dialog.Content>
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
