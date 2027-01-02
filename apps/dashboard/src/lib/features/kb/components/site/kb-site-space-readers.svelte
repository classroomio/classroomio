<script lang="ts">
  import { resolve } from '$app/paths';
  import * as Select from '@cio/ui/base/select';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { kbApi } from '../../api/kb.svelte';
  import {
    KB_SPACE_VISIBILITY_OPTIONS,
    countKbSpacePages,
    kbSpaceReaderHintKey,
    kbSpaceReaderLabelKey
  } from '../../utils/kb-space-utils';
  import type { KbSpace, KbSpaceVisibility } from '../../utils/types';

  let { disabled = false }: { disabled?: boolean } = $props();

  let savingSpaceId = $state<string | null>(null);

  const pageCounts = $derived(countKbSpacePages(kbApi.sidebarKbPages));

  async function changeReaders(space: KbSpace, visibility: string) {
    if (visibility === space.visibility) return;

    savingSpaceId = space.id;
    const updated = await kbApi.updateSpace(space.id, { visibility: visibility as KbSpaceVisibility });
    savingSpaceId = null;

    if (updated) {
      snackbar.success('kb.site_settings.readers.saved');
    } else {
      snackbar.error('kb.spaces.save_error');
    }
  }
</script>

{#if kbApi.spaces.length === 0}
  <p class="ui:text-muted-foreground rounded-lg border border-dashed px-4 py-3 text-xs">
    {$t('kb.site_settings.readers.empty')}
    <a href={resolve(`${$currentOrgPath}/kb`, {})} class="ui:text-foreground font-medium hover:underline">
      {$t('kb.site_settings.readers.open_kb')}
    </a>
  </p>
{:else}
  <div class="divide-y rounded-lg border">
    {#each kbApi.spaces as space (space.id)}
      <div class="flex items-center gap-3 px-4 py-2.5">
        <span class="w-5 shrink-0 text-center text-base leading-none" aria-hidden="true">{space.icon ?? '📁'}</span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{space.name}</p>
          <p class="ui:text-muted-foreground text-xs">
            {$t('kb.site_settings.readers.pages', { count: pageCounts.get(space.id) ?? 0 })}
          </p>
        </div>
        <Select.Root
          type="single"
          value={space.visibility}
          onValueChange={(value) => changeReaders(space, value)}
          disabled={disabled || savingSpaceId === space.id}
        >
          <Select.Trigger class="h-8 w-36" aria-label={$t('kb.spaces.who_can_read')}>
            {$t(kbSpaceReaderLabelKey(space.visibility))}
          </Select.Trigger>
          <Select.Content align="end">
            {#each KB_SPACE_VISIBILITY_OPTIONS as option (option)}
              <Select.Item value={option} label={$t(kbSpaceReaderLabelKey(option))}>
                <div class="flex flex-col">
                  <span>{$t(kbSpaceReaderLabelKey(option))}</span>
                  <span class="ui:text-muted-foreground text-xs">{$t(kbSpaceReaderHintKey(option))}</span>
                </div>
              </Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
      </div>
    {/each}
  </div>
{/if}
