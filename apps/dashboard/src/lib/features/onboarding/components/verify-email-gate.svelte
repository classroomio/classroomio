<script lang="ts">
  import { onMount } from 'svelte';
  import { LogOut } from '@lucide/svelte';
  import { Button } from '@cio/ui/base/button';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { t } from '$lib/utils/functions/translations';
  import { logout } from '$lib/utils/functions/logout';
  import { authClient } from '$lib/utils/services/auth/client';
  import { ROUTE } from '$lib/utils/constants/routes';
  import { onboardingFlowApi } from '../api/onboarding-flow.svelte';
  import { VerificationEmailSender } from '../utils/verification-email.svelte';
  import SplitShell from './split-shell.svelte';

  const CHECK_INTERVAL_MS = 4000;

  interface Props {
    email: string;
    onVerified: () => void;
  }

  let { email, onVerified }: Props = $props();

  let isChecking = false;

  const sender = new VerificationEmailSender({
    getEmail: () => email,
    getCallbackURL: () => {
      const callbackURL = new URL(resolve(ROUTE.ONBOARDING, {}), page.url.origin);
      callbackURL.searchParams.set('trigger', 'app');

      return callbackURL.toString();
    },
    onAlreadyVerified: () => checkVerified()
  });

  async function checkVerified() {
    if (isChecking) return;

    isChecking = true;

    try {
      const state = await onboardingFlowApi.load();
      if (!state?.isEmailVerified) return;

      await authClient.getSession({ query: { disableCookieCache: true } });
      onVerified();
    } finally {
      isChecking = false;
    }
  }

  function checkWhenVisible() {
    if (document.visibilityState === 'visible') void checkVerified();
  }

  onMount(() => {
    void sender.send();

    const interval = setInterval(checkVerified, CHECK_INTERVAL_MS);
    window.addEventListener('focus', checkWhenVisible);
    document.addEventListener('visibilitychange', checkWhenVisible);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkWhenVisible);
      document.removeEventListener('visibilitychange', checkWhenVisible);
      sender.destroy();
    };
  });
</script>

<SplitShell>
  <div class="flex flex-col items-start gap-6">
    <img src="/verify-email.svg" alt={$t('onboarding.v2.verify_email.image_alt')} class="h-28 w-auto" />

    <div class="flex flex-col gap-3">
      <h1 class="text-[26px] leading-normal font-[650] tracking-[-0.03em]">
        {$t('onboarding.v2.verify_email.heading')}
      </h1>
      <p class="ui:text-muted-foreground text-sm">
        {$t('onboarding.v2.verify_email.body', { email })}
      </p>
    </div>

    {#if sender.isSent}
      <p class="ui:text-muted-foreground text-sm">
        {$t('onboarding.v2.verify_email.resend_in')}
        <span class="ui:text-foreground font-bold">{sender.formattedCountdown}</span>
      </p>
    {:else}
      <Button loading={sender.loading} disabled={sender.loading} onclick={() => sender.send()}>
        {$t('onboarding.v2.verify_email.send')}
      </Button>
    {/if}

    <div class="ui:text-muted-foreground flex flex-wrap items-center text-sm">
      <p>{$t('onboarding.v2.verify_email.wrong_address')}</p>
      <Button variant="link" class="inline-flex items-center gap-1 font-bold" onclick={() => logout()}>
        <LogOut class="h-4 w-4" />
        {$t('onboarding.v2.verify_email.switch_account')}
      </Button>
    </div>
  </div>
</SplitShell>
