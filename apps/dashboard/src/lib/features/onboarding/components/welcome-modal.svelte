<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import SquareArrowOutUpRightIcon from '@lucide/svelte/icons/square-arrow-out-up-right';
  import XIcon from '@lucide/svelte/icons/x';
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
  const ACADEMY_URL = 'https://academy.classroomio.com';

  let isClaimCelebrationDismissed = $state(false);
  let isWelcomeDismissed = $state(false);
  const open = $derived(
    !isClaimPending && !isClaimCelebrationDismissed && (isPlanClaimed || (isWelcomeRequested && !isWelcomeDismissed))
  );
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
    removeWelcomeParam();
  }

  function dismissWelcome() {
    isWelcomeDismissed = true;
    removeWelcomeParam();
  }

  function removeWelcomeParam() {
    const url = new URL(page.url);
    if (!url.searchParams.has('welcomePopup')) return;

    url.searchParams.delete('welcomePopup');
    goto(resolve(`${url.pathname}${url.search}${url.hash}`, {}), {
      replaceState: true,
      keepFocus: true,
      noScroll: true
    });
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
    if (isOpen) return;

    if (isPlanClaimed) dismissClaimCelebration();
    else dismissWelcome();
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
    <Dialog.Content
      showCloseButton={false}
      class="flex! max-h-[96dvh] w-[min(520px,96vw)]! max-w-[520px]! min-w-0! flex-col gap-0! overflow-hidden overflow-y-auto rounded-2xl! border-0! bg-white! p-0! text-[#17140F] sm:min-h-[600px]"
      data-testid="welcome-modal"
    >
      <div class="relative h-[200px] w-full shrink-0 sm:h-[250px]">
        <img
          src="/images/welcome-team-hq.webp"
          alt={$t('welcome_modal.photo_alt')}
          class="block size-full object-cover object-[center_40%]"
        />
        <Button
          variant="ghost"
          size="icon"
          class="absolute top-3.5 right-3.5 size-9 rounded-[10px] bg-white text-[#17140F] hover:bg-[#F4F4F5] hover:text-[#17140F]"
          aria-label={$t('welcome_modal.close')}
          onclick={dismissWelcome}
        >
          <XIcon class="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div class="flex grow flex-col gap-3 px-6 pt-7 pb-8 sm:px-8">
        <p class="font-mono text-xs font-medium text-[#0233BD] uppercase">{$t('welcome_modal.label')}</p>
        <Dialog.Title class="text-[28px] leading-[1.15] font-bold tracking-[-0.03em] text-[#17140F]">
          {$t('welcome_modal.title')}
        </Dialog.Title>
        <Dialog.Description class="text-[15px] leading-[1.55] text-[#3F3F46]">
          {$t('welcome_modal.body')}
        </Dialog.Description>
        <div class="mt-auto flex flex-wrap items-center gap-5 pt-3">
          <Button size="lg" onclick={closeModal}>{$t('welcome_modal.create_course')}</Button>
          <a
            href={ACADEMY_URL}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 text-sm font-medium text-[#17140F] no-underline transition-colors hover:text-[#0233BD] hover:no-underline"
          >
            {$t('welcome_modal.crash_course_link')}
            <SquareArrowOutUpRightIcon class="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </Dialog.Content>
  {/if}
</Dialog.Root>
