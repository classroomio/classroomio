<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

  import { t } from '$lib/utils/functions/translations';
  import { isOrgAdmin, isStorageLimitReached } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
</script>

{#if $isOrgAdmin === true && $isStorageLimitReached}
  <div
    class="ui:bg-destructive flex min-h-9 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5 text-center text-xs text-white sm:text-sm"
    role="alert"
    data-testid="storage-limit-banner"
  >
    <TriangleAlertIcon class="size-4 shrink-0" />
    <span>{$t('media_manager.storage.full_banner')}</span>
    <Button
      size="xs"
      variant="secondary"
      testId="storage-limit-banner-action"
      onclick={() => openLimitReachedPrompt('storageBytes')}
    >
      {$t('media_manager.storage.full_banner_action')}
    </Button>
  </div>
{/if}
