<script lang="ts">
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

  import { t } from '$lib/utils/functions/translations';
  import { currentOrgLimits, isOrgAdmin } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { LIMIT_BANNER_COPY, getLimitBannerResource } from './utils/limit-banner-utils';

  const resource = $derived($isOrgAdmin === true ? getLimitBannerResource($currentOrgLimits) : null);
</script>

{#if resource}
  <div
    class="flex min-h-8 flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-b border-orange-300 bg-orange-100 px-4 py-1 text-center text-xs text-orange-950 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-100"
    role="alert"
    data-testid="limit-banner-{resource}"
  >
    <TriangleAlertIcon class="size-3.5 shrink-0" />
    <span>{$t(LIMIT_BANNER_COPY[resource].message)}</span>
    <button
      type="button"
      class="shrink-0 font-semibold underline underline-offset-2"
      data-testid="limit-banner-{resource}-action"
      onclick={() => openLimitReachedPrompt(resource)}
    >
      {$t(LIMIT_BANNER_COPY[resource].action)}
    </button>
  </div>
{/if}
