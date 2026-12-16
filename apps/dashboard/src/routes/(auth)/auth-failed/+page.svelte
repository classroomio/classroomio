<script lang="ts">
  import { page } from '$app/state';
  import { AuthUI, BrandLogo } from '$features/ui';
  import { Button } from '@cio/ui/base/button';
  import * as Card from '@cio/ui/base/card';
  import { currentOrg } from '$lib/utils/store/org';

  const org = $derived($currentOrg.id ? $currentOrg : (page.data.org ?? $currentOrg));
  const errorCode = $derived(new URLSearchParams(page.url.search).get('error'));

  function goHome() {
    window.location.href = '/';
  }
</script>

<svelte:head>
  <title>Reset Password - {org.name || 'ClassroomIO'}</title>
</svelte:head>

<AuthUI isLogin={false} showOnlyContent={true}>
  <div class="flex flex-col items-center gap-4">
    <BrandLogo src={org.avatarUrl} alt={org.name ? org.name : 'ClassroomIO'} />

    <p class="text-xl font-semibold">Something went wrong</p>

    {#if errorCode}
      <Card.Description class="border px-2 py-1">
        CODE: {errorCode}
      </Card.Description>
    {/if}

    <Card.Description class="text-center">
      We encountered an unexpected error. Please try again or return to the home page. If you're a developer, you can
      find more information about the error here.
    </Card.Description>

    <Button onclick={goHome} class="">Go Home</Button>
  </div>
</AuthUI>
