<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { kbSourceProviderName } from '../../utils/kb-source-utils';
  import type { KbPageSyncedFrom } from '../../utils/types';
  import KbSourceGlyph from './kb-source-glyph.svelte';

  interface Props {
    syncedFrom: KbPageSyncedFrom;
  }

  let { syncedFrom }: Props = $props();
</script>

<span
  class="inline-flex h-[26px] items-center gap-1.5 rounded-md px-1.5 whitespace-nowrap"
  title={syncedFrom.externalPath}
>
  <KbSourceGlyph provider={syncedFrom.provider} size="sm" />
  {$t('kb.sources.synced.chip', { provider: kbSourceProviderName(syncedFrom.provider) })}
</span>
