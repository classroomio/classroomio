<script lang="ts">
  import { browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import { Empty } from '@cio/ui/custom/empty';
  import { ErrorCodes } from '@cio/utils/constants';
  import { t } from '$lib/utils/functions/translations';
  import UpgradeModal from '$features/ui/upgrade-modal.svelte';
  import OnboardingSkeleton from '$features/onboarding/components/onboarding-skeleton.svelte';
  import VerifyEmailGate from '$features/onboarding/components/verify-email-gate.svelte';
  import { onboardingFlowApi } from '$features/onboarding/api/onboarding-flow.svelte';
  import { getScreenForPath, isScreenAheadOfSession } from '$features/onboarding/utils/screen';
  import { hasErrorCode } from '$lib/utils/services/api';
  import { ORG_CHOOSER_PATH } from '$features/app/utils/post-auth-destination';
  import { capturePosthogEvent } from '$lib/utils/services/posthog';
  import { ROUTE } from '$lib/utils/constants/routes';

  let { children } = $props();

  let isBootstrapped = $state(false);
  let isReady = $state(false);
  let isRetrying = $state(false);
  let isAdmissionFailed = $state(false);
  let lastViewedStep = '';

  const isRootScreen = $derived(page.url.pathname.replace(/\/$/, '') === ROUTE.ONBOARDING);
  const isStepReady = $derived.by(() => {
    const state = onboardingFlowApi.state;

    return isReady && !isAdmissionFailed && Boolean(state && (state.hasSession || state.screen === 'complete'));
  });

  async function enterFlow() {
    onboardingFlowApi.state = null;
    onboardingFlowApi.isEmailVerificationRequired = false;
    isAdmissionFailed = false;
    const loaded = await onboardingFlowApi.load();
    if (!loaded) {
      if (onboardingFlowApi.lastError?.status === 401) {
        await goto(resolve('/login', {}), { replaceState: true });
      }

      if (
        onboardingFlowApi.lastError &&
        hasErrorCode(onboardingFlowApi.lastError, ErrorCodes.ORG_TEAM_NOT_AUTHORIZED)
      ) {
        await goto(resolve(ORG_CHOOSER_PATH, {}), { replaceState: true });
      }

      return;
    }

    if (onboardingFlowApi.isEmailVerificationRequired) return;

    if (!loaded.hasSession && loaded.screen !== 'complete') {
      const started = await onboardingFlowApi.start(false);
      if (!started) {
        isAdmissionFailed = true;

        return;
      }
    }

    const state = onboardingFlowApi.state ?? loaded;
    if (isRootScreen) {
      await onboardingFlowApi.goToScreen();
      if (onboardingFlowApi.lastError) onboardingFlowApi.state = null;

      return;
    }

    const pathScreen = getScreenForPath(page.url.pathname);
    const isFlowDone = state.screen === 'complete';
    if (pathScreen && (isFlowDone || isScreenAheadOfSession(pathScreen, state.screen))) {
      await onboardingFlowApi.goToScreen();
      isAdmissionFailed = Boolean(onboardingFlowApi.lastError);
    }
  }

  $effect(() => {
    if (!isStepReady) return;

    const step = getScreenForPath(page.url.pathname);
    if (!step || step === lastViewedStep) return;

    lastViewedStep = step;
    const phase = untrack(() => onboardingFlowApi.state?.phase ?? null);
    capturePosthogEvent('onboarding_step_viewed', { step, phase });
  });

  async function retryLoad() {
    isRetrying = true;
    isReady = false;

    try {
      await enterFlow();
    } finally {
      isReady = true;
      isRetrying = false;
    }
  }

  $effect(() => {
    if (!browser || isBootstrapped) return;

    isBootstrapped = true;
    void enterFlow().finally(() => {
      isReady = true;
    });
  });
</script>

{#if isReady && onboardingFlowApi.isEmailVerificationRequired}
  <VerifyEmailGate email={onboardingFlowApi.state?.email ?? ''} onVerified={retryLoad} />
{:else if isStepReady}
  {@render children()}
{:else if isReady && onboardingFlowApi.lastError}
  <div class="flex min-h-screen items-center justify-center px-4">
    <Empty title={$t('onboarding.v2.load_error.title')} description={$t('onboarding.v2.load_error.body')}>
      <Button onclick={retryLoad} loading={isRetrying}>{$t('onboarding.v2.load_error.retry')}</Button>
    </Empty>
  </div>
{:else}
  <OnboardingSkeleton />
{/if}
<UpgradeModal />
