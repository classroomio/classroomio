<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Confetti } from '$features/ui';
  import UpgradeCompleteContent from '$features/ui/upgrade-complete-content.svelte';
  import { setConfetti } from '$features/ui/confetti/store';
  import { earlyAdopterClaimApi } from '$features/early-adopter-claim/api/early-adopter-claim.svelte';
  import { PLAN, PLAN_NAMES } from '@cio/utils/plans';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';

  const isWelcomeRequested = $derived(
    page.url.searchParams.get('welcomePopup') === 'true' && !!$profile.isEmailVerified
  );
  const isPlanClaimed = $derived(earlyAdopterClaimApi.status === 'claimed');
  const isClaimPending = $derived(earlyAdopterClaimApi.status === 'pending');
  let isClaimCelebrationDismissed = $state(false);
  const open = $derived(!isClaimPending && !isClaimCelebrationDismissed && (isPlanClaimed || isWelcomeRequested));
  const createCoursePath = $derived(resolve(`${$currentOrgPath}/courses?create=true`, {}));
  const billingPlansPath = $derived(`${resolve(`${$currentOrgPath}/settings/billing`, {})}#plans`);

  $effect(() => {
    if (!isPlanClaimed) return;

    setConfetti(true);
    const hideConfetti = setTimeout(() => setConfetti(false), 1500);

    return () => clearTimeout(hideConfetti);
  });

  function dismissClaimCelebration() {
    isClaimCelebrationDismissed = true;
    earlyAdopterClaimApi.acknowledge();
  }

  function closeModal() {
    earlyAdopterClaimApi.acknowledge();

    if (page.url.searchParams.get('welcomePopup') === 'true') {
      goto(resolve(`${$currentOrgPath}/courses?create=true`, {}));
    }
  }
</script>

{#if isPlanClaimed}
  <Confetti />
{/if}

<Dialog.Root
  {open}
  onOpenChange={(isOpen) => {
    if (!isOpen) closeModal();
  }}
>
  {#if isPlanClaimed}
    <UpgradeCompleteContent
      planLabel={PLAN_NAMES[PLAN.EARLY_ADOPTER]}
      startHref={createCoursePath}
      plansHref={billingPlansPath}
      onClose={dismissClaimCelebration}
    />
  {:else}
    <Dialog.Content class="w-[700px]! max-w-none!">
      <Dialog.Header>
        <Dialog.Title>Welcome</Dialog.Title>
      </Dialog.Header>
      <p class="text-md text-black dark:text-white">
        {$t('welcome_modal.we_at')}
        <a href="https://app.classroomio.com/" class="ui:text-primary no-underline hover:no-underline">ClassroomIO</a>
        {$t('welcome_modal.small_team')}
        <span class="ui:text-primary">{$t('welcome_modal.thank_you')};</span>
        {$t('welcome_modal.deeply_appreciate')}
      </p>
      <img src="/images/welcome-img.svg" alt="A welcome banner" class="my-6 w-full" />
    </Dialog.Content>
  {/if}
</Dialog.Root>
