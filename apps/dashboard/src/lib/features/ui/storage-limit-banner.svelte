<script lang="ts">
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

  import { t } from '$lib/utils/functions/translations';
  import { isOrgAdmin, isStorageLimitReached } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
</script>

{#if $isOrgAdmin === true && $isStorageLimitReached}
  <div
    class="flex min-h-8 flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-b border-orange-300 bg-orange-100 px-4 py-1 text-center text-xs text-orange-950 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-100"
    role="alert"
    data-testid="storage-limit-banner"
  >
    <TriangleAlertIcon class="size-3.5 shrink-0" />
    <span>{$t('media_manager.storage.full_banner')}</span>
    <button
      type="button"
      class="shrink-0 font-semibold underline underline-offset-2"
      data-testid="storage-limit-banner-action"
      onclick={() => openLimitReachedPrompt('storageBytes')}
    >
      {$t('media_manager.storage.full_banner_action')}
    </button>
  </div>
{/if}
