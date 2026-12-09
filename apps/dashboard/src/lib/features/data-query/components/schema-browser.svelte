<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { Input } from '@cio/ui/base/input';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import { t } from '$lib/utils/functions/translations';
  import { filterDatasets } from '../utils/data-query-utils';
  import type { DataQueryDataset } from '../utils/types';

  interface Props {
    datasets: DataQueryDataset[] | null;
    failed?: boolean;
    oninsert: (name: string) => void;
  }

  let { datasets, failed = false, oninsert }: Props = $props();

  let search = $state('');
  let opened = $state<Record<string, boolean>>({});

  const visible = $derived(filterDatasets(datasets ?? [], search));
  const isFiltering = $derived(search.trim().length > 0);

  function isOpen(name: string, index: number) {
    if (isFiltering) return true;
    return opened[name] ?? index < 2;
  }

  function toggle(name: string, index: number) {
    opened[name] = !isOpen(name, index);
  }
</script>

<aside class="ui:border-border flex min-h-0 flex-col rounded-lg border p-2" data-testid="data-query-schema">
  <Input
    bind:value={search}
    placeholder={$t('automation.data.schema.search_placeholder')}
    aria-label={$t('automation.data.schema.search_placeholder')}
    class="mb-2 h-8"
  />

  <div class="min-h-0 flex-1 overflow-auto">
    {#if failed}
      <p class="ui:text-muted-foreground px-2 py-1 text-sm">{$t('automation.data.schema.load_failed')}</p>
    {:else if !datasets}
      <div class="space-y-2 px-1">
        {#each { length: 6 } as _, index (index)}
          <Skeleton class="h-5 w-full" />
        {/each}
      </div>
    {:else if visible.length === 0}
      <p class="ui:text-muted-foreground px-2 py-1 text-sm">{$t('automation.data.schema.no_match')}</p>
    {:else}
      {#each visible as dataset, index (dataset.name)}
        {@const open = isOpen(dataset.name, index)}
        <div class="mb-0.5">
          <button
            type="button"
            class="ui:hover:bg-accent flex w-full items-center gap-1.5 rounded-sm px-1.5 py-1 text-left text-sm font-medium"
            aria-expanded={open}
            onclick={() => toggle(dataset.name, index)}
          >
            <ChevronRightIcon class="size-3 shrink-0 transition-transform {open ? 'rotate-90' : ''}" />
            <span class="truncate font-mono">{dataset.name}</span>
            <span class="ui:text-muted-foreground ml-auto text-xs">{dataset.columns.length}</span>
          </button>

          {#if open}
            <div class="pb-1.5 pl-5">
              {#each dataset.columns as column (column.name)}
                <button
                  type="button"
                  class="ui:hover:bg-accent flex w-full items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-left text-xs"
                  title={$t('automation.data.schema.insert', { name: column.name })}
                  onclick={() => oninsert(column.name)}
                >
                  <span class="truncate font-mono">{column.name}</span>
                  {#if column.class === 'pii'}
                    <Badge variant="warning" class="px-1 py-0 text-[10px]">{$t('automation.data.schema.pii')}</Badge>
                  {/if}
                  <span class="ui:text-muted-foreground ml-auto shrink-0 text-[11px]">{column.type}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/each}
    {/if}
  </div>

  <p class="ui:text-muted-foreground mt-2 px-1.5 text-xs">{$t('automation.data.schema.pii_note')}</p>
</aside>
