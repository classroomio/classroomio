<script lang="ts">
  import { onMount } from 'svelte';
  import { toast } from '@cio/ui/base/sonner';
  import { t } from '$lib/utils/functions/translations';
  import { rateLimitedUntil } from '$lib/utils/services/api/rate-limit';
  import RateLimitCountdown from './rate-limit-countdown.svelte';

  const RATE_LIMIT_TOAST_ID_PREFIX = 'api-rate-limited';

  /**
   * Each hold gets its own toast, because svelte-sonner 1.0.x closes an infinite-duration toast when it is updated.
   * The countdown component ticks inside the toast instead.
   */
  onMount(() => {
    let shownToastId: string | null = null;

    const unsubscribe = rateLimitedUntil.subscribe((until) => {
      if (shownToastId) {
        toast.dismiss(shownToastId);
        shownToastId = null;
      }

      if (!until) return;

      shownToastId = `${RATE_LIMIT_TOAST_ID_PREFIX}-${until}`;
      toast.error(t.get('common.rate_limited.title'), {
        id: shownToastId,
        duration: Number.POSITIVE_INFINITY,
        description: RateLimitCountdown,
        componentProps: { until }
      });
    });

    return () => {
      unsubscribe();
      if (shownToastId) toast.dismiss(shownToastId);
    };
  });
</script>
