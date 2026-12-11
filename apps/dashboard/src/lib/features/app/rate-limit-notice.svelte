<script lang="ts">
  import { onMount } from 'svelte';
  import { toast } from '@cio/ui/base/sonner';
  import { t } from '$lib/utils/functions/translations';
  import { rateLimitedUntil } from '$lib/utils/services/api/rate-limit';

  const RATE_LIMIT_TOAST_ID = 'api-rate-limited';

  onMount(() => {
    return rateLimitedUntil.subscribe((until) => {
      if (!until) {
        toast.dismiss(RATE_LIMIT_TOAST_ID);
        return;
      }

      const seconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));

      toast.error(t.get('common.rate_limited.title'), {
        id: RATE_LIMIT_TOAST_ID,
        duration: Number.POSITIVE_INFINITY,
        description: t.get('common.rate_limited.description', { seconds: String(seconds) })
      });
    });
  });
</script>
