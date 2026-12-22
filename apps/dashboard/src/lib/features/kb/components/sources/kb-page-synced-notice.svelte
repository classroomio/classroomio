<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { kbSourceProviderName } from '../../utils/kb-source-utils';
  import type { KbPageSyncedFrom } from '../../utils/types';

  interface Props {
    syncedFrom: KbPageSyncedFrom;
    canDetach?: boolean;
    isDetaching?: boolean;
    onDetach?: () => void;
  }

  let { syncedFrom, canDetach = false, isDetaching = false, onDetach }: Props = $props();
</script>

<div class="mb-4 flex w-full flex-wrap items-center gap-3 rounded-lg border px-3.5 py-2.5 text-[13px]" role="status">
  <span class="min-w-0 flex-1"
    >{$t('kb.sources.synced.nudge', { provider: kbSourceProviderName(syncedFrom.provider) })}</span
  >
  {#if canDetach}
    <Button size="sm" variant="outline" loading={isDetaching} onclick={onDetach}
      >{$t('kb.sources.synced.detach')}</Button
    >
  {/if}
</div>
