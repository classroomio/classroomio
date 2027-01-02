<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { t } from '$lib/utils/functions/translations';

  let closed = $state(false);

  onMount(() => {
    const code = page.url.searchParams.get('code');
    const state = page.url.searchParams.get('state');
    if (window.opener) {
      window.opener.postMessage({ type: 'kb-source-oauth', code, state }, window.location.origin);
      window.close();
    }
    closed = !window.opener;
  });
</script>

<svelte:head>
  <title>{$t('kb.sources.oauth.title')} - ClassroomIO</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center p-6">
  <p class="ui:text-muted-foreground text-sm">
    {closed ? $t('kb.sources.oauth.no_opener') : $t('kb.sources.oauth.returning')}
  </p>
</div>
