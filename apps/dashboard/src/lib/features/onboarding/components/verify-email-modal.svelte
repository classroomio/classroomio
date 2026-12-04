<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { authClient } from '$lib/utils/services/auth/client';
  import { logout } from '$lib/utils/functions/logout';
  import { classroomio } from '$lib/utils/services/api';
  import { globalStore } from '$lib/utils/store/app';
  import { page } from '$app/state';
  import { onMount, onDestroy } from 'svelte';
  import { browser } from '$app/environment';
  import { setupDOMProtection, updateBodyClass } from '../utils/dom-protection';
  import { VerificationEmailSender } from '../utils/verification-email.svelte';
  import { LogOut } from '@lucide/svelte';

  let autoTriggered = $state(false);

  const session = authClient.useSession();
  const sessionUser = $derived($session.data?.user ?? null);
  const isEmailVerified = $derived(Boolean($profile.isEmailVerified || sessionUser?.emailVerified));
  const open = $derived(Boolean(!isEmailVerified && !!$profile.id && !!$currentOrg.id));

  let domProtectionCleanup: ReturnType<typeof setupDOMProtection> | undefined;

  async function syncProfileFromAccount() {
    const response = await classroomio.account.$get();
    if (!response.ok) {
      return;
    }

    const data = await response.json();
    if (data.success && data.profile) {
      profile.set(data.profile);
    }
  }

  const sender = new VerificationEmailSender({
    getEmail: () => $profile.email,
    getCallbackURL: () => {
      const callbackURL = new URL(page.url.href);
      callbackURL.searchParams.set('trigger', 'app');

      // Avoid showing welcome popup in lms
      if (!$globalStore.isOrgSite) {
        callbackURL.searchParams.set('welcomePopup', 'true');
      }

      return callbackURL.toString();
    },
    onAlreadyVerified: syncProfileFromAccount
  });

  const switchAccount = async () => {
    await logout();
  };

  onMount(() => {
    if (browser && $profile.id) {
      domProtectionCleanup = setupDOMProtection(() => isEmailVerified);
    }
  });

  onDestroy(() => {
    sender.destroy();
    if (domProtectionCleanup) {
      domProtectionCleanup.cleanup();
    }
  });

  $effect(() => {
    if (browser) updateBodyClass(isEmailVerified);

    if (browser && !isEmailVerified && $profile.id) {
      console.warn(
        '%c🔒 SECURITY WARNING: Email verification required',
        'color: red; font-weight: bold; font-size: 16px;',
        '\nAll user interactions are disabled until email verification is completed.',
        '\nAttempting to bypass this protection is monitored and logged.'
      );
    }
  });

  $effect(() => {
    if (!browser || !$profile.id || $profile.isEmailVerified || !sessionUser?.emailVerified) {
      return;
    }

    void syncProfileFromAccount();
  });

  $effect(() => {
    if (!open || sender.isSent || sender.loading || autoTriggered) return;

    // Only send verification code on load once
    autoTriggered = true;
    sender.send();
  });
</script>

<Dialog.Root {open}>
  <Dialog.Content
    data-verification-modal
    class="w-4/5 max-w-[440px] gap-0 overflow-hidden p-0"
    showCloseButton={false}
    interactOutsideBehavior="ignore"
  >
    <div class="flex flex-col items-center px-8 pt-12 pb-10 text-center">
      <!-- <svg
        class="mb-8 h-8 w-8 text-gray-400 dark:text-gray-500"
        viewBox="0 0 24 24"
        fill="none"
        stroke="black"
        stroke-width="1.25"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 6-10 7L2 6" />
      </svg> -->

      <img src="/verify-email.svg" alt="email verification" />

      <h2 class="mb-3 text-lg font-bold text-gray-900 dark:text-gray-50">
        {$t('verify_email_modal.heading')}
      </h2>

      <p class="max-w-[85%] text-sm text-gray-700 dark:text-gray-300">
        {$t('verify_email_modal.confirm_link_prefix')}
        <span class="font-bold text-gray-900 dark:text-gray-50">{$profile.email}</span>
        {$t('verify_email_modal.confirm_link_suffix')}
      </p>

      <div class="mt-10 flex flex-col items-center gap-3">
        {#if sender.isSent}
          <p class="text-sm text-gray-700 dark:text-gray-300">
            {$t('verify_email_modal.resend_in')}
            <span class="font-bold text-gray-900 dark:text-gray-50">{sender.formattedCountdown}</span>
          </p>
        {:else}
          <Button disabled={sender.loading} onclick={() => sender.send()}>
            {#if sender.loading}
              {$t('verify_email_modal.loading')}
            {:else}
              {$t('verify_email_modal.resend')}
            {/if}
          </Button>
        {/if}
      </div>
    </div>

    <div
      class="flex flex-col items-center gap-2 border-t border-gray-200 px-8 py-5 text-center text-sm text-gray-700 sm:flex-row sm:justify-center dark:border-gray-800 dark:text-gray-300"
    >
      <p>
        {$t('verify_email_modal.wrong_address')}
      </p>
      <Button
        variant="link"
        class="inline-flex items-center gap-1 font-bold text-gray-900 sm:ml-1 dark:text-gray-50"
        onclick={switchAccount}
      >
        <LogOut class="custom h-4 w-4" />
        {$t('verify_email_modal.switch_account')}
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
