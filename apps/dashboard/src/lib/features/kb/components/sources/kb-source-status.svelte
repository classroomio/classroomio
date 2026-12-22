<script lang="ts">
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { kbSourceProgressPercent } from '../../utils/kb-source-utils';
  import type { KbSourceListItem } from '../../utils/types';

  interface Props {
    source: Pick<KbSourceListItem, 'status' | 'lastSyncedAt' | 'activeRun' | 'lastError'>;
  }

  let { source }: Props = $props();

  const run = $derived(source.activeRun);
  const percent = $derived(kbSourceProgressPercent(run));
</script>

<span class="inline-flex items-center gap-2 text-[13px] whitespace-nowrap">
  {#if run?.kind === 'import'}
    <span class="ui:text-muted-foreground">
      {run.pagesTotal > 0
        ? $t('kb.sources.status.importing', { done: run.pagesDone, total: run.pagesTotal })
        : $t('kb.sources.status.preparing')}
    </span>
    <span class="ui:bg-muted relative h-1 w-20 overflow-hidden rounded-full" aria-hidden="true">
      <span class="ui:bg-primary absolute inset-y-0 left-0 rounded-full transition-all" style={`width: ${percent}%`}
      ></span>
    </span>
  {:else if run}
    <span class="ui:text-muted-foreground">{$t('kb.sources.status.checking')}</span>
  {:else if source.status === 'error'}
    <span class="text-red-600">{$t('kb.sources.status.failed')}</span>
  {:else if source.status === 'connected'}
    <span class="ui:text-muted-foreground">{$t('kb.sources.status.connected')}</span>
  {:else if source.lastSyncedAt}
    <span class="ui:text-muted-foreground"
      >{$t('kb.sources.status.synced', { time: calDateDiff(source.lastSyncedAt) })}</span
    >
  {/if}
</span>
