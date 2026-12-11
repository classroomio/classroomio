<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    until: number;
  }

  const COUNTDOWN_INTERVAL_MS = 1000;

  let { until }: Props = $props();
  let now = $state(Date.now());

  const seconds = $derived(Math.max(1, Math.ceil((until - now) / 1000)));

  onMount(() => {
    const countdown = setInterval(() => {
      now = Date.now();
    }, COUNTDOWN_INTERVAL_MS);

    return () => clearInterval(countdown);
  });
</script>

{$t('common.rate_limited.description', { seconds: String(seconds) })}
