<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import { logout } from '$lib/utils/functions/logout';
  import { t } from '$lib/utils/functions/translations';

  let hasFailed = $state(false);

  async function attemptLogout() {
    hasFailed = false;
    const isLoggedOut = await logout();
    hasFailed = !isLoggedOut;
  }

  onMount(() => {
    void attemptLogout();
  });
</script>

<div class="flex min-h-screen w-full flex-col items-center justify-center gap-4 px-4 text-center">
  {#if hasFailed}
    <p>{$t('logout.error')}</p>
    <Button testId="logout-retry" onclick={attemptLogout}>{$t('logout.retry')}</Button>
  {:else}
    <p>{$t('logout.loading')}</p>
  {/if}
</div>
